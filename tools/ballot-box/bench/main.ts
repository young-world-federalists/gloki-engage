// Times the two expensive steps of making a ballot, on a roll of 25 voters and
// a two-box beacon made in the page: sealing the choices (timelock encryption)
// and the membership proof. The first run also downloads and compiles the
// circuit (1.8 MB) and reads the proving key (3.4 MB).
import * as B from '../../../src/services/ballot/index.ts';
import { ballotMessage, openingCommitment } from '../../../src/services/ballot/index.ts';

const $ = (id: string) => document.getElementById(id)!;
const artifacts = { wasm: new URL('/semaphore-16.wasm', location.href).href, zkey: new URL('/semaphore-16.zkey', location.href).href };

export interface Timing {
  run: number;
  seal: number;
  proof: number;
  total: number;
}

async function once(run: number, identity: B.VoterIdentity, roll: B.Roll, poll: B.Poll): Promise<Timing> {
  const start = performance.now();
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const choices = [6n, 8n, 0n];
  const sealed = await B.seal(new Uint8Array(32 + 4 * choices.length), poll.timelock);
  const sealedAt = performance.now();
  const proof = await B.proveMembership({ identity, roll, message: ballotMessage(openingCommitment(poll.scope, choices, salt), sealed), scope: poll.scope + BigInt(run), artifacts });
  const end = performance.now();
  if (proof.points.length !== 8) throw new Error('no proof');
  return { run, seal: Math.round(sealedAt - start), proof: Math.round(end - sealedAt), total: Math.round(end - start) };
}

async function main(): Promise<Timing[]> {
  const status = $('status');
  status.textContent = 'Preparing a roll of 25 voters and a two-box beacon…';
  const secret = B.newVoterSecret();
  const identity = B.voterIdentityFor(secret, 'timing');
  const others = Array.from({ length: 24 }, () => B.commitmentOf(B.voterIdentityFor(B.newVoterSecret(), 'timing')));
  const roll = B.rollOf([...others.slice(0, 11), B.commitmentOf(identity), ...others.slice(11)]);
  const now = Math.floor(Date.now() / 1000);
  const schedule = { genesis_time: now - 600, period: 30 };
  const shares = [B.boxShareOf(B.newBoxSecret(), schedule), B.boxShareOf(B.newBoxSecret(), schedule)];
  const chain = B.beaconOf(shares, schedule);
  const closes_at = now + 3600;
  const timelock: B.Timelock = { kind: 'boxes', chain, round: B.firstRoundFrom(chain, closes_at + B.SEAL_MARGIN_SECONDS), sources: shares.map((share, i) => ({ url: `https://box-${i + 1}.example`, share })) };
  const poll: B.Poll = { id: 1, kind: 'quadratic', options: 3, credits: 100, closes_at, opening_ends_at: closes_at + 86_400, scope: 1n, timelock };

  const body = $('results').querySelector('tbody')!;
  body.textContent = '';
  $('results').hidden = false;
  const timings: Timing[] = [];
  for (let run = 1; run <= 3; run++) {
    status.textContent = `Making ballot ${run} of 3…`;
    const t = await once(run, identity, roll, poll);
    timings.push(t);
    const row = body.insertRow();
    for (const v of [run === 1 ? '1 (with download)' : String(run), t.seal, t.proof, t.total]) row.insertCell().textContent = String(v);
  }
  status.textContent = 'Done.';
  $('device').textContent = `cores: ${navigator.hardwareConcurrency}\nmemory (GB, if the browser says): ${(navigator as { deviceMemory?: number }).deviceMemory ?? '?'}\n${navigator.userAgent}`;
  return timings;
}

declare global {
  interface Window {
    ballotTimings?: Timing[] | { error: string };
  }
}

$('run').addEventListener('click', () => {
  ($('run') as HTMLButtonElement).disabled = true;
  main()
    .then((t) => (window.ballotTimings = t))
    .catch((err: unknown) => {
      const error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      window.ballotTimings = { error };
      $('status').textContent = `Failed. ${error}`;
    })
    .finally(() => (($('run') as HTMLButtonElement).disabled = false));
});
