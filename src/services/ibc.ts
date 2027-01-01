// The app's one connection to the user's own ibc node (ibc-go), through the
// @ouripoupko/ibc client. The app never holds the user's keys: it has a key of
// its own, and the user approves on their node's page (a popup) whatever the
// app may not do silently. THE ONLY module that talks to IbcApp.
//
// One click of trust: at sign-in the user trusts the app with every contract
// source it uses (contractSources.ts). From then on the user's node signs
// silently what the app asks: reads, calls, deploys, joins and leaves; only
// the functions a source excludes, and anything the user left out, open the
// node's page for the passkey.
//
// A contract is read from the user's own copy when they hold it (as a partner
// or a guest); otherwise from its host's public copy. A write needs a copy, so
// writing to a contract the user doesn't hold joins it as a guest first.
import * as ibcClient from '@ouripoupko/ibc';
import {
  Ibc,
  IbcApp,
  approve,
  checksum,
  needsApproval,
  sourceHashOf,
  toHex,
  type ApprovalRequest,
  type ApprovalResult,
  type CallOptions,
  type ContractSummary,
  type IbcEvent,
  type Sources,
  type StreamStatus,
} from '@ouripoupko/ibc';
import { TRUSTED_SOURCES } from './contractSources';
import { getStoredLocale, translate } from '../i18n';
import { isDemoDataMode } from './dataMode';
import { coded, errorCode, isUnreachable, isWrongTime } from './errorText';
import { CLIENT_FIRST_DELAY_MS, reconnectPacer, visibilityCatchUp } from './liveSync';
import { readGates } from './readGate';
import { withTimeLimit } from '../utils/timeLimit';
import { textAsItArrives, withIdleLimit } from '../utils/idleLimit';
import { writeEnded, writeStarted } from './appUpdate';
import { approveInTime, checkTimeLeft } from './approvalDeadline';

/** Where a contract lives: a node, and the agent there whose copy is read. */
export interface ContractHost {
  server: string;
  agent: string;
}

/**
 * A contract source as the app uses it: its Solidity files, its root
 * contract's name in them, whether the user's copies are proposed public,
 * and the functions the node asks the user about each time (contractSources.ts).
 */
export interface ContractSource {
  source: Sources;
  contractName: string;
  isPublic?: boolean;
  exclude?: string[];
}

/** The name the node's page shows the user, next to the app's site. */
const APP_NAME = 'Gloki';

/** How long a session's first questions to the node may take: one that hangs must end in words, not in a spinner. */
const NODE_ANSWERS_WITHIN_MS = 20_000;
/**
 * How long the list of the person's contracts may stay silent: before its answer starts, and
 * between two parts of it. Not a limit on the whole: the list carries every contract's source
 * (hundreds of KB), and a slow line that still receives it is never cut off (`contractsAsTheyArrive`).
 */
const LIST_SILENT_WITHIN_MS = 30_000;
/** From then on the loading screen says that the list is still on its way (`onListProgress`). */
const LIST_SLOW_AFTER_MS = 10_000;
/** The same for a read of the person's own copy, unless the caller sets less: as long as a public read may take (readGate.ts). */
const READ_ANSWERS_WITHIN_MS = 60_000;

let app: IbcApp | null = null;
/**
 * The agent this page is signed in as, from the moment signIn or resume names
 * it; null otherwise. `app` alone does not say it: it may be prepared for the
 * agent this browser last acted for while someone else signs in.
 */
let sessionAgent: string | null = null;
/** Counts signIn, resume and endSession, so that a slow resume never starts a session that is no longer wanted. */
let sessionTurn = 0;
/** What the node lists: the contracts by id, and the rows still without one (`listed`). */
interface Holdings {
  found: Map<string, ContractSummary>;
  unfinished: ContractSummary[];
  /** When the list came. */
  at: number;
}
let held: Holdings | null = null;
let heldLoading: Promise<Holdings> | null = null;

const eventListeners = new Set<(event: IbcEvent) => void>();
let detach: (() => void) | null = null;

const sameAgent = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Whether a quiet call was refused because the user's node would have to ask them first. */
export function needsTrust(err: unknown): boolean {
  for (let at = err, depth = 0; at instanceof Error && depth < 4; at = at.cause, depth++) {
    if (needsApproval(at)) return true;
  }
  return false;
}

/**
 * The client's error, as the app shows it: a revert reads as the contract
 * wrote it. Approvals open straight from clicks (see Approvals), but a popup
 * blocker can still refuse the window: the user clicks again to continue.
 */
function contractError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  if (message === 'the approval window was blocked') {
    return coded('Your browser blocked the approval window of your node. Click again to continue.', 'blocked', err);
  }
  // Each error keeps the code a screen can act on (services/errorText.ts): a
  // contract's refusal, a node that did not answer, or what the cause carried.
  const out = new Error(message.replace(/^execution reverted: /, ''), { cause: err }) as Error & { code?: string };
  const code = errorCode(err)
    ?? (/^execution reverted/.test(message) ? 'refused'
      : isWrongTime(err) ? 'clock'
      : isUnreachable(err) ? 'unreachable'
        : undefined);
  if (code) out.code = code;
  return out;
}

/** The node takes a signed request within a minute of its signing: one turned away after about that long was late on its way. */
const LATE_AFTER_MS = 55_000;

/**
 * A signed request. When the node turns it away for its time (nothing was done), a request that was long
 * on its way reads as a node that could not be reached; one answered sooner means that this device's
 * clock is wrong ('clock').
 */
async function signedNow<T>(sent: Promise<T>): Promise<T> {
  const since = Date.now();
  try {
    return await sent;
  } catch (err) {
    if (!isWrongTime(err)) throw err;
    if (Date.now() - since >= LATE_AFTER_MS) throw coded('The request reached the node too late: timed out', 'unreachable', err);
    throw coded(err instanceof Error ? err.message : String(err), 'clock', err);
  }
}

// ─── Approvals ──────────────────────────────────────────────────────────────
//
// The node's approval page opens only straight from a click: browsers block a
// window opened later. So an approval opens at once only within the click's
// own task. One that comes after anything was waited for (a reply from a
// node, an approval before it) first asks the user for one more click, in a
// short dialog (ApprovalPrompt) whose button opens the page.

let clickTask = false;
let approvedSinceClick = false;

if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      if (!e.isTrusted) return;
      clickTask = true;
      setTimeout(() => {
        clickTask = false;
      });
      if (!(e.target instanceof Element && e.target.closest('[data-approval-prompt]'))) approvedSinceClick = false;
    },
    true,
  );
}

/**
 * Shows the dialog asking for one more click; `again` when the user approved
 * something since their own click. Its button calls `proceed` from its click;
 * closing it calls `dismiss`. `purpose` names a step the app starts by itself,
 * so the dialog can say why it opened.
 */
export type ApprovalPurpose = 'finishVerification' | 'renewTrust';
type ApprovalPrompter = (again: boolean, proceed: () => void, dismiss: () => void, purpose?: ApprovalPurpose) => void;
let prompter: ApprovalPrompter | null = null;

/** The dialog that asks for one more click (one at a time; ApprovalPrompt mounts it). */
export function setApprovalPrompter(p: ApprovalPrompter | null): void {
  prompter = p;
}

/** Runs `open` (which opens the node's approval page) straight from a click: this one, or the dialog's. */
function approval<T>(open: () => Promise<T>, purpose?: ApprovalPurpose): Promise<T> {
  const run = () => open().finally(() => {
    approvedSinceClick = true;
  });
  if (clickTask || !prompter) return run();
  const ask = prompter;
  return new Promise<T>((resolve, reject) => {
    ask(
      approvedSinceClick,
      () => run().then(resolve, reject),
      // Nothing was opened, so nothing can have been sent.
      () => reject(coded('the approval window was closed', 'dismissed')),
      purpose,
    );
  });
}

/** The app, only while its connection acts for the agent this page is signed in as: no call goes out as anyone else. */
function acting(): IbcApp | null {
  return app?.ibc && sameAgent(app.ibc.agent, sessionAgent) ? app : null;
}

function connected(): IbcApp {
  const a = acting();
  if (!a) throw coded('Not signed in to a node', 'signed-out');
  return a;
}

/** Stops a call that waited (for the stream, or for the person) while its session ended: it is not sent. */
function stillActing(a: IbcApp): void {
  if (acting() !== a) throw coded('Not signed in to a node', 'signed-out');
}

const appKeyOf = (a: IbcApp): string => toHex(a.ibc!.appKey!.publicKey);

// ─── Trust after an update ──────────────────────────────────────────────────
//
// The node keeps the user's trust per contract source, as it was when they
// approved it. When this app ships a changed source (a contract's new version,
// or a new contract), nothing of it is trusted yet: every read, write, join or
// deploy on it would open the node's page, one passkey each. So the first
// such action asks once to trust the app's sources as they are now, and then
// carries on silently. The node's page shows what the user approved before as
// it was, so a source or function they left out stays out. It asks at most
// once per set of sources (TRUSTED_SOURCES), per agent, in this browser.

const RENEWED_KEY = 'gloki.trustRenewed';
// The functions the node asks about each time, whatever the user trusts:
// needing the passkey for these says nothing about an update.
const ASKED_ANYWAY = new Set(TRUSTED_SOURCES.flatMap((s) => s.exclude ?? []));
let sourcesStampCache: string | null = null;
// Asked on this page already (or being asked: `renewing`).
let trustAskedThisPage = false;
let renewing: Promise<boolean> | null = null;

function sourcesStamp(): string {
  sourcesStampCache ??= TRUSTED_SOURCES.map((s) => sourceHashOf(s.source)).join(',');
  return sourcesStampCache;
}

function renewedMark(a: IbcApp): string {
  return `${(a.agent ?? '').toLowerCase()}|${sourcesStamp()}`;
}

function markTrustCurrent(a: IbcApp): void {
  try {
    localStorage.setItem(RENEWED_KEY, renewedMark(a));
  } catch {
    /* without storage it may ask once more, after a reload */
  }
  trustAskedThisPage = true;
}

function trustRenewalDue(a: IbcApp): boolean {
  if (trustAskedThisPage) return false;
  try {
    return localStorage.getItem(RENEWED_KEY) !== renewedMark(a);
  } catch {
    return true;
  }
}

function trustRequest(sources: readonly ContractSource[]): Parameters<IbcApp['trust']>[0] {
  return sources.map(({ source, contractName, isPublic, exclude }) => ({
    source,
    contract: contractName,
    ...(isPublic ? { public: true } : {}),
    ...(exclude ? { exclude } : {}),
  }));
}

/**
 * Asks the signed-in person to trust the app with these sources. Not through
 * the client's own `trust`: that would make this browser act for whichever
 * passkey was picked on the node's page.
 */
async function askTrust(a: IbcApp, sources: readonly ContractSource[], purpose?: ApprovalPurpose): Promise<void> {
  const request = { type: 'trust', sources: trustRequest(sources), appKey: appKeyOf(a), appName: APP_NAME, ...pageHints(a) };
  sameApprover(a, await approval(() => approve(a.node, request as Parameters<typeof approve>[1]), purpose));
}

/** The answer of the node's page, if the person approved there as the agent this page is signed in as. */
function sameApprover(a: IbcApp, result: ApprovalResult): ApprovalResult {
  if (result.agent && !sameAgent(result.agent, a.ibc!.agent)) throw coded('approved with another account', 'other-account');
  return result;
}

/**
 * After a silent action needed the user's approval: if that may be because
 * this app's sources changed since the user trusted it, asks them once to
 * trust the current ones. Resolves true when they did (try the action
 * silently again), false when it should go to the node's page as before.
 * Throws when the user dismissed the one-more-click dialog: nothing was sent.
 */
async function renewTrust(a: IbcApp, method?: string): Promise<boolean> {
  if (method && ASKED_ANYWAY.has(method)) return false;
  // Actions that need it at the same moment (a page's reads) wait for the one ask.
  if (renewing) return renewing;
  if (!trustRenewalDue(a)) return false;
  // Asked once per page whatever the outcome: a user who says no here is
  // asked for this one action on the node's page, and not again for trust.
  trustAskedThisPage = true;
  renewing = (async () => {
    try {
      await askTrust(a, TRUSTED_SOURCES, 'renewTrust');
    } catch (err) {
      // Nothing was opened, or it was approved as someone else: this person has not answered yet.
      if (['dismissed', 'other-account'].includes(errorCode(err) ?? '')) {
        trustAskedThisPage = false;
        throw err;
      }
      return false;
    }
    markTrustCurrent(a);
    trustRenewals += 1;
    refusalsForgiven = readRefusals;
    return true;
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

/**
 * What the node's page may use to ask less, and which a node that does not
 * know them ignores (see GDI-Private notes/2026-12-26-passkey-prompts.md):
 * the agent the app acts for, so a page that has to sign the browser in again
 * asks for that passkey at once (one prompt instead of two: on a phone, a
 * Home Screen app opens the node's page in a browser of its own that keeps
 * nothing); and the theme the person chose in Gloki, if not Auto.
 */
function pageHints(a: IbcApp): { agent?: string; theme?: 'light' | 'dark' } {
  const theme = typeof document === 'undefined' ? null : document.documentElement.getAttribute('data-theme');
  return {
    ...(a.agent ? { agent: a.agent } : {}),
    ...(theme === 'light' || theme === 'dark' ? { theme } : {}),
  };
}

// ─── The node's page, opened in the tap ─────────────────────────────────────
//
// A step the node always asks about (a stage move, a vouch, letting someone
// in) usually reaches the node only after the app asked the network
// something, too late for the browser to open a window: the person then
// taps "Continue" in a dialog first. A client that has `openApproval`
// (ibc-go, GDI-Private notes/2026-12-26-passkey-prompts.md) lets the app open
// the node's page in the tap itself, before it knows the request; the page
// then asks for the passkey by itself. With today's client nothing changes.

type OpenApproval = (node: string, options?: { theme?: 'light' | 'dark' }) => Window | null;
type ApproveWith = (node: string, request: unknown, options?: { popup?: Window | null }) => Promise<ApprovalResult>;
const openApprovalWindow = (ibcClient as unknown as { openApproval?: OpenApproval }).openApproval;

let openedInTap: Window | null = null;

/**
 * Call first thing in the click handler of a step the node always asks
 * about: opens the node's page now, if the client can, for the step's
 * approval. Returns a function to call when the step is over, which closes
 * the page if nothing used it.
 */
export function openNodeInTap(): () => void {
  const a = acting();
  if (!openApprovalWindow || !clickTask || !a || isDemoDataMode()) return () => {};
  openedInTap?.close();
  const { theme } = pageHints(a);
  const popup = openApprovalWindow(a.node, theme ? { theme } : {});
  openedInTap = popup;
  return () => {
    if (openedInTap === popup) {
      openedInTap = null;
      popup?.close();
    }
  };
}

/** Runs a click's step with the node's page opened in the tap (openNodeInTap). Call it straight from onClick. */
export async function inTap<T>(step: () => Promise<T>): Promise<T> {
  const close = openNodeInTap();
  try {
    return await step();
  } finally {
    close();
  }
}

/** Takes the page opened in the tap, if it is still there. */
function takeOpenedPage(): Window | null {
  const popup = openedInTap && !openedInTap.closed ? openedInTap : null;
  openedInTap = null;
  return popup;
}

/**
 * The app's own words for a call, which the node's page shows as Gloki's,
 * above its own account of the call (a node that does not know them ignores
 * them). Only for the steps the node always asks about.
 */
function sayFor(request: ApprovalRequest): string | undefined {
  if (request.type !== 'call' || !ASKED_ANYWAY.has(request.method)) return undefined;
  const words = translate(getStoredLocale(), `approval.say.${request.method}`, '');
  return words && words !== `approval.say.${request.method}` ? words.slice(0, 140) : undefined;
}

/** Opens the node's approval page for `request`: in the page opened in the tap, or from a click (see Approvals). */
async function askNode(a: IbcApp, request: ApprovalRequest, purpose?: ApprovalPurpose, timeLeft?: () => number): Promise<ApprovalResult> {
  stillActing(a);
  const say = sayFor(request);
  const sent = { ...request, appKey: appKeyOf(a), appName: APP_NAME, ...pageHints(a), ...(say ? { say } : {}) };
  const popup = takeOpenedPage();
  return sameApprover(a, popup
    ? await approveInTime(() => (approve as unknown as ApproveWith)(a.node, sent, { popup }), timeLeft, popup)
    : await approval(() => approveInTime(() => approve(a.node, sent as Parameters<typeof approve>[1]), timeLeft), purpose));
}

// How many writes to each contract the stream has told of. A read that others
// share is only as good as the last write before it: whoever shares reads
// compares this number, so a page that reads again because of a write is never
// given the answer to a read that set out before it.
const writeCounts = new Map<string, number>();
// The same, by the function each write called (its selector; '' when the event names none).
const writeCountsBySelector = new Map<string, Map<string, number>>();

/** The number of writes to `contract` seen so far; a shared read is stale once it differs. */
export function writesSeen(contract: string): number {
  return writeCounts.get(contract) ?? 0;
}

/** The writes to `contract` seen so far, leaving out those whose function is in `unchangedBy`. */
function writesThatMatter(contract: string, unchangedBy?: ReadonlySet<string>): number {
  let n = writesSeen(contract);
  if (!unchangedBy) return n;
  for (const [selector, count] of writeCountsBySelector.get(contract) ?? []) if (unchangedBy.has(selector)) n -= count;
  return n;
}

function countWrite(contract: string, selector: string | undefined): void {
  writeCounts.set(contract, writesSeen(contract) + 1);
  const bySelector = writeCountsBySelector.get(contract) ?? new Map<string, number>();
  writeCountsBySelector.set(contract, bySelector);
  const key = (selector ?? '').toLowerCase();
  bySelector.set(key, (bySelector.get(key) ?? 0) + 1);
}

function attachStream(a: IbcApp): void {
  detach?.();
  detach = a.onEvent((event) => {
    if (event.action === 'deploy_contract' || event.action === 'join_contract') held = null;
    if (event.action === 'contract_write' && event.contract) countWrite(event.contract, event.selector);
    for (const listener of eventListeners) listener(event);
  });
  watchStreamStatus(a);
}

// The stream's state, told to whoever asks (onStreamStatus). The app whose
// state is told stays watched until another takes its place, so closing it
// (signing out, another node) is told too.
const statusListeners = new Set<(status: StreamStatus) => void>();
let streamStatus: StreamStatus = 'closed';
/**
 * Bumped whenever events may have been lost: at each change of the stream's
 * state, and at each catch-up (a tab back after a while hidden, the browser
 * online again; eventsMayBeLost). No shared or kept answer outlives it.
 */
let streamBreaks = 0;

/**
 * Events may have been lost (a catch-up: the page is about to read again what
 * it shows): no answer read before now is given again. A laptop that slept
 * with its stream still "open" is caught here, by the tab's return or the
 * network's. The same for every page, whatever its reader did.
 */
export function eventsMayBeLost(): void {
  streamBreaks += 1;
}

// The catch-ups' own triggers (liveSync.ts), watched here too, so that a read
// made after one is never answered from before it, whoever reads.
if (typeof document !== 'undefined') {
  const fromTab = visibilityCatchUp(undefined, document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', () => {
    if (fromTab(document.visibilityState !== 'hidden')) eventsMayBeLost();
  });
}
if (typeof window !== 'undefined') window.addEventListener('online', eventsMayBeLost);
let statusOf: IbcApp | null = null;
let unwatchStatus: (() => void) | null = null;

function tellStatus(status: StreamStatus): void {
  if (status === streamStatus) return;
  streamStatus = status;
  for (const listener of statusListeners) listener(status);
}

function watchStreamStatus(a: IbcApp): void {
  if (statusOf === a) return;
  unwatchStatus?.();
  statusOf = a;
  // The client tells `reconnecting` once per failed try, just before it works
  // out its wait from `reconnectDelayMs`: setting it here keeps each wait at
  // most 3 s (liveSync.ts, reconnectPacer), so pages catch up soon after the
  // node is back. The same for every page; it asks the node for nothing else.
  const pace = reconnectPacer();
  unwatchStatus = a.onStatus((status) => {
    const base = pace(status);
    if (a.ibc) a.ibc.reconnectDelayMs = base ?? CLIENT_FIRST_DELAY_MS;
    // Events may be lost while the stream is not open: answers kept through
    // other writes (`unchangedBy`) are not kept past any change of state.
    streamBreaks += 1;
    tellStatus(status);
  });
  tellStatus(a.streamStatus);
}

// ─── Session ────────────────────────────────────────────────────────────────

/** Closes the connection and forgets what was read through it. This browser keeps the app's key and agent. */
function closeApp(): void {
  detach?.();
  detach = null;
  app?.ibc?.close();
  app = null;
  held = null;
  heldLoading = null;
  forgetSharedReads();
}

// The node being opened. A later choice of node takes its place; the same node
// is not opened twice at once, unless the first try has waited a while.
const REOPEN_AFTER_MS = 10_000;
let opening: { origin: string; since: number; done: Promise<void> } | null = null;

/**
 * Prepares the app's key for a node (made the first time, kept by the
 * browser). Call it before the sign-in click, so the click opens the node's
 * page at once: browsers allow a popup only right after a click.
 */
export async function openNode(node: string): Promise<void> {
  const origin = new URL(node).origin;
  if (opening ? opening.origin === origin && Date.now() - opening.since < REOPEN_AFTER_MS : app?.node === origin) {
    return opening?.done;
  }
  closeApp();
  const mine = { origin, since: Date.now(), done: Promise.resolve() };
  opening = mine;
  // One that opens after the limit is not used: its connection is closed.
  mine.done = withTimeLimit(IbcApp.open(origin, { name: APP_NAME }), NODE_ANSWERS_WITHIN_MS, (late) => late.ibc?.close())
    .then((opened) => {
      if (opening === mine) app = opened;
      else opened.ibc?.close();
    })
    .finally(() => {
      if (opening === mine) opening = null;
    });
  return mine.done;
}

/** The app for `node`, prepared. Throws when another node was chosen meanwhile. */
async function openedApp(node: string): Promise<IbcApp> {
  await openNode(node);
  if (app?.node !== new URL(node).origin) throw new Error('another node was chosen');
  return app;
}

/**
 * `trusting`, with a limit on its last step only: once the person has approved
 * on an app that acted for no one yet (`agent` is set then), the client asks the
 * node one more question. The time the person takes is theirs. When the limit
 * passes, this app is given up, so that the late answer never lands in the next try.
 */
async function connectedInTime<T>(a: IbcApp, trusting: Promise<T>): Promise<T> {
  if (a.agent) return trusting;
  let settled = false;
  const note = () => { settled = true; };
  trusting.then(note, note);
  let look: ReturnType<typeof setInterval> | undefined;
  const approved = new Promise<void>((resolve) => {
    look = setInterval(() => { if (a.agent) resolve(); }, 500);
  });
  try {
    await Promise.race([trusting, approved]);
  } finally {
    clearInterval(look);
  }
  try {
    return await withTimeLimit(trusting, NODE_ANSWERS_WITHIN_MS, () => a.ibc?.close());
  } catch (err) {
    if (!settled && app === a) closeApp();
    throw err;
  }
}

/**
 * From a click: the user signs in (or creates an identity) on their node, and
 * trusts the app with its contract sources, in one approval. Resolves with
 * their agent id. The user may leave sources out there: the app then asks
 * for each action on them.
 */
export async function signIn(node: string): Promise<string> {
  sessionTurn += 1;
  sessionAgent = null;
  let a = await openedApp(node);
  await approval(() => connectedInTime(a, a.trust(trustRequest(TRUSTED_SOURCES)))).catch((err) => {
    throw contractError(err);
  });
  const agent = a.agent;
  if (!agent) throw coded('Your node did not sign you in', 'signed-out');
  if (!sameAgent(a.ibc?.agent, agent)) {
    // This browser still acted for someone else (a session that was dropped, not
    // signed out), and the client keeps that connection: open one for this person.
    closeApp();
    a = await openedApp(node);
    if (!sameAgent(a.ibc?.agent, agent)) throw coded('Your node did not sign you in', 'signed-out');
  }
  sessionAgent = agent;
  markTrustCurrent(a);
  attachStream(a);
  return checksum(agent);
}

/** From a click: the user trusts the app with these sources too, in one approval on their node. */
export async function trustSources(sources: readonly ContractSource[]): Promise<void> {
  await askTrust(connected(), sources).catch((err) => {
    throw contractError(err);
  });
}

/** Restores a session without asking: true if this browser's app still acts for `agent` on `node`. */
export async function resume(node: string, agent: string): Promise<boolean> {
  sessionTurn += 1;
  const turn = sessionTurn;
  const a = await openedApp(node);
  if (turn !== sessionTurn || !sameAgent(a.agent, agent) || !sameAgent(a.ibc?.agent, agent)) return false;
  sessionAgent = agent;
  attachStream(a);
  return true;
}

/**
 * Ends this page's session, for one whose account could not be loaded: nothing
 * goes out for that person any more. The browser keeps the app's key and
 * agent, so a reload can resume.
 */
export function endSession(): void {
  sessionTurn += 1;
  sessionAgent = null;
  opening = null;
  closeApp();
}

/** The signed-in agent's id, or null. */
export function currentAgent(): string | null {
  const a = acting();
  return a ? checksum(a.ibc!.agent) : null;
}

/** Forgets the session in this browser: the app's key and the agent it acted for. */
export async function signOut(): Promise<void> {
  endSession();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('ibc-app');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

// ─── Contracts the user holds ───────────────────────────────────────────────

/**
 * The user's contracts on their node (as a partner or a guest). `orMake`: the name of the Solidity
 * contract the caller makes a new one of when the list has none. While the node lists one of those
 * without its id, "has none" is not known, and this throws as a node that did not answer: a second
 * profile or door is worse than trying again. Rows of other contracts stop nobody.
 */
export async function myContracts(refresh = false, orMake?: string): Promise<ContractSummary[]> {
  const { found, unfinished } = await holdings(refresh);
  if (orMake && unfinished.some((c) => (c.contract ? c.contract.split(':').pop() === orMake : !!c.name))) {
    throw coded('Your node is still creating this contract', 'unreachable');
  }
  return [...found.values()];
}

/**
 * How a slow list of contracts goes, for the loading screen: 'waiting' while nothing of it came yet,
 * 'arriving' while it comes slowly; 'none' before LIST_SLOW_AFTER_MS, and once it is in or failed.
 */
export type ListProgress = 'none' | 'waiting' | 'arriving';
let listProgress: ListProgress = 'none';
const listWatchers = new Set<(progress: ListProgress) => void>();

function setListProgress(progress: ListProgress): void {
  if (progress === listProgress) return;
  listProgress = progress;
  for (const fn of listWatchers) fn(progress);
}

/** Calls `fn` now and whenever the list's progress changes. Returns a function that stops it. */
export function onListProgress(fn: (progress: ListProgress) => void): () => void {
  listWatchers.add(fn);
  fn(listProgress);
  return () => {
    listWatchers.delete(fn);
  };
}

/**
 * The person's contracts, asked as `Ibc.contracts()` asks (the same signed query and address,
 * @ouripoupko/ibc 0.3.0 `request`), but read as the answer arrives. ibc-go has no lighter list:
 * every summary carries its contract's whole source, tens of KB or more each. So the limit counts
 * only silence, and an answer that started and then stopped says so ('slow-line'): the connection
 * on the person's side, not the node. Its own fetch, because the client's gives no word on the way
 * and cannot be stopped; nothing else in the app fetches this way.
 */
async function contractsAsTheyArrive(ibc: Ibc): Promise<ContractSummary[]> {
  let started = false;
  let slow = false;
  const slowTimer = setTimeout(() => {
    slow = true;
    setListProgress(started ? 'arriving' : 'waiting');
  }, LIST_SLOW_AFTER_MS);
  const stopped = () => coded(
    started ? 'The list of contracts stopped arriving: slow line, timed out' : 'The node did not answer: timed out',
    started ? 'slow-line' : 'unreachable',
  );
  try {
    return await withIdleLimit(async (heard, signal) => {
      const auth = await ibc.query('get_contracts');
      const res = await fetch(`${ibc.url}/ibc/app/${encodeURIComponent(ibc.agent)}?action=get_contracts&auth=${encodeURIComponent(JSON.stringify(auth))}`, { method: 'GET', signal });
      heard();
      const text = await textAsItArrives(res, () => {
        started = true;
        if (slow) setListProgress('arriving');
        heard();
      }).catch((err) => {
        // The connection broke in the middle of the answer.
        if (started && isUnreachable(err)) throw coded('The list of contracts stopped arriving: slow line', 'slow-line', err);
        throw err;
      });
      const reply = JSON.parse(text);
      if (reply && typeof reply === 'object' && !Array.isArray(reply) && 'message' in reply) throw new Error(String(reply.message));
      return reply as ContractSummary[];
    }, LIST_SILENT_WITHIN_MS, stopped);
  } finally {
    clearTimeout(slowTimer);
    setListProgress('none');
  }
}

/** How often, and how far apart, the list is asked for again while the node is still creating a contract in it. */
const UNFINISHED_LOOKS = 5;
const UNFINISHED_LOOK_MS = 400;
/** How long a list with a contract still unfinished after that is used, so that not every read waits for the looks. */
const UNFINISHED_KEPT_MS = 10_000;

/**
 * The node's list. While it creates a contract (a join, a deploy), the node can list it for a moment
 * without its id (ibc-go execution/queries.go `summarize`: only the fields written so far). Nothing can
 * be done with such a row, and code that reads its id throws, so the list is asked for again until
 * every row has one. The rows that stay without come apart, as `unfinished`.
 */
async function listed(): Promise<Holdings> {
  const a = connected();
  for (let look = 1; ; look++) {
    const all = await signedNow(contractsAsTheyArrive(a.ibc!));
    const hasId = (c: ContractSummary) => typeof c.id === 'string' && c.id !== '';
    const unfinished = all.filter((c) => !hasId(c));
    if (unfinished.length === 0 || look === UNFINISHED_LOOKS) {
      return { found: new Map(all.filter(hasId).map((c) => [c.id, c])), unfinished, at: Date.now() };
    }
    await new Promise((resolve) => setTimeout(resolve, UNFINISHED_LOOK_MS));
    stillActing(a);
  }
}

async function holdings(refresh = false): Promise<Holdings> {
  if (held && !refresh && (held.unfinished.length === 0 || Date.now() - held.at < UNFINISHED_KEPT_MS)) return held;
  if (!heldLoading) {
    // A list asked for before the session changed is not kept for the next one.
    const loading: Promise<Holdings> = listed()
      .then((list) => {
        if (heldLoading === loading) held = list;
        return list;
      })
      .finally(() => {
        if (heldLoading === loading) heldLoading = null;
      });
    heldLoading = loading;
  }
  return heldLoading;
}

async function holds(contract: string): Promise<boolean> {
  return (await holdings()).found.has(contract);
}

/**
 * Whether the user's node holds `contract` (as a partner or a guest), so that
 * its events reach this page. False when no one is signed in; throws when the
 * node cannot be asked. Never joins anything.
 */
export async function holdsContract(contract: string): Promise<boolean> {
  if (!acting()) return false;
  return holds(contract);
}

// ─── Calls ──────────────────────────────────────────────────────────────────

/** A read: of the user's own copy if they hold the contract, otherwise of `host`'s public copy. */
export async function read(
  contract: string,
  method: string,
  values: Record<string, unknown> = {},
  { at, host, unchangedBy, limitMs }: CallOptions & {
    host?: ContractHost;
    unchangedBy?: ReadonlySet<string>;
    /** How long the user's own node may take for its silent answer (READ_ANSWERS_WITHIN_MS if not set); the person's own time on its page is not counted. */
    limitMs?: number;
  } = {},
): Promise<unknown> {
  try {
    if (await holds(contract)) return await sharedOwnRead(contract, method, values, { at, limitMs }, unchangedBy);
    if (host) return await politePublicRead(host, contract, method, values, { at });
  } catch (err) {
    throw contractError(err);
  }
  throw coded('no such contract', 'not-found');
}

// Reads that need the node's page ask one after another. Once the person says
// no (closes the dialog or the window, or refuses), the reads already waiting
// fail with it, and later ones ask again only when a click started them:
// otherwise every read of a page would bring the dialog straight back.
let readRefusals = 0;
/** The refusals from before the person last trusted the app's sources: these no longer count. */
let refusalsForgiven = 0;
/** How often the person trusted the app's changed sources on this page. */
let trustRenewals = 0;
let readAsking: Promise<unknown> = Promise.resolve();

function askForRead<T>(pressed: boolean, refusalsBefore: number, ask: () => Promise<T>): Promise<T> {
  const mine = readAsking.then(async () => {
    if (readRefusals !== refusalsBefore || (readRefusals !== refusalsForgiven && !pressed)) {
      throw coded('the approval window was closed', 'dismissed');
    }
    try {
      return await ask();
    } catch (err) {
      readRefusals += 1;
      throw err;
    }
  });
  readAsking = mine.catch(() => undefined);
  return mine;
}

type OwnReadOptions = CallOptions & { limitMs?: number };

/** A read of the user's copy: silent if they allowed it, otherwise approved on their node's page. */
async function ownRead(contract: string, method: string, values: Record<string, unknown>, { at, limitMs = READ_ANSWERS_WITHIN_MS }: OwnReadOptions): Promise<unknown> {
  const a = connected();
  const silently = () => withTimeLimit(signedNow(a.ibc!.read(contract, method, values, { at })), limitMs);
  const pressed = clickTask;
  const refusals = readRefusals;
  const renewals = trustRenewals;
  try {
    return await silently();
  } catch (err) {
    if (!needsApproval(err)) throw err;
  }
  const renewed = await askForRead(pressed, refusals, async () => {
    if (trustRenewals !== renewals) return true; // for the read before this one
    const due = !!renewing || trustRenewalDue(a);
    const trusted = await renewTrust(a);
    if (due && !trusted) throw coded('the approval window was closed', 'dismissed');
    return trusted;
  });
  if (renewed) {
    stillActing(a);
    try {
      return await silently();
    } catch (err) {
      if (!needsApproval(err)) throw err;
    }
  }
  const { value } = await askForRead(pressed, refusals, () => askNode(a, { type: 'read', contract, method, values, ...(at ? { at } : {}) }));
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 && 'error' in value) {
    throw new Error(String(value.error));
  }
  return value;
}

// A node limits public reads per client (a burst of 20, then 10 a second).
// Pages read the same things from several components at once, so identical
// public reads within a moment share one request; and every public read
// waits its turn at the node's gate (readGate.ts), which also holds them all
// back together when the node refuses one.
const PUBLIC_READ_SHARE_MS = 2000;
const recentPublicReads = new Map<string, { at: number; writes: number; value: Promise<unknown> }>();
const gated = readGates();

// Reads of the user's own copy are shared the same way: after a write, every
// screen that shows a part of the contract reads again at the same moment,
// and several of them ask the same thing. An answer is shared only while no
// write to the contract has been seen since it was asked (writesSeen), so a
// read that follows a write is never given an older answer.
//
// A caller that knows which writes cannot change a read (`unchangedBy`, the
// selectors of their functions: an issue's parts, contracts/issueWrites.ts)
// keeps its answer through those writes, for up to 5 minutes: only an answer
// asked while the stream was open, and only while it stayed open since (no
// state change, no catch-up: `streamBreaks`). A stream that is closed for good
// (refused, or waiting for a passkey) tells nothing, so nothing is kept then.
// Even the 2-second share ends at a break. Who asks, and what they did, makes
// no difference to what is shared: only the writes seen and the stream do.
const OWN_READ_SHARE_MS = 2000;
const UNCHANGED_KEEP_MS = 5 * 60_000;
interface SharedRead {
  at: number;
  writes: number;
  breaks: number;
  /** Asked while the stream was open: may be kept beyond the 2-second share. */
  keepable: boolean;
  value: Promise<unknown>;
}
const recentOwnReads = new Map<string, SharedRead>();

function sharedOwnRead(
  contract: string,
  method: string,
  values: Record<string, unknown>,
  { at, limitMs }: OwnReadOptions,
  unchangedBy?: ReadonlySet<string>,
): Promise<unknown> {
  if (unsettled(contract)) return ownRead(contract, method, values, { at, limitMs });
  const key = JSON.stringify([contract, at ?? '', method, values]);
  const recent = recentOwnReads.get(key);
  const writes = writesThatMatter(contract, unchangedBy);
  const now = Date.now();
  if (recent && recent.writes === writes && recent.breaks === streamBreaks && (
    now - recent.at < OWN_READ_SHARE_MS ||
    (!!unchangedBy && recent.keepable && streamStatus === 'open' && now - recent.at < UNCHANGED_KEEP_MS)
  )) return recent.value;
  if (recentOwnReads.size > 500) {
    for (const [k, r] of recentOwnReads) if (now - r.at >= UNCHANGED_KEEP_MS) recentOwnReads.delete(k);
  }
  const value = ownRead(contract, method, values, { at, limitMs });
  recentOwnReads.set(key, { at: now, writes, breaks: streamBreaks, keepable: streamStatus === 'open', value });
  value.catch(() => {
    if (recentOwnReads.get(key)?.value === value) recentOwnReads.delete(key);
  });
  return value;
}

/** Forgets shared answers: all of them (another session), or the public ones of `contract`. */
function forgetSharedReads(contract?: string): void {
  for (const shared of contract ? [recentPublicReads] : [recentPublicReads, recentOwnReads]) {
    if (!contract) shared.clear();
    else for (const key of shared.keys()) if (key.includes(`"${contract}"`)) shared.delete(key);
  }
}

// A write of the user's own answered by their node's page (not silently) may
// be told on the stream a moment after: until its event is counted, reads of
// that contract share nothing (at most 10 s, or until the stream changes).
// Once it is counted, the page reads as every other page does after a write.
const SETTLE_MS = 10_000;
const unsettledWrites = new Map<string, { writes: number; breaks: number; until: number }>();

function unsettled(contract: string): boolean {
  const mark = unsettledWrites.get(contract);
  if (!mark) return false;
  if (writesSeen(contract) === mark.writes && streamBreaks === mark.breaks && Date.now() < mark.until) return true;
  unsettledWrites.delete(contract);
  return false;
}

function politePublicRead(
  host: ContractHost,
  contract: string,
  method: string,
  values: Record<string, unknown>,
  { at }: CallOptions,
): Promise<unknown> {
  const key = JSON.stringify([host.server, host.agent, contract, at ?? '', method, values]);
  const recent = recentPublicReads.get(key);
  const writes = writesSeen(contract);
  if (recent && recent.writes === writes && Date.now() - recent.at < PUBLIC_READ_SHARE_MS) return recent.value;
  const value = gated(host.server, () => Ibc.publicRead(host.server, host.agent, contract, method, values, { at }));
  recentPublicReads.set(key, { at: Date.now(), writes, value });
  value.catch(() => recentPublicReads.delete(key));
  return value;
}

/** A public read of `host`'s copy: no signature, no session needed. */
export async function publicRead(
  host: ContractHost,
  contract: string,
  method: string,
  values: Record<string, unknown> = {},
  { at }: CallOptions = {},
): Promise<unknown> {
  try {
    return await politePublicRead(host, contract, method, values, { at });
  } catch (err) {
    throw contractError(err);
  }
}

// ─── Sending ────────────────────────────────────────────────────────────────
//
// The client sends once the event stream is open, however long that takes, and
// hears the outcome on it. So a request first waits a little for the stream,
// and is given up unsent when that is too long; once sent, no answer means that
// nobody knows whether it went through. It is never sent again by itself.

/** How long a request waits for the stream before it is given up, unsent. */
const SEND_WAIT_MS = 15_000;
/** How long a sent request waits for its outcome: longer than the client's own minute, which starts once the node took it. */
const ANSWER_WAIT_MS = 150_000;

/** `work`, or `late()` as its failure after `ms`. */
async function within<T>(work: Promise<T>, ms: number, late: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(late()), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Waits for the event stream, before anything is sent. */
async function streamOpen(a: IbcApp): Promise<void> {
  stillActing(a);
  if (a.streamStatus === 'open') return;
  await within(a.ibc!.connect(), SEND_WAIT_MS, () => coded('The node could not be reached in time; nothing was sent', 'unreachable'));
  stillActing(a);
}

/** The outcome of a request that was sent. An answer that never came gets a code of its own: it may have gone through. */
async function answered<T>(sent: Promise<T>): Promise<T> {
  const lost = (cause?: unknown) => coded('no answer from the node', 'no-answer', cause);
  try {
    return await within(signedNow(sent), ANSWER_WAIT_MS, lost);
  } catch (err) {
    // The connection broke, the answer was not the node's, or its event never came.
    if (err instanceof TypeError || err instanceof SyntaxError || /^no result for request/.test(err instanceof Error ? err.message : '')) throw lost(err);
    throw err;
  }
}

/**
 * A transaction, signed silently by the user's node if they allowed it, or
 * approved on their node's page. Resolves with the function's result. When
 * the user doesn't hold the contract yet, `guest` joins it first.
 */
export async function write(
  contract: string,
  method: string,
  values: Record<string, unknown> = {},
  { at, guest, purpose, ask = false, quiet = false, timeLeft }: CallOptions & {
    guest?: { host: ContractHost } & ContractSource;
    purpose?: ApprovalPurpose;
    /** The node is known to ask about this function: open its page at once, inside the click that called this. */
    ask?: boolean;
    /** Never open the node's page: throw instead, for a write with no click behind it. */
    quiet?: boolean;
    /** The ms left in which this may be sent (approvalDeadline.ts). */
    timeLeft?: () => number;
  } = {},
): Promise<unknown> {
  const a = connected();
  if (guest && !(await holds(contract))) await join(contract, guest.host, guest, { guest: true, quiet });
  checkTimeLeft(timeLeft);
  // A silent write resolves once its event came, so it is counted (writesSeen);
  // after the node's page, it may come later (see unsettled).
  const before = writesSeen(contract);
  let counted = false;
  const silently = async () => {
    await streamOpen(a);
    return answered(a.ibc!.writeSilently(contract, method, values, { at }));
  };
  writeStarted(); // until it ends, a new version of the site does not reload the page by itself (appUpdate.ts)
  try {
    if (!ask) {
      try {
        const reply = await silently();
        counted = true;
        return reply;
      } catch (err) {
        if (!needsApproval(err)) throw err;
        if (quiet) throw new Error('The call needs the user', { cause: err });
      }
      if (await renewTrust(a, method)) {
        try {
          const reply = await silently();
          counted = true;
          return reply;
        } catch (err) {
          if (!needsApproval(err)) throw err;
        }
      }
    }
    const { reply, error } = await askNode(a, { type: 'call', contract, method, values, ...(at ? { at } : {}) }, purpose, timeLeft);
    if (typeof error === 'string' && error) throw new Error(error);
    return reply;
  } catch (err) {
    throw contractError(err);
  } finally {
    writeEnded();
    forgetSharedReads(contract);
    if (!counted && writesSeen(contract) === before) {
      unsettledWrites.set(contract, { writes: before, breaks: streamBreaks, until: Date.now() + SETTLE_MS });
    }
  }
}

/**
 * Deploys a contract from its source; the user's node compiles it. Silent if
 * the user trusts the app with the source, otherwise approved on their node's
 * page. `isPublic` makes the user's copy readable by anyone. Resolves with the
 * new contract's id once it is live.
 */
export async function deploy({
  source,
  contractName,
  name,
  args,
  isPublic = false,
  exclude,
  quiet = false,
}: ContractSource & { name: string; args: Record<string, unknown>; quiet?: boolean }): Promise<string> {
  writeStarted();
  try {
    const a = connected();
    const request = { source, contract: contractName, name, constructor: args };
    const silently = async () => {
      await streamOpen(a);
      return answered(a.ibc!.deploySilently({ ...request, ...(isPublic ? { public: true } : {}) }));
    };
    try {
      return await silently();
    } catch (err) {
      if (!needsApproval(err)) throw err;
      // `quiet`: never open the node's page, for a deploy with no click behind it.
      if (quiet) throw new Error('The deploy needs the user', { cause: err });
    }
    if (await renewTrust(a)) {
      try {
        return await silently();
      } catch (err) {
        if (!needsApproval(err)) throw err;
      }
    }
    const { contract } = await askNode(a, { type: 'deploy', ...request, public: isPublic, ...(exclude ? { exclude } : {}) });
    if (!contract) throw coded('Your node did not deploy the contract', 'refused');
    return contract;
  } catch (err) {
    throw contractError(err);
  } finally {
    writeEnded();
    held = null;
  }
}

/** Sends a join, silently or approved on the node's page. Resolves with its id; null if the user holds the contract. */
async function sendJoin(
  a: IbcApp,
  contract: string,
  host: ContractHost,
  { source, contractName, exclude }: ContractSource,
  guest: boolean,
  quiet = false,
): Promise<string | null> {
  const silently = async () => {
    await streamOpen(a);
    // A node that takes the request and says nothing. A second join does no harm, so this is no "we do not know".
    return within(
      signedNow(a.ibc!.joinSilently(contract, host.server, host.agent, { sourceHash: sourceHashOf(source), guest })),
      quiet ? QUIET_JOIN_WAIT_MS : JOIN_WAIT_MS,
      () => coded('The join did not complete in time', 'unreachable'),
    );
  };
  try {
    return await silently();
  } catch (err) {
    if (!needsApproval(err)) throw contractError(err);
    if (quiet) throw new Error('The join needs the user', { cause: err });
  }
  try {
    if (await renewTrust(a)) return await silently();
  } catch (err) {
    if (!needsApproval(err)) throw contractError(err);
  }
  const { request } = await askNode(a, {
    type: 'join', contract, source, contractName, memberNode: host.server, memberAgent: host.agent, guest,
    ...(exclude ? { exclude } : {}),
  }).catch((err) => {
    throw contractError(err);
  });
  if (!request) throw coded('Your node did not send the join', 'refused');
  return request;
}

const JOIN_LOOK_MS = 2500;
const LATE_LOOK_MS = 10_000;
// A join nobody clicked for holds up the reads behind it, so it gives up sooner.
const QUIET_JOIN_WAIT_MS = 20_000;
const JOIN_WAIT_MS = 120_000;

/**
 * Joins a contract through a member's node, as a partner or as a guest:
 * silently if the user trusts the app with its source (the members refuse
 * the join if the contract is of another source), otherwise approved on their
 * node's page. Resolves once the user's node holds it.
 */
export async function join(
  contract: string,
  host: ContractHost,
  { source, contractName, exclude }: ContractSource,
  { guest = false, quiet = false }: { guest?: boolean; quiet?: boolean } = {},
): Promise<void> {
  const a = connected();
  const outcomes = new Map<string, IbcEvent>();
  let waiting: { id: string; resolve: (event: IbcEvent) => void } | null = null;
  // A partner's join whose event was lost: the node lists a contract it runs for
  // the user as a partner only once it holds the members' checked history.
  const lateLook = async (): Promise<null> => {
    const late = () => coded('The join did not complete in time', 'unreachable');
    const list = await within(a.ibc!.contracts(), LATE_LOOK_MS, late).catch(() => []);
    if (!guest && list.some((c) => c.id === contract && c.role === 'partner' && c.evm_address)) return null;
    throw late();
  };
  const off = a.onEvent((event) => {
    if (event.action !== 'join_contract') return;
    if (waiting && event.request === waiting.id) waiting.resolve(event);
    else outcomes.set(event.request, event);
  });
  writeStarted();
  try {
    const id = await sendJoin(a, contract, host, { source, contractName, exclude }, guest, quiet);
    if (id === null) return; // the user's node holds it already
    const outcome = outcomes.get(id) ?? (await new Promise<IbcEvent | null>((resolve, reject) => {
      const done = (event: IbcEvent | null) => { clearTimeout(timer); clearInterval(looking); resolve(event); };
      const timer = setTimeout(() => { clearInterval(looking); void lateLook().then(done, reject); }, quiet ? QUIET_JOIN_WAIT_MS : JOIN_WAIT_MS);
      // The outcome's event can be missed: a page that reloads while its
      // node is joining asks again, and the answer then names the first
      // request. A guest holds the contract only once the host let them in,
      // so the node's own list settles it.
      const looking = setInterval(() => {
        if (!guest) return;
        void a.ibc!.contracts().then((list) => { if (list.some((c) => c.id === contract)) done(null); }, () => {});
      }, JOIN_LOOK_MS);
      waiting = { id, resolve: done };
    }));
    if (outcome && outcome.reply !== true) throw coded(outcome.reason || 'The join was refused', 'refused');
  } finally {
    writeEnded();
    off();
    held = null;
  }
}

const LEAVE_LOOK_MS = 700;

/**
 * Leaves a contract: silently if the user trusts the app with its source,
 * otherwise approved on their node's page (never with `quiet`, which throws).
 * A guest leaves before joining as a partner. The node does not tell an app
 * the outcome of leaving a contract it was a guest of (ibc-go 0.2.0: the
 * contract is gone from its list by then), so that list settles it.
 */
export async function leave(contract: string, { quiet = false }: { quiet?: boolean } = {}): Promise<void> {
  const a = connected();
  writeStarted();
  try {
    let looking: ReturnType<typeof setInterval> | undefined;
    try {
      await streamOpen(a);
      const gone = new Promise<void>((resolve) => {
        looking = setInterval(() => {
          void a.ibc!.contracts().then((list) => { if (!list.some((c) => c.id === contract)) resolve(); }, () => {});
        }, LEAVE_LOOK_MS);
      });
      const told = a.ibc!.leaveSilently(contract);
      told.catch(() => undefined); // answered by the list first: its own wait then ends unheard
      await answered(Promise.race([told, gone]));
      return;
    } catch (err) {
      if (!needsApproval(err)) throw err;
      if (quiet) throw new Error('Leaving needs the user', { cause: err });
    } finally {
      clearInterval(looking);
    }
    await askNode(a, { type: 'leave', contract });
  } catch (err) {
    throw contractError(err);
  } finally {
    writeEnded();
    held = null;
  }
}

/**
 * Whether the user holds a contract, joining it as a guest first if their
 * node does that without asking them (they trust the app with its source).
 * Never opens the node's page: for reads that need a signature and happen
 * with no click behind them.
 */
export async function holdsOrJoinsQuietly(contract: string, host: ContractHost, source: ContractSource): Promise<boolean> {
  // A node that cannot be asked what it holds is an error, not a "no".
  if (await holds(contract)) return true;
  try {
    await join(contract, host, source, { guest: true, quiet: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Stops the user's copy of a contract from answering unsigned reads, if their
 * node does that without asking them. Never opens the node's page.
 */
export async function closeToVisitorsQuietly(contract: string): Promise<boolean> {
  try {
    return (await withTimeLimit(connected().ibc!.setPublicSilently(contract, false), NODE_ANSWERS_WITHIN_MS)) === false;
  } catch {
    return false;
  }
}

// ─── Events ─────────────────────────────────────────────────────────────────

/** Every event of the contracts the user holds. Returns a function that stops listening. */
export function onEvent(listener: (event: IbcEvent) => void): () => void {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}

/**
 * The state of the event stream (see StreamStatus): told at once, then on
 * each change. `closed` while no one is signed in. Events sent while it was
 * not open are lost, so a page reads again once it is `open` after
 * `reconnecting`. Returns a function that stops listening.
 */
export function onStreamStatus(listener: (status: StreamStatus) => void): () => void {
  statusListeners.add(listener);
  listener(streamStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

/**
 * Opens the event stream again, from a click ("Turn them back on"): the
 * client stops reconnecting when reopening needs the user's passkey, which
 * only a click may ask for. Call it straight from the click handler.
 * Resolves once the stream is open; rejects when nobody is signed in or the
 * node refuses it. Its state is told through onStreamStatus.
 */
export function reconnectStream(): Promise<void> {
  const a = acting();
  if (!a) return Promise.reject(coded('Not signed in to a node', 'signed-out'));
  watchStreamStatus(a);
  // Given up, the client goes on trying by itself; the person is told and can press again.
  return within(a.ibc!.connect(), SEND_WAIT_MS, () => coded('The event stream did not open in time', 'unreachable')).catch((err: unknown) => {
    throw contractError(err);
  });
}

export type { IbcEvent, StreamStatus };
