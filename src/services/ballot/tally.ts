// Opening ballots after the close. Anyone can do this: it needs the round's
// signature and what the contract already shows, nothing secret.
import { ballotMessage, choicesProblem, openingCommitment, type Poll } from './ballot.ts';
import { decodeSealedChoices } from './encoding.ts';
import { checkMembership } from './proof.ts';
import { unsealer } from './timelock.ts';

/** A ballot as the contract's `get_ballots` lists it; `number` is its place in that list, from 1. */
export interface CastBallot {
  number: number;
  commitment: Uint8Array;
  sealed_choices: Uint8Array;
  /** 0 sealed, 1 counted, 2 spoiled. */
  state: number;
  /** The ballot's serial number and proof, as the ledger keeps them: anyone can check the ballot again. */
  nullifier?: bigint;
  points?: bigint[];
}

export interface Opening {
  number: number;
  choices: bigint[];
  salt: Uint8Array;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

type Unseal = ReturnType<typeof unsealer>;

/** Lets the page (or a ballot box's server) do whatever waits before the next ballot: opening one takes a tenth of a second or more. */
const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Decrypts every still-sealed ballot with the round's signature. `openings`
 * are the ones whose sealed text matches their commitment: the contract will
 * accept each of them. `unreadable` lists ballots nobody but their voter can open.
 */
export async function openBallots(poll: Poll, ballots: readonly CastBallot[], signature: string): Promise<{ openings: Opening[]; unreadable: number[] }> {
  const openings: Opening[] = [];
  const unreadable: number[] = [];
  const open = unsealer(poll.timelock, signature);
  for (const ballot of ballots) {
    if (ballot.state !== 0) continue;
    await breathe();
    const opening = await readOpening(poll, ballot, open);
    if (opening) openings.push(opening);
    else unreadable.push(ballot.number);
  }
  return { openings, unreadable };
}

async function readOpening(poll: Poll, ballot: CastBallot, open: Unseal): Promise<Opening | null> {
  const payload = await open(ballot.sealed_choices);
  if (!payload) return null;
  try {
    const { choices, salt } = decodeSealedChoices(payload, poll.options);
    if (!same(openingCommitment(poll.scope, choices, salt), ballot.commitment)) return null;
    return { number: ballot.number, choices, salt };
  } catch {
    return null;
  }
}

/** What a recount found, against what the ledger reports (`agrees`). */
export interface Recount {
  /** Every ballot's proof holds, no serial number is used twice, and the counted and spoiled ballots open to the totals the ledger shows (`byHand` aside). */
  agrees: boolean;
  /** Ballots checked. */
  ballots: number;
  /**
   * Ballots the ledger opened and this reader cannot: their sealed text does
   * not hold what they committed to, so only their voter could open them, by
   * hand (README, "Known limits"). The contract checks such an opening against
   * the commitment and counts it. It does not list the choices, so a reader can
   * only check that the totals leave room for that many ballots. Absent when none.
   */
  byHand?: number;
  /** Ballots that open here and nobody opened on the ledger in the time for it: they are in no total. `agrees` is false. Absent when none. */
  left?: number;
}

/** What the ledger says of a poll's count. */
export interface ReportedCount {
  totals: readonly bigint[];
  counted: number;
  spoiled: number;
}

/**
 * Whether what the ledger counted beyond `mine` can be the votes of the ballots
 * only their voter could open: `counted` valid ones and `spoiled` that count for
 * nothing. False is certain. True is not proof for two or more quadratic
 * ballots: only their credits together are held against the budget.
 */
function roomFor(poll: Poll, mine: ReportedCount, reported: ReportedCount, byHand: { counted: number; spoiled: number }): boolean {
  if (reported.totals.length !== poll.options) return false;
  if (mine.counted + byHand.counted !== reported.counted || mine.spoiled + byHand.spoiled !== reported.spoiled) return false;
  const rest = reported.totals.map((v, i) => v - mine.totals[i]);
  if (rest.some((v) => v < 0n)) return false;
  const n = BigInt(byHand.counted);
  if (n === 0n) return rest.every((v) => v === 0n);
  if (poll.kind === 'approval') return rest.every((v) => v <= n);
  // The cheapest way for n ballots to give an option v votes: as evenly as whole votes allow.
  const cost = rest.reduce((sum, v) => {
    const each = v / n;
    const more = v % n;
    return sum + (n - more) * each * each + more * (each + 1n) * (each + 1n);
  }, 0n);
  return cost <= n * BigInt(poll.credits);
}

/** The ballots the ledger opened that did not open here, by what the ledger made of them. */
function openedByHand(ballots: readonly CastBallot[], unreadable: readonly number[]): { counted: number; spoiled: number } {
  const shut = new Set(unreadable);
  const of = (state: number) => ballots.filter((b) => b.state === state && shut.has(b.number)).length;
  return { counted: of(1), spoiled: of(2) };
}

/**
 * Checks a poll's result as any reader can, from what the ledger lists and the
 * round's signature: every ballot's proof against the roll's root, one ballot
 * per serial number, and each ballot the ledger says it counted or spoiled
 * opened again here and counted, and no ballot left sealed that opens. The
 * ledger's word is needed for one thing alone: what a ballot held that only its
 * voter could open (`byHand`), and there it must be possible. Fails when this
 * device could not make the check: that is no word on the result.
 */
export async function recount(
  poll: Poll,
  ballots: readonly CastBallot[],
  signature: string,
  reported: ReportedCount,
  check: { root: bigint; verificationKey: unknown },
): Promise<Recount> {
  const serials = new Set<bigint>();
  const opened: Opening[] = [];
  const unreadable: number[] = [];
  const open = unsealer(poll.timelock, signature);
  let agrees = true;
  let left = 0;
  for (const ballot of ballots) {
    await breathe();
    const { nullifier, points } = ballot;
    if (nullifier === undefined || !points || serials.has(nullifier)) {
      agrees = false;
      continue;
    }
    serials.add(nullifier);
    const message = ballotMessage(ballot.commitment, ballot.sealed_choices);
    if (!(await checkMembership(check.verificationKey, { root: check.root, nullifier, points, message, scope: poll.scope }))) agrees = false;
    const opening = await readOpening(poll, ballot, open);
    // Still sealed on the ledger: fine only if it does not open (a voter who sealed something else).
    // One that opens here was left out of the count, by whoever kept it from being opened.
    if (ballot.state === 0) {
      if (opening) left++;
      continue;
    }
    if (!opening) {
      unreadable.push(ballot.number);
      continue;
    }
    // The ledger opened it: this reader must come to the same verdict.
    if ((choicesProblem(poll, opening.choices) === null) !== (ballot.state === 1)) agrees = false;
    opened.push(opening);
  }
  const byHand = openedByHand(ballots, unreadable);
  if (!roomFor(poll, countOpenings(poll, opened), reported, byHand)) agrees = false;
  return {
    agrees: agrees && left === 0,
    ballots: ballots.length,
    ...(unreadable.length > 0 ? { byHand: unreadable.length } : {}),
    // Said only when it is all that is wrong: beside a false total it would explain nothing.
    ...(agrees && left > 0 ? { left } : {}),
  };
}

/**
 * A poll counted from its ballots alone, each opened here whatever the ledger
 * says of it. A ballot only its voter could open, and did, is in the ledger's
 * totals and not among these: where the ledger's count leaves room for exactly
 * those ballots it is the count, so that a reader and the contract come to the same.
 */
export async function countAll(poll: Poll, ballots: readonly CastBallot[], signature: string, reported: ReportedCount): Promise<{ totals: bigint[]; counted: number; spoiled: number }> {
  const { openings, unreadable } = await openBallots(poll, ballots.map((b) => ({ ...b, state: 0 })), signature);
  const mine = countOpenings(poll, openings);
  const byHand = openedByHand(ballots, unreadable);
  if (byHand.counted + byHand.spoiled === 0 || !roomFor(poll, mine, reported, byHand)) return mine;
  return { totals: [...reported.totals], counted: reported.counted, spoiled: reported.spoiled };
}

/** The arguments of the contract's `open_ballots` for a set of openings. */
export function openingArguments(openings: readonly Opening[]): { ballot_numbers: number[]; choices: bigint[]; salts: Uint8Array[] } {
  return {
    ballot_numbers: openings.map((o) => o.number),
    choices: openings.flatMap((o) => o.choices),
    salts: openings.map((o) => o.salt),
  };
}

/** The count the contract will reach for these openings, to compare with what it reports. */
export function countOpenings(poll: Poll, openings: readonly Opening[]): { totals: bigint[]; counted: number; spoiled: number } {
  const totals = Array.from({ length: poll.options }, () => 0n);
  let counted = 0;
  let spoiled = 0;
  for (const { choices } of openings) {
    if (choicesProblem(poll, choices)) {
      spoiled++;
      continue;
    }
    choices.forEach((v, i) => (totals[i] += v));
    counted++;
  }
  return { totals, counted, spoiled };
}
