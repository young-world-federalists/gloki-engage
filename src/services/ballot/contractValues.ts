// The SecretBallot contract's values as the ibc client takes and returns them
// (integers as decimal strings, bytes as 0x hex), to and from this module's types.
import type { Ballot, Poll, PollKind } from './ballot.ts';
import { fromHex, toHex } from './encoding.ts';
import type { VoterIdentity } from './identity.ts';
import { BallotError } from './errors.ts';
import { openingArguments, type CastBallot, type Opening } from './tally.ts';
import { parseTimelock } from './timelock.ts';

/** `get_poll`'s reply. */
export interface PollRecord {
  question: string;
  kind: string;
  labels: string[];
  options: string;
  credits: string;
  min_roll: string;
  closes_at: string;
  opening_ends_at: string;
  scope: string;
  timelock: string;
  cast: string;
  counted: string;
  spoiled: string;
  totals: string[];
}

export function pollOf(id: number, record: PollRecord): Poll {
  if (record.kind !== 'approval' && record.kind !== 'quadratic') throw new BallotError('malformed', 'unknown kind of poll');
  return {
    id,
    kind: record.kind as PollKind,
    labels: [...record.labels],
    options: Number(record.options),
    credits: Number(record.credits),
    min_roll: Number(record.min_roll),
    closes_at: Number(record.closes_at),
    opening_ends_at: Number(record.opening_ends_at),
    scope: BigInt(record.scope),
    timelock: parseTimelock(record.timelock),
  };
}

/**
 * An identity's public key, as a contract takes it: a community as a member's
 * ballot paper, a ballot's roll as a voter. The roll hashes it into the
 * commitment itself, after checking it is a point on the curve.
 */
export const keyValues = (identity: VoterIdentity) => ({
  key_x: identity.publicKey[0].toString(),
  key_y: identity.publicKey[1].toString(),
});

/** The arguments of `cast`. */
export const castValues = (ballot: Ballot) => ({
  poll_id: ballot.poll_id,
  root: ballot.root.toString(),
  nullifier: ballot.nullifier.toString(),
  commitment: toHex(ballot.commitment),
  sealed_choices: toHex(ballot.sealed_choices),
  points: ballot.points.map(String),
});

/** A page of `get_ballots`, numbered as the contract numbers ballots: `first` is the page's first ballot number. */
export function castBallotsOf(records: { commitment: string; sealed_choices: string; state: string; nullifier?: string; points?: string[] }[], first = 1): CastBallot[] {
  return records.map((r, i) => ({
    number: first + i,
    commitment: fromHex(r.commitment),
    sealed_choices: fromHex(r.sealed_choices),
    state: Number(r.state),
    ...(r.nullifier !== undefined ? { nullifier: BigInt(r.nullifier) } : {}),
    ...(Array.isArray(r.points) ? { points: r.points.map(BigInt) } : {}),
  }));
}

/** The arguments of `open_ballots`. */
export function openValues(pollId: number, openings: readonly Opening[]) {
  const { ballot_numbers, choices, salts } = openingArguments(openings);
  return { poll_id: pollId, ballot_numbers, choices: choices.map(String), salts: salts.map(toHex) };
}
