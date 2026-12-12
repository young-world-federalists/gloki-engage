// Shared by the tests: a small beacon of two boxes whose rounds are already
// due, and the Semaphore files (fetched by tools/ballot-box/fetch-artifacts.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Poll } from './ballot.ts';
import { beaconOf, boxShareOf, combineRoundShares, newBoxSecret, signRoundShare } from './beacon.ts';
import { BallotError, type BallotErrorCode } from './errors.ts';
import type { ProofArtifacts } from './proof.ts';
import type { SealRules, Timelock } from './timelock.ts';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export const artifacts: ProofArtifacts = {
  wasm: file('../../../tools/ballot-box/artifacts/semaphore-16.wasm'),
  zkey: file('../../../tools/ballot-box/artifacts/semaphore-16.zkey'),
};

export const verificationKey: unknown = JSON.parse(readFileSync(file('./semaphore-16.json'), 'utf8'));

export const NOW = Math.floor(Date.now() / 1000);

/** Two boxes; round 10 was due long ago, so tlock will open what is sealed to it. */
export function twoBoxes(round = 10) {
  const schedule = { genesis_time: NOW - 100_000, period: 30 };
  const secrets = [newBoxSecret(), newBoxSecret()];
  const shares = secrets.map((s) => boxShareOf(s, schedule));
  const chain = beaconOf(shares, schedule);
  const rules: SealRules = { trustedBeacons: [chain.hash] };
  const timelock: Timelock = { kind: 'boxes', chain, round, sources: shares.map((share, i) => ({ url: `https://box-${i + 1}.example`, share })) };
  const parts = (r = round) => secrets.map((s) => signRoundShare(s, r));
  return { schedule, secrets, shares, chain, timelock, rules, parts, signature: (r = round) => combineRoundShares(parts(r)) };
}

/** A poll that closed before the timelock's round, as a device sees it while it is still open (`now` is passed to makeBallot). */
export function pollWith(timelock: Timelock, over: Partial<Poll> = {}): Poll {
  return { id: 1, kind: 'approval', options: 3, credits: 0, closes_at: NOW - 99_900, opening_ends_at: NOW + 86_400, scope: 123456789n, timelock, ...over };
}

/** The time to hand makeBallot so that `pollWith` polls are still open. */
export const WHILE_OPEN = NOW - 99_950;

export async function failsWith(code: BallotErrorCode, fn: () => unknown): Promise<void> {
  await assert.rejects(async () => fn(), (err: unknown) => err instanceof BallotError && err.code === code, `expected a BallotError "${code}"`);
}
