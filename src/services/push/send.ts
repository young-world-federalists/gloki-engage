// Sending push notifications: the calls to the relay, and the rules for which
// of a member's acts sends what. Loaded only after an act that may send
// (onWrite.ts), so nothing here is in the first download.
//
// What travels is sealed for the community's members (seal.ts): a code, the
// issue's address and times, never a word anyone wrote. Only a members-only
// community's issues send, and only issues that community lists: a link can
// name any community, and its mailbox must not be written to for a stranger's.
//
// Nothing here reads or sends anything because someone voted.
import { RELAY } from './config.ts';
import { collapseFor, deriveKeys, newMessage, seal, slotFor, type PushKeys, type PushMessage } from './seal.ts';
import type { IssueRef, IssueWrite } from './onWrite.ts';
import { closingTime, parseVotePlan } from '../pathway/plan.ts';
import { voteRules } from '../pathway/decisions.ts';
import type { VotePlan } from '../../types/pathway';

const HOUR_S = 60 * 60;
const DAY_S = 24 * HOUR_S;
/** A vote at least this long gets the "closes tomorrow" reminder when it opens. */
const REMINDER_MIN_S = 36 * HOUR_S;
const SOLUTION_GAP_S = 6 * HOUR_S;
const OPEN_GAP_S = 30 * 60;
const REMINDER_TTL_S = 12 * HOUR_S;
const RELAY_TIMEOUT_MS = 10_000;

/** The codes of the messages (the worker's words are keyed by them). */
export const CODE = { issueNew: 1, solutionNew: 2, voteOpen: 3, voteSoon: 4, voteClosed: 5 } as const;

// ─── The relay ──────────────────────────────────────────────────────────────

/** One request to the relay. It gives up after a while, so a silent relay holds nothing back for long. */
export function relay(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${RELAY}${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
  });
}

export interface SendOptions {
  collapse: string;
  gap?: number;
  ttl?: number;
  /** This device's registration in the mailbox: the sender is not told of their own act. */
  except?: string;
}

async function post(keys: PushKeys, msg: PushMessage, options: SendOptions, later?: { at: number; slot: string }): Promise<void> {
  await relay('POST', '/v1/send', { mailbox: keys.mailbox, sealed: await seal(keys, msg), ...options, ...later });
}

export const sendNow = (keys: PushKeys, msg: PushMessage, options: SendOptions): Promise<void> => post(keys, msg, options);

/** Schedules a message for `at` (seconds); the same slot again replaces it. */
export const schedule = (keys: PushKeys, msg: PushMessage, at: number, slot: string, options: SendOptions): Promise<void> =>
  post(keys, msg, options, { at, slot });

export async function cancel(keys: PushKeys, slot: string): Promise<void> {
  await relay('DELETE', '/v1/slot', { mailbox: keys.mailbox, slot });
}

// ─── The rules ──────────────────────────────────────────────────────────────

/** What the rules ask the app. Replaced in tests. */
export interface RuleDeps {
  /** The mailbox keys of the issue's community, or null when its acts send nothing. */
  keysFor(issue: IssueRef): Promise<PushKeys | null>;
  /** This device's registration in a mailbox, if it has one. */
  ownReg(mailbox: string): Promise<string | undefined>;
  /** The issue's step and vote plan, read now (a page reloaded between two acts). */
  readIssue(issue: IssueRef): Promise<{ stage: string | null; plan: VotePlan | null }>;
  /** A secret vote's own closing time (seconds), from the link just stored. */
  pollClose(issue: IssueRef, link: unknown): Promise<number | null>;
  /**
   * Resolves once every ballot box reads the secret vote just linked, or after a bounded wait.
   * A set-up can finish when one box carries the vote, while a ballot waits for both (PR 69):
   * "Voting has opened" must not come before a member can vote. Absent: no wait.
   */
  boxesCarry?(issue: IssueRef, link: unknown): Promise<void>;
  needsBacker(): boolean;
  /** Milliseconds. */
  now(): number;
}

interface Plan {
  mode: 'open' | 'secret';
  /** Seconds. */
  close?: number;
  /** The closing time was moved: only a running vote's can be. */
  moved: boolean;
}

/** What this page remembers of an issue between the acts on it. */
interface Known {
  plan?: Plan;
  voting?: boolean;
  announced?: boolean;
  /** The closing time the notices now stand on (seconds). */
  close?: number;
}

function planOf(plan: VotePlan): Plan {
  // A planned date that nothing enforces (an 'advisory' close) is no closing time to announce.
  const close = plan.rules.close === 'fixed' || plan.mode === 'secret' ? closingTime(plan) : null;
  return { mode: plan.mode, moved: plan.changes.length > 0, ...(close ? { close: Math.floor(Date.parse(close) / 1000) } : {}) };
}

// How long "Voting has opened" waits for the second box (a box's join gives up after 120 s), and
// how often it asks. After that it goes out anyway: the vote page names a box that is missing.
const BOXES_WAIT_MS = 3 * 60_000;
const BOXES_RETRY_MS = 15_000;

export function createRules(deps: RuleDeps) {
  const issues = new Map<string, Known>();
  const queues = new Map<string, Promise<void>>();

  const known = (issueId: string): Known => {
    let entry = issues.get(issueId);
    if (!entry) issues.set(issueId, (entry = {}));
    return entry;
  };
  const seconds = () => Math.floor(deps.now() / 1000);
  const address = (issue: IssueRef): [string, string, string] => [issue.host.server, issue.host.agent, issue.issueId];

  // One act after another for each issue: a plan is read before the move that follows it.
  function inTurn(issueId: string, act: () => Promise<void>): Promise<void> {
    const next = (queues.get(issueId) ?? Promise.resolve()).then(act).catch((err) => {
      console.warn('[Push] nothing was sent:', err);
    });
    queues.set(issueId, next);
    return next;
  }

  async function immediate(keys: PushKeys, code: number, issue: IssueRef, scope: string, gap: number, e?: number): Promise<void> {
    const except = await deps.ownReg(keys.mailbox).catch(() => undefined);
    const msg = newMessage(code, seconds(), { i: address(issue), e });
    await sendNow(keys, msg, { collapse: await collapseFor(keys, scope), gap, ...(except ? { except } : {}) });
  }

  // The reminders go to every device, the sender's too: nobody is told of their own act by them.
  async function reminders(keys: PushKeys, issue: IssueRef, close: number, when: 'open' | 'change'): Promise<void> {
    const now = seconds();
    if (close <= now) return;
    const soon = close - DAY_S;
    const wanted = when === 'open' ? close - now >= REMINDER_MIN_S : soon > now + HOUR_S;
    const at = async (code: number, time: number, name: string, ttl?: number) =>
      schedule(keys, newMessage(code, time, { i: address(issue), e: close }), time, await slotFor(keys, issue.issueId, code), {
        collapse: await collapseFor(keys, `${name}|${issue.issueId}`),
        gap: 0,
        ...(ttl ? { ttl } : {}),
      });
    await Promise.all([
      wanted
        ? at(CODE.voteSoon, soon, 'soon', REMINDER_TTL_S)
        : when === 'change'
          ? slotFor(keys, issue.issueId, CODE.voteSoon).then((slot) => cancel(keys, slot))
          : null,
      at(CODE.voteClosed, close, 'closed'),
    ]);
  }

  /** Voting can be done now: says so, once, and sets the reminders. */
  async function opened(issue: IssueRef, entry: Known, close: number | undefined): Promise<void> {
    entry.announced = true;
    entry.close = close;
    const keys = await deps.keysFor(issue);
    if (!keys) return;
    await Promise.all([
      immediate(keys, CODE.voteOpen, issue, `open|${issue.issueId}`, OPEN_GAP_S, close),
      close === undefined ? null : reminders(keys, issue, close, 'open'),
    ]);
  }

  /** A running vote's closing time may have changed: the reminders are set again. */
  async function moved(issue: IssueRef, entry: Known, close: number | undefined): Promise<void> {
    entry.announced = true;
    if (close === undefined || close === entry.close) return;
    entry.close = close;
    const keys = await deps.keysFor(issue);
    if (keys) await reminders(keys, issue, close, 'change');
  }

  async function cancelReminders(keys: PushKeys, issueId: string): Promise<void> {
    await Promise.all([CODE.voteSoon, CODE.voteClosed].map(async (code) => cancel(keys, await slotFor(keys, issueId, code))));
  }

  async function onStage(write: IssueWrite, entry: Known): Promise<void> {
    const stage = write.values?.stage;
    if (stage === 'mandate') {
      entry.voting = false;
      const keys = await deps.keysFor(write);
      if (!keys) return;
      await cancelReminders(keys, write.issueId);
      return;
    }
    if (stage !== 'vote') return;
    entry.voting = true;
    if (entry.announced) return;
    if (!entry.plan) {
      const read = (await deps.readIssue(write)).plan;
      if (read) entry.plan = planOf(read);
    }
    // A vote planned as secret opens when its ballot is set up (`secret_ballot`), not now.
    if (entry.plan?.mode === 'secret') return;
    await opened(write, entry, entry.plan?.close);
  }

  // `vote_plan` is written before the move to the Vote (nothing to say yet), once
  // after it (the ballot checked again), when the closing time moves, and when a
  // secret plan is made open.
  async function onPlan(write: IssueWrite, entry: Known): Promise<void> {
    const read = parseVotePlan(write.values?.value);
    if (read.kind !== 'plan') return;
    const plan = planOf(read.plan);
    entry.plan = plan;
    const running =
      entry.voting || plan.moved || (entry.voting === undefined && plan.mode === 'open' && (await deps.readIssue(write)).stage === 'vote');
    if (!running || plan.mode === 'secret') return;
    entry.voting = true;
    if (entry.announced || plan.moved) await moved(write, entry, plan.close);
    else await opened(write, entry, plan.close);
  }

  // A secret vote closes when its poll says, which can differ from the plan: the
  // organizer picks a new time when the planned one is too close.
  async function onBallotLink(write: IssueWrite, entry: Known): Promise<void> {
    entry.voting = true;
    if (!entry.announced) await deps.boxesCarry?.(write, write.values?.value).catch(() => {});
    const close = (await deps.pollClose(write, write.values?.value).catch(() => null)) ?? undefined;
    if (close === undefined) {
      // When it closes is not known: reminders set for the open vote it was before must not go out.
      const keys = await deps.keysFor(write);
      if (keys) await cancelReminders(keys, write.issueId);
    }
    if (entry.announced) await moved(write, entry, close);
    else await opened(write, entry, close);
  }

  return {
    write(write: IssueWrite): Promise<void> {
      return inTurn(write.issueId, async () => {
        const entry = known(write.issueId);
        if (write.method === 'add_proposal') {
          if (!deps.needsBacker()) return;
          const keys = await deps.keysFor(write);
          if (keys) await immediate(keys, CODE.solutionNew, write, `solution|${write.issueId}`, SOLUTION_GAP_S);
        } else if (write.method === 'set_stage') {
          await onStage(write, entry);
        } else if (write.method === 'set_property' && write.values?.key === 'vote_plan') {
          await onPlan(write, entry);
        } else if (write.method === 'set_property' && write.values?.key === 'secret_ballot') {
          await onBallotLink(write, entry);
        }
      });
    },
    created(issue: IssueRef): Promise<void> {
      return inTurn(issue.issueId, async () => {
        const keys = await deps.keysFor(issue);
        if (keys) await immediate(keys, CODE.issueNew, issue, 'new', OPEN_GAP_S);
      });
    },
  };
}

// ─── The app ────────────────────────────────────────────────────────────────

export const rules = createRules({
  async keysFor(issue) {
    const { isDemoDataMode } = await import('../dataMode.ts');
    if (isDemoDataMode() || !issue.communityId) return null;
    const { issuePass, NO_PASS } = await import('../contracts/glokiEngageCommunity.ts');
    // NO_PASS: an open community, one that did not answer, or one that does not list this issue.
    const pass = await issuePass(issue.communityId, issue.issueId, issue.host);
    return pass === NO_PASS ? null : deriveKeys(pass, issue.communityId);
  },
  async ownReg(mailbox) {
    const { get } = await import('./store.ts');
    return (await get<{ reg: string }>('boxes', mailbox))?.reg;
  },
  async readIssue(issue) {
    const [{ readIssuePlans }, { currentAgent }] = await Promise.all([import('../contracts/issuePlan.ts'), import('../ibc.ts')]);
    const plans = await readIssuePlans(issue.host.server, currentAgent() ?? '', issue.issueId);
    return { stage: plans.stage, plan: plans.vote.kind === 'plan' ? plans.vote.plan : null };
  },
  async pollClose(issue, value) {
    const { issueBallotLink, issuePoll, readSecretBallot } = await import('../contracts/secretBallot.ts');
    const link = issueBallotLink(issue.issueId, value, true);
    if (link === 'open' || link === 'unusable') return null;
    return issuePoll(await readSecretBallot(link), issue.issueId)?.closesAt ?? null;
  },
  // Asked the way the vote page asks (checkWithBoxes), from the organizer's own page right after
  // set-up: the same question every member's page puts, so it tells a box nothing about anyone.
  async boxesCarry(issue, value) {
    const { checkWithBoxes, issueBallotLink, readSecretBallot } = await import('../contracts/secretBallot.ts');
    const link = issueBallotLink(issue.issueId, value, true);
    if (link === 'open' || link === 'unusable') return;
    const until = Date.now() + BOXES_WAIT_MS;
    while (Date.now() < until) {
      const state = await readSecretBallot(link, true).catch(() => null);
      if (state && (await checkWithBoxes(state)) === 'agree') return;
      await new Promise((resolve) => setTimeout(resolve, BOXES_RETRY_MS));
    }
  },
  needsBacker: () => voteRules().needsBacker,
  now: () => Date.now(),
});
