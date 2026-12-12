// The two things a ballot needs the network for: handing a ballot code to
// ballot boxes, and collecting a round's signature after the close. Both take
// the `fetch` to use, so a caller decides the route (plain HTTPS, a proxy).
import { checkRoundSignature, roundTime } from './beacon.ts';
import { BallotError } from './errors.ts';
import type { Timelock } from './timelock.ts';

/** How long a beacon endpoint may take to answer. */
const TIMEOUT_MS = 15_000;
/** How long a box may take with a ballot: it checks the proof and writes to the ledger before it answers. */
const SUBMIT_TIMEOUT_MS = 60_000;

type Fetch = typeof fetch;

export interface BoxAnswer {
  url: string;
  ok: boolean;
  /** What the box said: "recorded", "already recorded", or why it refused. */
  message: string;
}

/**
 * Hands one ballot code to several boxes. One box is enough for the ballot to
 * count; sending to more means no single box can drop it unnoticed. The
 * contract keeps one ballot per voter, so the copies can't count twice.
 */
export async function submitBallotCode(boxUrls: readonly string[], code: string, fetcher: Fetch = fetch): Promise<BoxAnswer[]> {
  return Promise.all(
    boxUrls.map(async (url) => {
      try {
        const res = await fetcher(new URL('ballot', withSlash(url)), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code }),
          // Nothing that could tell a box who is asking.
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
        });
        const body = (await res.json()) as { ok?: boolean; message?: string };
        return { url, ok: res.ok && body.ok === true, message: body.message ?? `status ${res.status}` };
      } catch (err) {
        return { url, ok: false, message: err instanceof Error ? err.message : 'no answer' };
      }
    }),
  );
}

/**
 * The signature of the poll's round, once it is due: from the first source
 * that answers with the right one. Every source speaks drand's HTTP API, a
 * ballot box as much as a public drand endpoint. Checked against the poll's
 * chain before it is returned, so a source can delay a count but not fake one.
 */
export async function fetchRoundSignature(timelock: Timelock, fetcher: Fetch = fetch, now = Date.now() / 1000): Promise<string> {
  const { chain, round, sources } = timelock;
  if (roundTime(chain, round) > now) throw new BallotError('too-early', 'the poll\'s round is not due yet');
  return firstOf(
    sources.map((url) => async () => {
      const { signature } = await getJson<{ signature: string }>(new URL(`${chain.hash}/public/${round}`, withSlash(url)), fetcher);
      if (typeof signature !== 'string' || !checkRoundSignature(chain, round, signature)) {
        throw new BallotError('bad-beacon', `${new URL(url).origin} sent a signature that does not match the poll's beacon`);
      }
      return signature;
    }),
  );
}

const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`);

async function getJson<T>(url: URL, fetcher: Fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetcher(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw new BallotError('network', `${url.origin} did not answer`, { cause: err });
  }
  if (!res.ok) throw new BallotError(res.status === 425 || res.status === 404 ? 'too-early' : 'network', `${url.origin} answered ${res.status}`);
  return (await res.json()) as T;
}

async function firstOf<T>(attempts: (() => Promise<T>)[]): Promise<T> {
  let last: unknown;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof BallotError ? last : new BallotError('network', 'no beacon endpoint answered', { cause: last });
}
