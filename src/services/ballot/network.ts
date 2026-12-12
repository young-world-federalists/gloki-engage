// The two things a ballot needs the network for: handing a ballot code to
// ballot boxes, and collecting a round's signature after the close. Both take
// the `fetch` to use, so a caller decides the route (plain HTTPS, a proxy).
import { checkRoundShare, checkRoundSignature, combineRoundShares, roundTime } from './beacon.ts';
import { BallotError } from './errors.ts';
import type { Timelock } from './timelock.ts';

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
 * The signature of the poll's round, once it is due: every box's part, each
 * checked against that box's share and added up; or, for a public drand
 * network, the round from the first endpoint that answers. Checked against the
 * poll's beacon before it is returned.
 */
export async function fetchRoundSignature(timelock: Timelock, fetcher: Fetch = fetch, now = Date.now() / 1000): Promise<string> {
  const { chain, round, sources } = timelock;
  if (roundTime(chain, round) > now) throw new BallotError('too-early', 'the poll\'s round is not due yet');
  let signature: string;
  if (timelock.kind === 'boxes') {
    const parts = await Promise.all(
      sources.map(async ({ url, share }) => {
        if (!share) throw new BallotError('malformed', 'a ballot box has no share in the poll\'s timelock');
        const { part } = await getJson<{ part: string }>(new URL(`beacon/rounds/${round}`, withSlash(url)), fetcher);
        if (typeof part !== 'string' || !checkRoundShare(share, round, part)) throw new BallotError('bad-beacon', `${url} sent a wrong signature part`);
        return part;
      }),
    );
    signature = combineRoundShares(parts);
  } else {
    signature = await firstOf(sources.map(({ url }) => async () => (await getJson<{ signature: string }>(new URL(`public/${round}`, withSlash(url)), fetcher)).signature));
  }
  if (typeof signature !== 'string' || !checkRoundSignature(chain, round, signature)) {
    throw new BallotError('bad-beacon', 'the round\'s signature does not match the poll\'s beacon');
  }
  return signature;
}

const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`);

async function getJson<T>(url: URL, fetcher: Fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetcher(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (err) {
    throw new BallotError('network', `${url.origin} did not answer`, { cause: err });
  }
  if (!res.ok) throw new BallotError(res.status === 425 ? 'too-early' : 'network', `${url.origin} answered ${res.status}`);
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
