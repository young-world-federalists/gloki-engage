// The round's two polls in the demo layer (W3): no boxes, no proofs, no
// network; the same states and the same waits in miniature. Implements
// `TwoBallotsApi`.
import { quadraticProblem } from '../../pilot/rules.ts';
import type { BallotKind, BallotLink, BallotReceipt, BoxCheck, PollState, RecountVerdict, RoundRef, RoundResult, SendOptions, SendOutcome, SendProgress, TwoBallotChoices, TwoBallotSetup, TwoBallotState } from '../../pilot/types.ts';
import { PEOPLE } from './people.ts';
import {
  BALLOT_LINK, assertRound, ballotDrafts, ballotLabels, closesAtOf, countOf, isCounted, isOpen, landed, load, newCode, openVote,
  resultOfState, update, wait,
  type DemoState, type ViewerBallot,
} from './state.ts';

/**
 * The hidden switch for the failure screen. In the browser's console, on any
 * page of the app, before pressing Send:
 *   localStorage.setItem('gloki.pilot.demo.failOnce', '1')           both ballots fail to arrive
 *   localStorage.setItem('gloki.pilot.demo.failOnce', 'comparison')  only the comparison ballot fails
 * It works once: the send that fails takes it away, and trying again succeeds.
 */
export const FAIL_ONCE_KEY = 'gloki.pilot.demo.failOnce';

function takeFailure(): 'none' | 'both' | 'comparison' {
  try {
    const value = localStorage.getItem(FAIL_ONCE_KEY);
    if (!value) return 'none';
    localStorage.removeItem(FAIL_ONCE_KEY);
    return value === 'comparison' ? 'comparison' : 'both';
  } catch {
    return 'none';
  }
}

/** The boxes' answer, asked again after every page load, as on the real layer. */
let checked: BoxCheck = 'unknown';

const kindsOf = (s: DemoState): BallotKind[] =>
  s.settings.decides === 'approval' ? ['approval', 'quadratic'] : ['quadratic', 'approval'];

function receiptOf(s: DemoState, kind: BallotKind): BallotReceipt | null {
  const poll = kindsOf(s).indexOf(kind) + 1;
  // With the boxes first, so not known to be on the ledger, as on the real layer.
  const base = (ballot: ViewerBallot<unknown>) =>
    ({ kind, poll, sentAt: Math.min(s.start + ballot.at, Date.now()), receiptCode: ballot.code, onLedger: landed(s, ballot) || null });
  if (kind === 'approval') return s.mine.approval && { ...base(s.mine.approval), approval: s.mine.approval.choice };
  return s.mine.quadratic && { ...base(s.mine.quadratic), quadratic: s.mine.quadratic.choice };
}

function pollOf(s: DemoState, kind: BallotKind): PollState {
  const poll = kindsOf(s).indexOf(kind) + 1;
  return {
    kind,
    poll,
    deciding: poll === BALLOT_LINK.deciding,
    draftIds: ballotDrafts(s).map((d) => d.id),
    labels: ballotLabels(s),
    credits: kind === 'quadratic' ? s.settings.credits : 0,
    closesAt: closesAtOf(s),
    cast: countOf(s, kind).cast,
    counted: isCounted(s),
    myReceipt: receiptOf(s, kind),
    boxCheck: checked,
  };
}

const SHORTEST_VOTE_MS = 30 * 60_000;

/** The organizer's step: opens both polls on the given drafts, which moves the demo to `voting`. */
export async function setUpTwoBallots(ref: RoundRef, setup: TwoBallotSetup): Promise<BallotLink> {
  assertRound(ref);
  await wait(1200);
  update((s, now) => {
    if (s.ballot) throw new Error('pilot/already-open: this round has its ballots already');
    const known = new Set(s.proposals.map((p) => p.id));
    const ids = setup.drafts.map((d) => d.id);
    if (ids.length === 0) throw new Error('pilot/no-drafts: the ballot needs at least one draft');
    if (ids.some((id) => !known.has(id))) throw new Error('pilot/no-such-draft: a draft is not one of this round’s');
    // The closing time's rules are the real layer's: the round's own, and far enough ahead.
    if (!(Math.abs(setup.closesAt - closesAtOf(s)) <= 60_000)) throw new Error('pilot/settings-changed: voting closes when the round says');
    if (setup.closesAt <= now) throw new Error('pilot/closes-in-the-past: voting must close later than now');
    if (setup.closesAt - now < SHORTEST_VOTE_MS) throw new Error('pilot/closes-too-soon: voting must stay open for at least 30 minutes');
    openVote(s, ids, setup.closesAt, now);
  });
  return BALLOT_LINK;
}

export async function readTwoBallots(ref: RoundRef): Promise<TwoBallotState> {
  assertRound(ref);
  const s = load();
  if (!s.ballot) return { status: 'none', link: null, rollSize: 0, onRoll: null, approval: null, quadratic: null };
  return {
    status: isOpen(s) ? 'open' : s.phase === 'counting' ? 'closed' : 'counted',
    link: BALLOT_LINK,
    rollSize: PEOPLE.length,
    onRoll: true,
    approval: pollOf(s, 'approval'),
    quadratic: pollOf(s, 'quadratic'),
  };
}

export async function checkBoxes(ref: RoundRef): Promise<BoxCheck> {
  assertRound(ref);
  // Asked only about an open vote.
  if (!isOpen(load())) return 'unknown';
  if (checked === 'agree') return checked;
  checked = 'checking';
  await wait(700);
  checked = 'agree';
  return checked;
}

/** A made-up code for a box's page: it says it is one, and no box would take it. */
const pasteCode = (kind: BallotKind) => `SAMPLE-CODE-${kind.toUpperCase()}-${newCode()}`;

/** The choices as a ballot holds them: in ballot order, and without drafts that got nothing. */
const approvalOf = (choices: TwoBallotChoices, ids: number[]): number[] => ids.filter((id) => choices.approval.includes(id));
const quadraticOf = (choices: TwoBallotChoices, ids: number[]): Record<number, number> =>
  Object.fromEntries(ids.flatMap((id) => (choices.quadratic[id] ? [[id, choices.quadratic[id]]] : [])));

/** Whether these choices make a ballot of this vote. */
function isValid(s: DemoState, kind: BallotKind, choices: TwoBallotChoices): boolean {
  const ids = s.ballot ?? [];
  if (kind === 'quadratic') return quadraticProblem(choices.quadratic, s.settings.credits, ids) === null;
  return new Set(choices.approval).size === choices.approval.length && choices.approval.every((id) => ids.includes(id));
}

/** Whether the ballot sent already holds these very choices. */
function isSame(s: DemoState, kind: BallotKind, choices: TwoBallotChoices): boolean {
  const ids = s.ballot ?? [];
  const [sent, asked] = kind === 'approval'
    ? [approvalOf({ ...choices, approval: s.mine.approval?.choice ?? [] }, ids), approvalOf(choices, ids)]
    : [quadraticOf({ ...choices, quadratic: s.mine.quadratic?.choice ?? {} }, ids), quadraticOf(choices, ids)];
  return JSON.stringify(sent) === JSON.stringify(asked);
}

/** The Send that is running: a second tap joins it. */
let sending: Promise<SendOutcome> | null = null;

export async function sendBallots(
  ref: RoundRef,
  choices: TwoBallotChoices,
  onProgress: (progress: SendProgress) => void,
  options: SendOptions = {},
): Promise<SendOutcome> {
  assertRound(ref);
  sending ??= send(choices, onProgress, options).finally(() => { sending = null; });
  return sending;
}

async function send(choices: TwoBallotChoices, onProgress: (progress: SendProgress) => void, options: SendOptions): Promise<SendOutcome> {
  const before = load();
  const [deciding, comparison] = kindsOf(before);
  const kinds = options.decidingOnly ? [deciding] : [deciding, comparison];
  const failed: SendOutcome['failed'] = [];
  // Answers for every ballot asked for, one that arrived earlier included.
  const outcome = (): SendOutcome => {
    const s = load();
    const receipts = kinds.filter((kind) => !failed.some((f) => f.kind === kind))
      .map((kind) => receiptOf(s, kind)).filter((r): r is BallotReceipt => r !== null);
    return { sent: receipts.map((r) => r.kind), failed, receipts };
  };

  onProgress({ step: 'checking', fraction: 0 });
  // What a box has already is left alone; asked for with other choices, it is refused.
  for (const kind of kinds) if (before.mine[kind] && !isSame(before, kind, choices)) failed.push({ kind, reason: 'refused' });
  const todo = kinds.filter((kind) => !before.mine[kind]);
  if (todo.length > 0) {
    const refused = !isOpen(before) || !todo.every((kind) => isValid(before, kind, choices));
    if (refused || checked !== 'agree') {
      // Nothing goes without the boxes' answer, which the page asks for when it shows the vote.
      for (const kind of todo) failed.push({ kind, reason: refused ? 'refused' : 'box' });
      return outcome();
    }

    // About four seconds in all, with one ballot or two.
    await wait(600);
    const each = async (step: 'proving' | 'sending', from: number, span: number, ms: number) => {
      for (const [i, kind] of todo.entries()) {
        onProgress({ step, kind, fraction: from + (span * i) / todo.length });
        await wait(ms / todo.length);
      }
    };
    await each('proving', 0.1, 0.6, 1800);
    onProgress({ step: 'sealing', fraction: 0.7 });
    await wait(600);
    await each('sending', 0.75, 0.25, 1000);

    const failure = takeFailure();
    // Read again: the presenter may have moved the round on while this ran.
    update((s, now) => {
      for (const kind of todo) {
        if (!isOpen(s) || s.mine[kind] || !isValid(s, kind, choices)) {
          failed.push({ kind, reason: 'refused' });
        } else if (failure === 'both' || (failure === 'comparison' && kind === comparison)) {
          failed.push({ kind, reason: 'network', pasteCode: pasteCode(kind) });
        } else {
          const ids = s.ballot ?? [];
          const sent = { at: now - s.start, code: newCode() };
          if (kind === 'approval') s.mine.approval = { ...sent, choice: approvalOf(choices, ids) };
          else s.mine.quadratic = { ...sent, choice: quadraticOf(choices, ids) };
          // The phase alone changes: the clock runs on.
          s.phase = 'voted';
        }
      }
    });
  }
  if (failed.length === 0) onProgress({ step: 'done', fraction: 1 });
  return outcome();
}

export async function myReceipts(ref: RoundRef): Promise<BallotReceipt[]> {
  assertRound(ref);
  const s = load();
  return kindsOf(s).map((kind) => receiptOf(s, kind)).filter((r): r is BallotReceipt => r !== null);
}

/** Opens and counts the ballots after the close. The record stays the organizer's to publish. */
export async function openBallots(ref: RoundRef): Promise<void> {
  assertRound(ref);
  const before = load();
  if (!before.ballot) throw new Error('pilot/no-ballot: this round has no ballot yet');
  if (isOpen(before)) throw new Error('pilot/not-counted: the ballots cannot be opened yet');
  if (before.phase !== 'counting') return;
  await wait(1500);
  update((s) => { if (s.phase === 'counting') s.phase = 'result'; });
}

export async function readResult(ref: RoundRef): Promise<RoundResult | null> {
  assertRound(ref);
  return resultOfState(load());
}

export async function recount(ref: RoundRef): Promise<RecountVerdict> {
  assertRound(ref);
  return recountState(load());
}

/** Counts both polls again from the single ballots and compares with the result. */
export async function recountState(s: DemoState): Promise<RecountVerdict> {
  const result = resultOfState(s);
  if (!result) return { state: 'pending' };
  await wait(900);
  const same = [result.deciding, result.comparison].every((shown) => {
    if (!shown) return true;
    const again = countOf(s, shown.kind);
    return shown.order.every((id) => again.totals[id] === shown.totals[id]);
  });
  return {
    state: same ? 'matches' : 'differs',
    at: Date.now(),
    ballots: result.deciding.counted + (result.comparison?.counted ?? 0),
  };
}
