// The round's two polls in the demo layer (W3): no boxes, no proofs, no
// network; the same states and the same waits in miniature. Implements
// `TwoBallotsApi`.
import { quadraticProblem } from '../../pilot/rules.ts';
import type { BallotKind, BallotLink, BallotReceipt, BoxCheck, PollState, RecountVerdict, RoundRef, RoundResult, SendOptions, SendOutcome, SendProgress, TwoBallotChoices, TwoBallotSetup, TwoBallotState } from '../../pilot/types.ts';
import { PEOPLE } from './people.ts';
import {
  BALLOT_LINK, assertRound, ballotDrafts, ballotLabels, closesAtOf, countOf, isOpen, load, openVote, resultOfState, update,
  type DemoState,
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

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** The boxes' answer, asked again after every page load, as on the real layer. */
let checked: BoxCheck = 'unknown';

const kindsOf = (s: DemoState): BallotKind[] =>
  s.settings.decides === 'approval' ? ['approval', 'quadratic'] : ['quadratic', 'approval'];

function receiptOf(s: DemoState, kind: BallotKind): BallotReceipt | null {
  const poll = kindsOf(s).indexOf(kind) + 1;
  const base = (ballot: { at: number; code: string }) =>
    ({ kind, poll, sentAt: Math.min(s.start + ballot.at, Date.now()), receiptCode: ballot.code, onLedger: true });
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
    counted: s.phase === 'result',
    myReceipt: receiptOf(s, kind),
    boxCheck: checked,
  };
}

/** The organizer's step: opens both polls on the given drafts, which moves the demo to `voting`. */
export async function setUpTwoBallots(ref: RoundRef, setup: TwoBallotSetup): Promise<BallotLink> {
  assertRound(ref);
  await wait(1200);
  update((s, now) => {
    if (s.ballot) throw new Error('pilot/voting-open: this round has its ballot already');
    const known = new Set(s.proposals.map((p) => p.id));
    const ids = setup.drafts.map((d) => d.id);
    if (ids.length === 0 || ids.some((id) => !known.has(id))) throw new Error('pilot/no-such-draft: the ballot needs drafts of this round');
    if (!(setup.closesAt > now)) throw new Error('pilot/closes-in-the-past: voting must close later than now');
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
  await wait(700);
  checked = 'agree';
  return checked;
}

/** A code for the person to keep. Random, so it says nothing about the choices. */
function newCode(): string {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const text = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => letters[b % letters.length]).join('');
  return `${text.slice(0, 4)}-${text.slice(4)}`;
}

/** Why a ballot is not taken now, or null. */
function refusal(s: DemoState, kind: BallotKind, choices: TwoBallotChoices): string | null {
  if (!isOpen(s)) return 'closed';
  if (s.mine[kind]) return 'sent already';
  const ids = s.ballot ?? [];
  if (kind === 'approval') return choices.approval.every((id) => ids.includes(id)) ? null : 'unknown draft';
  return quadraticProblem(choices.quadratic, s.settings.credits, ids);
}

export async function sendBallots(
  ref: RoundRef,
  choices: TwoBallotChoices,
  onProgress: (progress: SendProgress) => void,
  options?: SendOptions,
): Promise<SendOutcome> {
  assertRound(ref);
  const before = load();
  const [deciding, comparison] = kindsOf(before);
  // What is on the ledger already is not sent again: the retry after one ballot failed sends the other.
  const kinds = (options?.decidingOnly ? [deciding] : [deciding, comparison]).filter((kind) => !before.mine[kind]);

  // About four seconds in all, with one ballot or two.
  const steps: { progress: SendProgress; ms: number }[] = [
    { progress: { step: 'checking', fraction: 0.05 }, ms: 600 },
    ...kinds.map((kind, i) => ({ progress: { step: 'proving' as const, kind, fraction: 0.15 + (0.45 * i) / kinds.length }, ms: 1800 / kinds.length })),
    ...kinds.map((kind, i) => ({ progress: { step: 'sealing' as const, kind, fraction: 0.6 + (0.15 * i) / kinds.length }, ms: 600 / kinds.length })),
    ...kinds.map((kind, i) => ({ progress: { step: 'sending' as const, kind, fraction: 0.75 + (0.2 * i) / kinds.length }, ms: 1000 / kinds.length })),
  ];
  for (const { progress, ms } of steps) {
    onProgress(progress);
    await wait(ms);
  }

  const failure = takeFailure();
  const outcome: SendOutcome = { sent: [], failed: [], receipts: [] };
  // Read again: the presenter may have moved the round on while this ran.
  update((s, now) => {
    for (const kind of kinds) {
      if (refusal(s, kind, choices)) {
        outcome.failed.push({ kind, reason: 'refused' });
        continue;
      }
      if (failure === 'both' || (failure === 'comparison' && kind === comparison)) {
        outcome.failed.push({ kind, reason: 'network', pasteCode: `SAMPLE-CODE-${kind.toUpperCase()}-${newCode()}` });
        continue;
      }
      const sent = { at: now - s.start, code: newCode() };
      if (kind === 'approval') s.mine.approval = { ...sent, choice: [...choices.approval] };
      else s.mine.quadratic = { ...sent, choice: { ...choices.quadratic } };
      outcome.sent.push(kind);
      const receipt = receiptOf(s, kind);
      if (receipt) outcome.receipts.push(receipt);
    }
    // The phase alone changes: the clock runs on.
    if (outcome.sent.length > 0) s.phase = 'voted';
  });
  if (outcome.failed.length === 0) onProgress({ step: 'done', fraction: 1 });
  return outcome;
}

export async function myReceipts(ref: RoundRef): Promise<BallotReceipt[]> {
  assertRound(ref);
  const s = load();
  return kindsOf(s).map((kind) => receiptOf(s, kind)).filter((r): r is BallotReceipt => r !== null);
}

/** Opens and counts the ballots after the close. The record stays the organizer's to publish. */
export async function openBallots(ref: RoundRef): Promise<void> {
  assertRound(ref);
  if (load().phase !== 'counting') return;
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
