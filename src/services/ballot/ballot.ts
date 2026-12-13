// Making a ballot on the voter's device, and the "ballot code" that carries
// it to a ballot box by any route (an HTTPS request, or pasted into a page).
import { randomBytes } from '@noble/hashes/utils.js';
import { roundTime } from './beacon.ts';
import { concat, encodeOpening, encodeSealedChoices, fromBase64Url, fromHex, fromUtf8, fromWord, keccak, SNARK_FIELD, toBase64Url, toHex, utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';
import type { VoterIdentity } from './identity.ts';
import { proveMembership, type ProofArtifacts } from './proof.ts';
import type { Roll } from './roll.ts';
import { assertSafeToSeal, seal, type SealRules, type Timelock } from './timelock.ts';

export type PollKind = 'approval' | 'quadratic';

/** A poll as the contract's `get_poll` describes it. */
export interface Poll {
  id: number;
  kind: PollKind;
  /** Choices are numbered 0 .. options-1. */
  options: number;
  /** What each choice stands for: for an issue's vote, the solutions' ids. */
  labels: string[];
  /** Quadratic polls: the sum of squared votes one ballot may spend. */
  credits: number;
  /** The smallest roll voting opens with. */
  min_roll: number;
  /** Seconds: voters enrol until then; from then on ballots are taken and the roll is closed. */
  voting_opens_at: number;
  /** Seconds. */
  closes_at: number;
  /** Seconds. */
  opening_ends_at: number;
  scope: bigint;
  timelock: Timelock;
}

/** A ballot as handed to the contract's `cast`. Nothing in it names the voter. */
export interface Ballot {
  poll_id: number;
  /** The roll's root the proof was made for. */
  root: bigint;
  nullifier: bigint;
  commitment: Uint8Array;
  sealed_choices: Uint8Array;
  points: bigint[];
}

/** What the voter's device keeps: enough to find the ballot later and to open it by hand if the beacon fails. */
export interface BallotReceipt {
  poll_id: number;
  nullifier: bigint;
  choices: bigint[];
  salt: Uint8Array;
}

/**
 * The poll's rules, as the contract applies them when a ballot is opened.
 * Approval: each choice 0 or 1. Quadratic: each choice is a number of votes,
 * and the squares must add up to at most the credits. Returns what is wrong, or null.
 */
export function choicesProblem(poll: Pick<Poll, 'kind' | 'options' | 'credits'>, choices: readonly bigint[]): string | null {
  if (choices.length !== poll.options) return `a ballot has one number for each of the ${poll.options} options`;
  if (choices.some((v) => v < 0n)) return 'votes cannot be negative';
  if (poll.kind === 'approval') return choices.every((v) => v <= 1n) ? null : 'an approval ballot holds only 0 or 1';
  const cost = choices.reduce((sum, v) => sum + v * v, 0n);
  return cost <= BigInt(poll.credits) ? null : `this ballot costs ${cost} credits; the budget is ${poll.credits}`;
}

/** The commitment a ballot carries: keccak256 of `abi.encode(scope, choices, salt)`. */
export const openingCommitment = (scope: bigint, choices: readonly bigint[], salt: Uint8Array): Uint8Array =>
  keccak(encodeOpening(scope, choices, salt));

/** The value the proof is bound to: the commitment and the exact sealed bytes, so neither can be swapped on the way. */
export const ballotMessage = (commitment: Uint8Array, sealedChoices: Uint8Array): bigint =>
  fromWord(keccak(concat(commitment, keccak(sealedChoices))));

export interface MakeBallotInput {
  identity: VoterIdentity;
  roll: Roll;
  poll: Poll;
  choices: readonly bigint[];
  artifacts: ProofArtifacts;
  /** Which beacons this device accepts, and the safety margins. */
  rules: SealRules;
  /** Seconds; defaults to the device clock. */
  now?: number;
  singleThread?: boolean;
}

export async function makeBallot(input: MakeBallotInput): Promise<{ ballot: Ballot; receipt: BallotReceipt }> {
  const { poll, choices } = input;
  const problem = choicesProblem(poll, choices);
  if (problem) throw new BallotError('invalid-choices', problem);
  const now = input.now ?? Date.now() / 1000;
  if (now >= poll.closes_at) throw new BallotError('poll-closed', 'this poll is closed');
  // A ballot is made for the roll as it stands once voting has opened: that roll no longer changes, so
  // every ballot of the poll names the same root. One made earlier would name a roll that dates it.
  if (now < poll.voting_opens_at) throw new BallotError('poll-not-open', 'voting has not opened yet');
  // With few voters on the roll, a ballot says too much about who cast it.
  if (input.roll.size < poll.min_roll) {
    throw new BallotError('roll-too-small', `voting starts once ${poll.min_roll} voters are on the roll; there are ${input.roll.size}`);
  }
  assertSafeToSeal(poll.timelock, poll.closes_at, poll.opening_ends_at, input.rules);

  const salt = randomBytes(32);
  const commitment = openingCommitment(poll.scope, choices, salt);
  const sealed_choices = await seal(encodeSealedChoices(choices, salt), poll.timelock);
  const proof = await proveMembership({
    identity: input.identity,
    roll: input.roll,
    message: ballotMessage(commitment, sealed_choices),
    scope: poll.scope,
    artifacts: input.artifacts,
    singleThread: input.singleThread,
  });
  return {
    ballot: { poll_id: poll.id, root: proof.root, nullifier: proof.nullifier, commitment, sealed_choices, points: proof.points },
    receipt: { poll_id: poll.id, nullifier: proof.nullifier, choices: [...choices], salt },
  };
}

/**
 * Whether voting is open in a poll, as the contract decides it: its time has
 * come, it has not closed, and the roll holds the voters it asks for. From
 * that moment to the close the roll takes no one new.
 */
export const votingIsOpen = (poll: Pick<Poll, 'voting_opens_at' | 'closes_at' | 'min_roll'>, rollSize: number, at: number): boolean =>
  at >= poll.voting_opens_at && at < poll.closes_at && rollSize >= poll.min_roll;

/**
 * How long after a poll's time for voting a device or a box waits before it
 * takes the roll it reads as the final one. The contract goes by its host's
 * clock: a voter who enrolled in the last second by that clock must be on it.
 */
export const VOTING_MARGIN_SECONDS = 30;

/** When the poll's ballots become readable, in seconds. */
export const opensAt = (poll: Pick<Poll, 'timelock'>): number => roundTime(poll.timelock.chain, poll.timelock.round);

// ─── Ballot code ────────────────────────────────────────────────────────────

const CODE_PREFIX = 'gloki-ballot-2.';

/** A ballot and the contract it is for, as one line of text a person can copy and paste. */
export function encodeBallotCode(contract: string, ballot: Ballot): string {
  const body = {
    contract,
    poll: ballot.poll_id,
    root: ballot.root.toString(),
    nullifier: ballot.nullifier.toString(),
    commitment: toHex(ballot.commitment),
    sealed: fromUtf8(ballot.sealed_choices),
    points: ballot.points.map(String),
  };
  return CODE_PREFIX + toBase64Url(utf8(JSON.stringify(body)));
}

const MAX_CODE_LENGTH = 8192;
/** The contract's MAX_SEALED_BYTES. */
const MAX_SEALED_BYTES = 2048;

/** Reads a ballot code strictly. Whitespace around and inside it (a wrapped paste) is ignored. */
export function decodeBallotCode(text: string): { contract: string; ballot: Ballot } {
  const fail = (why: string) => new BallotError('malformed', `this is not a ballot code: ${why}`);
  const code = text.replace(/\s+/g, '');
  if (code.length > MAX_CODE_LENGTH) throw fail('it is too long');
  if (!code.startsWith(CODE_PREFIX)) throw fail('it does not start with gloki-ballot-2.');
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(fromUtf8(fromBase64Url(code.slice(CODE_PREFIX.length)))) as Record<string, unknown>;
  } catch {
    throw fail('it is damaged');
  }
  if (typeof body !== 'object' || body === null) throw fail('it is damaged');
  const decimal = (v: unknown): v is string => typeof v === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(v);
  const { contract, poll, root, nullifier, commitment, sealed, points } = body;
  if (typeof contract !== 'string' || !/^0x[0-9a-f]{64}$/.test(contract)) throw fail('no contract');
  if (typeof poll !== 'number' || !Number.isSafeInteger(poll) || poll < 1) throw fail('no poll');
  if (!decimal(root) || BigInt(root) >= SNARK_FIELD) throw fail('no roll');
  if (!decimal(nullifier) || BigInt(nullifier) >= SNARK_FIELD) throw fail('no nullifier');
  if (typeof commitment !== 'string' || !/^0x[0-9a-f]{64}$/.test(commitment)) throw fail('no commitment');
  if (typeof sealed !== 'string' || sealed.length === 0 || utf8(sealed).length > MAX_SEALED_BYTES) throw fail('no sealed choices');
  if (!Array.isArray(points) || points.length !== 8 || !points.every(decimal)) throw fail('no proof');
  return {
    contract,
    ballot: {
      poll_id: poll,
      root: BigInt(root),
      nullifier: BigInt(nullifier),
      commitment: fromHex(commitment),
      sealed_choices: utf8(sealed),
      points: (points as string[]).map(BigInt),
    },
  };
}
