// What the issue page and its box show of an issue, kept fresh (PLAN.md 5.1,
// W0-4): its words, stage, roles, problem tally and properties.
//
// One snapshot per issue, shared by every screen that asks: the page and its
// box hold the same "shown" stage, so "Show {stage}" in one is seen in both.
// - Read through the issue's old method names (get_details, get_stage,
//   get_tally, get_properties), so the demo layer answers too; on a real issue
//   the adapter makes them one `get_overview` read. Roles come from the shared
//   read in useIssueMovers.ts; each read here reads them along (on a real
//   issue the same `get_overview` call) and hands them there, so a co-author
//   added by someone else shows on the issue's events and catch-ups.
// - A spinner only on the first load: later reads keep what is shown, a failed
//   one keeps the last good value and says when that was (`checkedAt`); a
//   stage that cannot be read never replaces a known one.
// - An issue page reads once when it opens, however fresh the copy its card held:
//   that copy can be an hour old. What the page has not shown yet is not held
//   back: it opens at the newest step, with no "moved" notice.
// - Read again on the issue's events (300 ms after a burst), when events may
//   have been lost (the stream reopens, the tab returns after 30 s, `online`),
//   and, for the issue page on screen whose reader's node holds nothing (so no
//   events reach it), every 60 s while the page is visible. That re-read also
//   calls the issue's other catch-up subscribers (useContractSync `catchUp`),
//   never a secret ballot's read. It stops once the reader's node holds the
//   issue. Nothing here joins anything.
// - A new stage shows in `liveStage` at once; `shownStage` stays until the
//   person calls `show()` (the box's "Show {stage}").
// - After the page's own move, `settle(stage)` waits for the read the move's
//   own event brings (every page reads on it): the mover's page reads once per
//   move, not once more after its write. Only if no read brought the new stage
//   within 3 s does it read itself.
// - `propertiesKnown`: the properties were read at least once. A first read
//   whose properties failed is still 'ready' (the words and the stage are
//   there), but its empty properties say nothing about a vote plan.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { contractRead } from '../services/api';
import type { IMethod } from '../services/interfaces';
import { isDemoDataMode } from '../services/dataMode';
import { resolveInitiativeStageContract } from '../services/contracts/initiative';
import { holdsContract, onStreamStatus, type StreamStatus } from '../services/ibc';
import { POLL_MS, openingReadIn } from '../services/liveSync';
import { refireContract, watchContract } from '../components/collaboration/flows/shared/useContractSync';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { getInitiativeRoles } from '../services/initiativeRoles';
import { takeIssueRoles, useIssueMoverDetail } from './useIssueMovers';
import type { IssueDetails, IssueSnapshot, Step } from '../types/pathway';
import { closeIsDue, closeWait } from '../services/pathway/closeWatch';
import { stageAndClose } from '../services/issueReads';
import { countDueBy, resultDueAt, resultIsOut, shownStage } from '../services/pathway/plan';
import { onVoteClock, voteNow } from '../services/pathway/voteClock';
import { setInitiativeStage } from '../store/slices/communitiesSlice';

/** The snapshot, plus a read on demand ("Try again", "Check again", after your own write in demo). */
export interface LiveIssueSnapshot extends IssueSnapshot {
  /** Reads the issue again now; resolves once that read is applied. */
  refresh(): Promise<void>;
  /**
   * After this page moved the issue to `stage`: resolves once the snapshot has
   * read it there. The read is the one the move's own event brings; a read is
   * made here only if none came within a few seconds (demo pages, which have
   * no events, read at once). Resolves after that read whatever it found.
   */
  settle(stage: Step): Promise<void>;
}

export interface IssueSnapshotOptions {
  /**
   * This is the issue page on screen: re-read every 60 s while the page is
   * visible if the reader's node does not hold the issue. One issue page at a
   * time (the last to ask). Cards and lists leave it off.
   */
  page?: boolean;
}

const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
const stepOf = (value: unknown): Step | null =>
  typeof value === 'string' && (STEPS as readonly string[]).includes(value) ? (value as Step) : null;

// A screen that remounts within this long (a route inside the page, a
// development double mount) keeps the snapshot and what it shows.
const KEEP_MS = 2000;
// After the page's own move: how long its event has to bring the new stage before the page reads itself.
const SETTLE_FALLBACK_MS = 3000;
// A new step read within this long of a page opening shows at once; later, the person may be
// reading or writing already, and it waits for "Show {stage}" as any other.
const OPENING_MS = 2000;

type Values = Pick<
  IssueSnapshot,
  'loadState' | 'liveStage' | 'shownStage' | 'details' | 'tally' | 'properties' | 'propertiesKnown' | 'checkedAt' | 'stageChange'
>;
type View = Values & Pick<LiveIssueSnapshot, 'show' | 'refresh' | 'settle'>;

const FIRST: Values = {
  loadState: 'loading',
  // Placeholders until loadState is 'ready': nothing should be read from them before.
  liveStage: 'problem',
  shownStage: 'problem',
  details: null,
  tally: null,
  properties: {},
  propertiesKnown: false,
  checkedAt: null,
  stageChange: null,
};

const NOTHING: View = { ...FIRST, show: () => {}, refresh: () => Promise.resolve(), settle: () => Promise.resolve() };

interface Where {
  key: string;
  issueId: string;
  serverUrl: string;
  publicKey: string;
  demo: boolean;
}

interface Entry extends Where {
  values: Values;
  view: View;
  listeners: Set<() => void>;
  screens: number;
  pages: number;
  stageKnown: boolean;
  /** When every part was last read (or the first load, if never all). */
  goodAt: number | null;
  reading: Promise<void> | null;
  queued: Promise<void> | null;
  /** The reader's node holds the issue: its events arrive, no re-read every 60 s. */
  held: boolean;
  stopWatch: (() => void) | null;
  dropTimer: ReturnType<typeof setTimeout> | null;
  /** When the last read started. */
  readAt: number;
  /** An issue page opened on this at this time, and its opening read has not been applied yet. */
  openedAt: number | null;
  openTimer: ReturnType<typeof setTimeout> | null;
  /** When the last issue page on this went away: one back within KEEP_MS has not opened again. */
  leftAt: number | null;
  /** Asked after each applied read: settle()'s waits. */
  settling: Set<() => void>;
}

const entries = new Map<string, Entry>();
/** Lists of issues on screen (home, Issues): their cards' snapshots catch up too, and turn to a new step at once. */
let lists = 0;
// The clock was put right after a read: whether a vote is over is asked again.
onVoteClock(() => {
  for (const entry of entries.values()) void read(entry);
});

function set(entry: Entry, next: Partial<Values>): void {
  entry.values = { ...entry.values, ...next };
  entry.view = { ...entry.values, show: entry.view.show, refresh: entry.view.refresh, settle: entry.view.settle };
  for (const listener of [...entry.listeners]) listener();
  for (const check of [...entry.settling]) check();
}

/** Resolves once the snapshot reads the issue at `stage`: on the move's own event, or by a read of its own after a few seconds. */
function settle(entry: Entry, stage: Step): Promise<void> {
  // Demo issues send no events: read now, as before.
  if (entry.demo) return read(entry);
  const there = () => entry.stageKnown && entry.values.loadState === 'ready' && entry.values.liveStage === stage;
  if (there()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      entry.settling.delete(check);
      resolve();
    };
    const check = () => {
      if (there()) done();
    };
    entry.settling.add(check);
    // No event brought it (the stream was down, or is slow): one read of its own.
    const timer = setTimeout(() => {
      entry.settling.delete(check);
      void read(entry).finally(done);
    }, SETTLE_FALLBACK_MS);
  });
}

function entryFor(where: Where): Entry {
  const found = entries.get(where.key);
  if (found) {
    if (found.dropTimer) clearTimeout(found.dropTimer);
    found.dropTimer = null;
    return found;
  }
  const entry: Entry = {
    ...where,
    values: FIRST,
    view: NOTHING,
    listeners: new Set(),
    screens: 0,
    pages: 0,
    stageKnown: false,
    goodAt: null,
    reading: null,
    queued: null,
    held: false,
    stopWatch: null,
    dropTimer: null,
    readAt: 0,
    openedAt: null,
    openTimer: null,
    leftAt: null,
    settling: new Set(),
  };
  entry.view = {
    ...FIRST,
    show: () => {
      const v = entry.values;
      if (v.shownStage !== v.liveStage || v.stageChange) set(entry, { shownStage: v.liveStage, stageChange: null });
    },
    refresh: () => read(entry),
    settle: (stage) => settle(entry, stage),
  };
  entries.set(where.key, entry);
  // The issue's own events, and the catch-ups while an issue page shows it (this is not a
  // secret ballot's read), or a list that asks for it (useSnapshotsInList). A feed card does not catch up on its own.
  entry.stopWatch = watchContract(entry.issueId, () => void read(entry), { catchUp: () => entry.pages > 0 || lists > 0 });
  void read(entry);
  return entry;
}

function letGo(entry: Entry): void {
  if (entry.screens > 0 || entry.pages > 0 || entry.dropTimer) return;
  entry.dropTimer = setTimeout(() => {
    entry.dropTimer = null;
    if (entry.screens > 0 || entry.pages > 0) return;
    entry.stopWatch?.();
    entry.stopWatch = null;
    if (entry.openTimer) clearTimeout(entry.openTimer);
    entry.openTimer = null;
    entries.delete(entry.key);
  }, KEEP_MS);
}

/** One read at a time per issue; asks made during one share a single read after it. */
function read(entry: Entry): Promise<void> {
  if (entry.queued) return entry.queued;
  if (entry.reading) {
    entry.queued = entry.reading.then(() => {
      entry.queued = null;
      return read(entry);
    });
    return entry.queued;
  }
  entry.reading = readOnce(entry).finally(() => {
    entry.reading = null;
  });
  return entry.reading;
}

function asked(entry: Entry, contractId: string, name: string): Promise<unknown> {
  return contractRead({
    serverUrl: entry.serverUrl,
    publicKey: entry.publicKey,
    contractId,
    method: { name, values: {} } as IMethod,
  });
}

/** The problem's tally: on the issue itself, or (demo issues) on its problem-vote part; null when it has none. */
async function readTally(entry: Entry): Promise<{ up: number; down: number } | null> {
  let contractId = entry.issueId;
  if (entry.demo) {
    const part = await resolveInitiativeStageContract(entry.serverUrl, entry.publicKey, entry.issueId, 'problemVoteContractId');
    if (!part) return null;
    contractId = part.contractId;
  }
  const t = (await asked(entry, contractId, 'get_tally')) as { up?: unknown; down?: unknown } | null;
  if (!t || typeof t !== 'object') return null;
  const up = Number(t.up);
  const down = Number(t.down);
  if (!Number.isFinite(up) || !Number.isFinite(down)) throw new Error('The tally could not be read');
  return { up, down };
}

/** The issue's words, whichever layer answered: a real issue's title is `description`, its text `explanation`. */
function detailsOf(raw: unknown, demo: boolean): IssueDetails | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const text = (v: unknown): string => (typeof v === 'string' ? v : '');
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const created = Number(d.createdAt);
  return {
    title: text(demo ? d.title : d.description),
    text: text(demo ? d.description : d.explanation),
    sources: list(demo ? d.evidence : d.links).map((url) => ({ url })),
    countries: list(d.countries),
    author: text(d.author),
    createdAt: Number.isFinite(created) && created > 0 ? new Date(created).toISOString() : null,
  };
}

function propertiesOf(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value !== null && value !== undefined) out[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  return out;
}

async function readOnce(entry: Entry): Promise<void> {
  // A read for a page of the other layer (a demo page left for a real one)
  // would ask the wrong layer for an id it does not know.
  if (isDemoDataMode() !== entry.demo) return;
  if (entry.values.loadState === 'error') set(entry, { loadState: 'loading' });

  const startedAt = Date.now();
  entry.readAt = startedAt;
  const [detailsRead, stageRead, tallyRead, propertiesRead, rolesRead] = await Promise.allSettled([
    asked(entry, entry.issueId, 'get_details'),
    asked(entry, entry.issueId, 'get_stage'),
    readTally(entry),
    asked(entry, entry.issueId, 'get_properties'),
    // Read in the same moment as the others: on a real issue the adapter answers it from the same view.
    getInitiativeRoles(entry.serverUrl, entry.publicKey, entry.issueId),
  ]);
  if (rolesRead.status === 'fulfilled') takeIssueRoles(entry, rolesRead.value, startedAt);
  const details = detailsRead.status === 'fulfilled' ? detailsOf(detailsRead.value, entry.demo) : null;
  const properties = propertiesRead.status === 'fulfilled' ? propertiesOf(propertiesRead.value) : null;
  const known = properties ?? (entry.values.propertiesKnown ? entry.values.properties : null);
  // The layer answers with the Result once a kept closing time has passed; this keeps to it whatever
  // layer answered, so a page that showed the Result never goes back to the Vote.
  const read = stageRead.status === 'fulfilled' ? stepOf(stageRead.value) : null;
  const stage = read === 'vote' && known ? stepOf(shownStage(read, known)) : read;
  const tallyOk = tallyRead.status === 'fulfilled';
  const allRead = !!details && !!stage && !!properties && tallyOk;

  const was = entry.values;
  const now = Date.now();
  const next: Partial<Values> = {};
  // The page has only just opened: nobody has read the old step on it yet.
  const opening = entry.openedAt !== null && now - entry.openedAt < OPENING_MS;
  if (entry.openedAt !== null && (!opening || startedAt >= entry.openedAt)) entry.openedAt = null;
  if (details) next.details = details;
  if (properties) {
    next.properties = properties;
    next.propertiesKnown = true;
  }
  if (tallyOk) next.tally = tallyRead.value;
  if (stage) {
    if (!entry.stageKnown || was.loadState !== 'ready') {
      // Nothing shown yet: show what was read.
      next.liveStage = stage;
      next.shownStage = stage;
      next.stageChange = null;
    } else if (stage !== was.liveStage) {
      next.liveStage = stage;
      // Shown at once on a page that has only just opened, and in a list, which has no "Show {stage}" to press.
      const atOnce = opening || (lists > 0 && entry.pages === 0);
      if (atOnce) next.shownStage = stage;
      next.stageChange = atOnce || stage === was.shownStage ? null : { from: was.shownStage, to: stage, at: new Date(now).toISOString() };
      // A vote that closed at its kept time: nobody moved it, and nothing a reader was doing can still be
      // sent, so the page turns to the Result at once rather than hold the ballot with a notice. The box
      // says it through the page's status region (NowNextBox).
      if (was.liveStage === 'vote' && was.shownStage === 'vote' && stage === 'mandate' && known && resultIsOut(known, 'vote')) {
        next.shownStage = stage;
        next.stageChange = null;
      }
      // Back from the Result: the ledger never goes back, so the vote was not over after all (this device's
      // clock was put right, or a later closing time arrived late). The Vote shows again at once.
      if (was.shownStage === 'mandate' && stage === 'vote') {
        next.shownStage = stage;
        next.stageChange = null;
      }
    }
    entry.stageKnown = true;
  }
  const ready = entry.stageKnown && (next.details ?? was.details) !== null;
  next.loadState = ready ? 'ready' : 'error';
  if (ready && (allRead || entry.goodAt === null)) entry.goodAt = now;
  next.checkedAt = allRead || !ready ? null : new Date(entry.goodAt ?? now).toISOString();
  set(entry, next);
}

// ─── The issue page's re-read every 60 s ────────────────────────────────────

/** Issue pages that asked, the last one on top: only it re-reads. */
const pages: Entry[] = [];
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let pollFor: Entry | null = null;

/** Keeps one 60 s timer for the issue page on top; a screen that remounts on the same page does not restart it. */
function schedulePoll(): void {
  const entry = pages[pages.length - 1] ?? null;
  const wanted = entry && !entry.demo && !entry.held ? entry : null;
  if (wanted === pollFor && (pollTimer !== null || wanted === null)) return;
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  pollFor = wanted;
  if (wanted) pollTimer = setTimeout(() => void pollTick(wanted), POLL_MS);
}

async function pollTick(entry: Entry): Promise<void> {
  pollTimer = null;
  pollFor = null;
  if (pages[pages.length - 1] !== entry) return;
  const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  if (visible && isDemoDataMode() === entry.demo) {
    // Once the reader's node holds the issue (their first act joins it as a
    // guest), its events reach the page and the re-reads stop.
    entry.held = await holdsContract(entry.issueId).catch(() => false);
    if (pages[pages.length - 1] !== entry) return;
    if (entry.held) return;
    // The snapshot's own watcher, and every catch-up subscriber of the issue.
    refireContract(entry.issueId);
  }
  schedulePoll();
}

/** An issue page opens on a snapshot, its own or one a card has held: read once, and show the newest step known. */
function openPage(entry: Entry): void {
  const now = Date.now();
  // Another page shows it, or this one only mounted again: it keeps what it shows.
  if (entry.pages > 0 || (entry.leftAt !== null && now - entry.leftAt < KEEP_MS)) return;
  entry.openedAt = now;
  if (entry.stageKnown) entry.view.show();
  const wait = openingReadIn(entry.readAt, now);
  if (wait === null || entry.openTimer) return;
  entry.openTimer = setTimeout(() => {
    entry.openTimer = null;
    if (entry.pages > 0) void read(entry);
  }, wait);
}

function claimPage(where: Where): () => void {
  const entry = entryFor(where);
  openPage(entry);
  entry.pages++;
  pages.push(entry);
  schedulePoll();
  return () => {
    entry.pages--;
    entry.leftAt = Date.now();
    const at = pages.lastIndexOf(entry);
    if (at >= 0) pages.splice(at, 1);
    schedulePoll();
    letGo(entry);
  };
}

/**
 * For a page that lists issues: while it is on screen, the snapshots its cards read are read again when
 * events may have been lost, without the issue page's 60 s re-read. Overview reads only, never a ballot.
 */
export function useSnapshotsInList(): void {
  useEffect(() => {
    lists++;
    return () => {
      lists--;
    };
  }, []);
}

// ─── The event stream's state ───────────────────────────────────────────────

let stream: StreamStatus = 'closed';
const streamListeners = new Set<() => void>();
let streamWatched = false;

function subscribeStream(listener: () => void): () => void {
  streamListeners.add(listener);
  if (!streamWatched) {
    streamWatched = true;
    onStreamStatus((status) => {
      stream = status;
      for (const l of [...streamListeners]) l();
    });
  }
  return () => {
    streamListeners.delete(listener);
  };
}

const streamNow = (): StreamStatus => stream;

const shownStream = (status: StreamStatus): IssueSnapshot['stream'] =>
  status === 'open' ? 'open' : status === 'closed' ? 'closed' : 'reconnecting';

// ─── The hook ───────────────────────────────────────────────────────────────

/**
 * The issue as the page and its box show it, shared with every screen that
 * asks. Read `liveStage` and `shownStage` only once `loadState` is 'ready'.
 * `checkedAt` is null while the last read worked; after a failed one it is
 * when the shown values were last read. `stream` is the event stream's state
 * ('open' on demo pages, which have none). On demo pages, call `refresh()`
 * after your own write: the demo layer sends no events.
 */
export function useIssueSnapshot(issueId: string, { page = false }: IssueSnapshotOptions = {}): LiveIssueSnapshot {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const demo = isDemoDataMode();
  const key = serverUrl && publicKey && issueId ? [demo ? 'demo' : 'real', serverUrl, publicKey, issueId].join(' ') : '';

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key || !serverUrl || !publicKey) return () => {};
      const entry = entryFor({ key, issueId, serverUrl, publicKey, demo });
      entry.screens++;
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
        entry.screens--;
        letGo(entry);
      };
    },
    [key, issueId, serverUrl, publicKey, demo],
  );
  const view = useSyncExternalStore(subscribe, () => (key && entries.get(key)?.view) || NOTHING);
  const status = useSyncExternalStore(subscribeStream, streamNow);
  const { roles } = useIssueMoverDetail(issueId);

  useEffect(() => {
    if (!page || !key || !serverUrl || !publicKey) return undefined;
    return claimPage({ key, issueId, serverUrl, publicKey, demo });
  }, [page, key, issueId, serverUrl, publicKey, demo]);

  // A vote whose result shows by itself at its closing time: read again just after it, so a page
  // left open turns to the Result with nobody publishing it (pathway/plan.ts `resultIsOut`). No
  // event comes at that moment, as nothing is written. A read that fails is made again each minute
  // until the page has turned: `due` is null from then on. The same reads for every reader.
  const due = resultDueAt(view.properties, view.liveStage);
  const { refresh } = view;
  useEffect(() => {
    if (!due) return undefined;
    let timer: number | undefined;
    let left = false;
    const wait = (tried: boolean) => {
      window.clearTimeout(timer);
      const ms = closeWait([due], voteNow(), tried);
      if (ms !== null && !left) timer = window.setTimeout(() => void look(), ms);
    };
    const look = async () => {
      const now = closeIsDue(due, voteNow());
      if (now) await refresh().catch(() => {});
      wait(now);
    };
    wait(false);
    const stopClock = onVoteClock(() => wait(false));
    return () => {
      left = true;
      stopClock();
      window.clearTimeout(timer);
    };
  }, [due, refresh]);

  // The lists keep their own copy of the step: the issue's page tells them what it read of a vote and
  // of its end, so a card does not stay at "Vote" behind a page that shows the Result.
  const dispatch = useAppDispatch();
  const { liveStage, loadState, properties, propertiesKnown } = view;
  const countBy = propertiesKnown ? countDueBy(properties, liveStage) : null;
  const voteEnds = propertiesKnown && liveStage ? stageAndClose(liveStage, properties).close?.at ?? null : null;
  useEffect(() => {
    if (!page || !issueId || loadState !== 'ready' || (liveStage !== 'vote' && liveStage !== 'mandate')) return;
    // Properties that were not read say nothing about the closing time: the one the lists have stands.
    dispatch(setInitiativeStage({ initiativeId: issueId, stage: liveStage, ...(propertiesKnown ? { closesAt: due, voteEnds, countBy } : {}) }));
  }, [page, issueId, loadState, liveStage, propertiesKnown, due, voteEnds, countBy, dispatch]);

  return useMemo(
    () => ({ ...view, roles, stream: demo ? 'open' : shownStream(status) }),
    [view, roles, status, demo],
  );
}
