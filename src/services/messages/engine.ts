// Messages, wired to the node: what rules.ts decides, done with the contracts
// (PersonCard, Inbox, Conversation), the two layers of encryption (crypto.ts
// outside, inner.ts and moves.ts inside) and this browser's store. The protocol:
// docs/MESSAGES.md.
//
// A message is opened once. `readIn` takes the other person's messages in, in
// their order, and stores the words together with the place reached; the screens
// then read the words from the store.
//
// Another person's node is called only to send, to open Messages or a
// conversation or their page, and at the once-a-session check that home and
// /identity pages start: never on a timer. Only turnOn().finish and
// startAgain().finish ask for trust, and only when the node refuses them for
// want of it, and turnOff() is from a click; every other write is quiet and
// throws rather than open the node's page. What another person wrote into a contract
// is a stranger's data: one bad entry is left out, never the whole list. No
// message text goes into a log or an error.
import { checksum } from '@ouripoupko/ibc';
import { sha256 } from '@noble/hashes/sha2.js';
import { hasPeople } from '../../features';
import { CONVERSATION, INBOX, PEOPLE_SOURCES } from '../contractSources';
import { currentAgent, deploy, join, leave, myContracts, needsTrust, onEvent, onStreamStatus, read, trustSources, write, writesSeen } from '../ibc';
import { coded, errorCode, errorKind } from '../errorText';
import { streamCatchUp, visibilityCatchUp } from '../liveSync';
import { isDemoDataMode } from '../dataMode';
import { isBlank } from '../../utils/plainText';
import { fromHex, toHex } from '../crypto/index';
import { communityAccess, getCommunityDetails, getCommunityMembers, isGlokiEngageCommunityContract } from '../contracts/glokiEngageCommunity';
import { findOwnProfileId, setProfileMarker } from '../../components/identity/agent/digitalAgentContract';
import { ensureCard, findPointer, myCard, readCard, type PersonCardView } from '../people/card';
import { rememberPerson } from '../people/pointers';
import {
  createEpoch, decodeEpoch, encodeEpoch, EPOCH_RECORD, formatRecoveryCode, messageEpoch, MessageError, newRecoveryRoot, openEpoch,
  openMessage, openNotes, packPointer, packRequest, parseKeyRecord, parseRecoveryCode, personKeys, safetyDigits, sameBytes, sealMessage,
  sealNotes, unpackIntro, type Intro, type OpenEpoch, type PersonKeys, type PublicKeys,
} from './crypto';
import { restoreCopy, saveCopy, startCopy, stopCopy, type CopyOwner } from './copy';
import { laterRecord, packLetter, readDeviceRecord, tagOf, unpackLetter, type DeviceRecord, type Letter } from './inner';
import { adopt, deviceOf, moveOn, newDevice, recordOf, renewFallback, sealText, takeRequest, takeSlot } from './moves';
import { loadOlm } from './olm';
import { emptyState, forgetState, loadState, readRows, updateState, type Device, type DeviceState, type SealedBody } from './store';
import {
  buildLines, canWriteTo as judgeWrite, emptyNotes, isBlocked, isDeclined, isPaused, judgeRequest, keyChanged,
  keptLines, keysForEpoch, lastShown, length, mayWriteAgain, mergeNotes, messageAt, parseNotes, pickConversation, replacedPin, same,
  sharedCommunity, threadTaken, unreadCount, wasSetAside, withBlock, withDeclined, withPaused, withResumed,
  withUnblock, type Community, type Kept, type Notes, type Pin, type StoredLine, type WriteFacts,
} from './rules';
import {
  MAX_MESSAGE_CHARS, MAX_REQUEST_CHARS, type CanWrite, type ConversationSummary, type ConversationView,
  type DeviceNotice, type MessageRequest, type MessagesStatus, type SafetyCode, type SentRequest,
} from './types';

type Request = DeviceState['requests'][string];

const low = (s: string): string => s.toLowerCase();
const PAGE = 50;

// ─── Session ────────────────────────────────────────────────────────────────

const enabled = (): boolean => hasPeople('messages') && !isDemoDataMode();

// What is kept in memory belongs to one person; another signing in starts empty.
let cacheOf = '';
const states = new Map<string, { writes: number; value: ConvState }>();
const lastTimes = new Map<string, { writes: number; blocks: string; at: number }>();
/** Requests that did not open, looked at once a session. */
const unopened = new Set<string>();
const rejected = new Set<string>();
const nudged = new Set<string>();
const renewed = new Set<string>();
/** Conversations with a message this app is too old for, and where it is. */
const newer = new Map<string, number>();
/** Conversations this browser could not take in for a reason of its own. */
const stuck = new Set<string>();
/** Whom a message is on its way to, and how many sends that is. */
const sending = new Map<string, number>();
/** Conversations this person's own node keeps, and who keeps the others. */
const own = new Set<string>();
const keptBy = new Map<string, string>();
/** Servers that gave no answer at all: since when, and how many times in a row. */
const silent = new Map<string, { at: number; times: number }>();
/** When each server was heard of last, when all were cleared, and when this page was last out of sight. */
const heard = new Map<string, number>();
let clearedAt = 0;
let hiddenAt = 0;
let wake: ReturnType<typeof setTimeout> | undefined;
/** Goes up when events may have been lost: an answer asked for before that is not kept. */
let era = 0;
/** Who the reader's node says keeps each contract the reader is a guest of. */
const hostsOf = new Map<string, string[]>();
/** The inbox as it was read last, by its contract. */
let inboxRead: { contract: string; serial: number; count: number; left: Left[] } | null = null;
/** The copy could not be started or read at the last look. */
let copyWaits = false;
let keysOfRoot: { root: string; keys: Promise<{ mine: PersonKeys; pub: PublicKeys }> } | null = null;
/** `unread`: one of the reader's communities did not answer, so who is missing from the list may be in that one. */
interface Communities { list: Community[]; unread: boolean }
let communitiesRead: { at: number; found: Promise<Communities> } | null = null;

function forget(): void {
  states.clear();
  lastTimes.clear();
  unopened.clear();
  rejected.clear();
  nudged.clear();
  renewed.clear();
  newer.clear();
  stuck.clear();
  sending.clear();
  failedAt.clear();
  own.clear();
  keptBy.clear();
  silent.clear();
  heard.clear();
  hostsOf.clear();
  clearTimeout(wake);
  waitsFor.clear();
  lateKeys.clear();
  clearTimeout(nextLook);
  era++;
  inboxRead = null;
  copyWaits = false;
  keysOfRoot = null;
  communitiesRead = null;
}

function session(): string {
  const me = enabled() ? currentAgent() : null;
  if (!me) throw coded('Messages are not available here', 'signed-out');
  if (me !== cacheOf) {
    forget();
    cacheOf = me;
  }
  return me;
}

// One change at a time, across tabs where the browser has locks: two accepts or
// two sends would otherwise each make their own.
let chain: Promise<unknown> = Promise.resolve();
function exclusive<T>(me: string, work: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    // Whoever queued this may have signed out meanwhile.
    if (currentAgent() !== me) throw coded('Signed out', 'signed-out');
    if (typeof navigator !== 'undefined' && navigator.locks) return (await navigator.locks.request(`gloki-messages-engine:${me}`, work)) as T;
    return work();
  };
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}

// ─── Changes ────────────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let watching = false;

function changed(): void {
  clearTimeout(timer);
  timer = setTimeout(() => listeners.forEach((l) => l()), 300);
}

const nameOf = (contract: string | undefined): string => (contract ?? '').split(':').pop() ?? '';

/**
 * Events may have been lost, or a node be back: what was kept in memory may be old, and
 * what waits may go. The screens look again, and their look sends it (takeInAll). Nothing
 * is sent from here: on other pages (a vote) no other person's node may be called, and
 * there the listener only notes that there is something to look at (useUnreadMessages).
 */
function catchUp(): void {
  if (!listeners.size) return;
  era++;
  states.clear();
  lastTimes.clear();
  failedAt.clear();
  waitsFor.clear();
  clearTimeout(nextLook);
  askAgain();
  changed();
}

function watchConnection(): void {
  const fromStream = streamCatchUp();
  onStreamStatus((status) => {
    if (fromStream(status)) catchUp();
  });
  if (typeof document !== 'undefined') {
    const fromTab = visibilityCatchUp(undefined, document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', () => {
      // Requests are cut off while the page is out of sight, and that says nothing about a server.
      hiddenAt = Date.now();
      if (document.visibilityState !== 'hidden') askAgain();
      if (fromTab(document.visibilityState !== 'hidden')) catchUp();
    });
  }
  if (typeof window !== 'undefined') window.addEventListener('online', catchUp);
}

/** Calls `listener` after something in messages changed, here or on the node, and when the connection is back. */
export function onChange(listener: () => void): () => void {
  listeners.add(listener);
  if (!watching && enabled()) {
    watching = true;
    watchConnection();
    onEvent((event) => {
      if (event.action !== 'contract_write' || !event.contract) return;
      // It came from the server that keeps the conversation.
      const keeper = keptBy.get(event.contract);
      if (keeper) hear(keeper);
      if (!listeners.size) return;
      void myContracts().then((list) => {
        const c = list.find((x) => x.id === event.contract);
        if (!c) return;
        // Another person's inbox is held too, to leave them a request: its writes are not ours.
        const name = nameOf(c.contract);
        if (name === 'Conversation' || (c.role === 'partner' && (name === 'Inbox' || name === 'PersonCard'))) changed();
      }, () => undefined);
    });
  }
  return () => {
    listeners.delete(listener);
  };
}

// ─── Keys, status ───────────────────────────────────────────────────────────

function keysFor(root: string): Promise<{ mine: PersonKeys; pub: PublicKeys }> {
  if (keysOfRoot?.root !== root) {
    keysOfRoot = { root, keys: personKeys(fromHex(root)).then((mine) => ({ mine, pub: parseKeyRecord(mine.record) })) };
  }
  return keysOfRoot.keys;
}

interface On {
  status: 'on';
  me: string;
  card: PersonCardView;
  root: string;
  mine: PersonKeys;
  pub: PublicKeys;
  /** This device's identity key. */
  identity: Uint8Array;
  /** Its record as the card shows it. */
  seen: DeviceRecord;
}
type Look = On | { status: 'off' | 'needs-code' | 'elsewhere'; me: string; card: PersonCardView | null };

async function look(me: string): Promise<Look> {
  const card = await myCard();
  if (!card?.keyRecord) return { status: 'off', me, card };
  const { root, device } = await loadState(me);
  if (!root || !device) return { status: 'needs-code', me, card };
  const { mine, pub } = await keysFor(root);
  if (!same(card.keyRecord, toHex(mine.record))) return { status: 'needs-code', me, card };
  const seen = card.device ? readDeviceRecord(card.device, me, pub) : null;
  if (!seen || toHex(seen.identity) !== device.identity) return { status: 'elsewhere', me, card };
  return { status: 'on', me, card, root, mine, pub, identity: seen.identity, seen };
}

const ownerOf = (me: string, root: string, pub: PublicKeys): CopyOwner => ({ me, root, keyId: toHex(pub.keyId) });

async function on(me: string): Promise<On> {
  const it = await look(me);
  if (it.status !== 'on') throw coded('Messages are not on in this browser', 'refused');
  return it;
}

export async function status(): Promise<MessagesStatus> {
  if (!enabled() || !currentAgent()) return 'off';
  try {
    return (await look(session())).status;
  } catch (err) {
    if (errorCode(err) === 'unreachable') return 'unreachable';
    throw err;
  }
}

/** Whether a read failed because a node gave no answer: the reader's own, or (told by theirs) the one that keeps the contract. */
const isAway = (err: unknown): boolean =>
  errorKind(err) === 'network' || /no host answered/i.test(err instanceof Error ? err.message : '');

// ─── Servers that do not answer ─────────────────────────────────────────────

/** A read may take a minute to fail when a server is off: nobody waits that long for one person's. */
const ANSWER_WITHIN_MS = 12_000;
/** A card is two reads, and a page of long messages takes a slow phone a while. */
const CARD_WITHIN_MS = 25_000;
const PAGE_WITHIN_MS = 45_000;
/** Joining, and writing where the other person's server keeps the contract. */
const WRITE_WITHIN_MS = 30_000;
/** A refusal that took longer than this is one to wait for again. */
const SLOW_MS = 1_500;
/** A silent server is left alone this long, then longer each time, unless it is heard of or the person asks (askAgain). */
const SILENT_FOR_MS = 60_000;
const SILENT_AT_MOST_MS = 15 * 60_000;

/** An answer or an event from their server: it is there, whatever a question asked before then comes to. */
function hear(who: string): void {
  heard.set(low(who), Date.now());
  silent.delete(low(who));
}

const restOf = ({ at, times }: { at: number; times: number }, first = SILENT_FOR_MS): number =>
  at + Math.min(first * 2 ** (times - 1), SILENT_AT_MOST_MS) - Date.now();

/** Their server gave no answer to a question asked at `since`. The screens look again when its rest is over. */
function noteSilence(key: string, since: number): void {
  if (Math.max(heard.get(key) ?? 0, clearedAt, hiddenAt) >= since || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
  const note = { at: Date.now(), times: (silent.get(key)?.times ?? 0) + 1 };
  silent.set(key, note);
  clearTimeout(wake);
  wake = setTimeout(changed, Math.min(...[...silent.values()].map((s) => restOf(s)).filter((ms) => ms > 0)) + 50);
  // Nothing but this waits for it, where a test runs without a page.
  (wake as { unref?: () => void }).unref?.();
}

/** `work` on the server of `who`, given up after `within`. What comes later is still heard, and what `work` keeps is kept. */
async function answered<T>(who: string, work: () => Promise<T>, within = ANSWER_WITHIN_MS): Promise<T> {
  const key = low(who);
  const noAnswer = () => coded('Their node did not answer', 'unreachable');
  const rests = silent.get(key);
  if (rests && restOf(rests) > 0) throw noAnswer();
  const since = Date.now();
  const doing = work();
  doing.then(() => hear(who), () => undefined);
  let late: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    late = setTimeout(() => {
      // Much later than set: the phone was asleep, which says nothing about their server.
      // Nor does a write's time: it may join first, which their server can answer while the write waits.
      if (within !== WRITE_WITHIN_MS && Date.now() - since < within + 3_000) noteSilence(key, since);
      reject(noAnswer());
    }, within);
  });
  try {
    return await Promise.race([doing, limit]);
  } catch (err) {
    // Gave up by itself, but only after a wait.
    if (within !== WRITE_WITHIN_MS && isAway(err) && Date.now() - since > SLOW_MS && Date.now() - since < within) noteSilence(key, since);
    throw err;
  } finally {
    clearTimeout(late);
  }
}

/** Their card, from their server. Where that is, is read first: it may take the reader's own node and communities. */
async function cardOf(peer: string): Promise<PersonCardView | null> {
  await findPointer(peer);
  return answered(peer, () => readCard(peer), CARD_WITHIN_MS);
}

/** Work on a conversation, wherever it is kept. */
const atHost = <T>(contract: string, work: () => Promise<T>, within?: number): Promise<T> =>
  own.has(contract) ? work() : answered(keptBy.get(contract) ?? contract, work, within);

/** From a click: silent servers are asked once more. */
export function askAgain(peer?: string): void {
  if (peer) hear(peer);
  else {
    silent.clear();
    clearedAt = Date.now();
  }
}

// ─── Reading contracts ──────────────────────────────────────────────────────

/** A function's several results come as a list; named fields are read too. */
function tuple(value: unknown, names: string[]): unknown[] {
  return Array.isArray(value) ? value : names.map((n) => (value as Record<string, unknown> | null)?.[n]);
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];

interface ConvState {
  host: string;
  peer: string;
  thread: string;
  epoch: number;
  hostCount: number;
  peerCount: number;
  total: number;
}

/** get_state, asked again only after a write to the contract was seen, or when `fresh`. */
async function convState(contract: string, fresh = false): Promise<ConvState> {
  const writes = writesSeen(contract);
  const held = states.get(contract);
  if (!fresh && held?.writes === writes) return held.value;
  const asked = era;
  return atHost(contract, async () => {
    const [host, peer, thread, epoch, hostCount, peerCount, total] = tuple(await read(contract, 'get_state'), [
      'hostAgent', 'peerAgent', 'thread', 'epoch', 'hostCount', 'peerCount', 'total',
    ]);
    const value = {
      host: str(host), peer: str(peer), thread: low(str(thread)), epoch: num(epoch),
      hostCount: num(hostCount), peerCount: num(peerCount),
      // The contract takes no more than MOST a side: a host's larger word is not read for ever.
      total: Math.min(num(total), 2 * MOST),
    };
    if (asked === era) states.set(contract, { writes, value });
    return value;
  });
}

interface Msg {
  sender: string;
  seq: number;
  at: number;
  envelope: string;
}

/** The messages from index `from` up to `total`, in arrival order. */
async function messages(contract: string, from: number, total: number): Promise<Msg[]> {
  const out: Msg[] = [];
  for (let at = Math.max(0, from); at < total; at += PAGE) {
    const page = list(await atHost(contract, () => read(contract, 'get_messages', { from: at, limit: PAGE }), PAGE_WITHIN_MS));
    out.push(...page.map((m) => ({ sender: str(m.sender), seq: num(m.seq), at: num(m.at) * 1000, envelope: str(m.envelope) })));
    if (!page.length) break;
  }
  return out;
}

async function epochRecord(contract: string, n: number): Promise<string> {
  const page = await atHost(contract, () => read(contract, 'get_epochs', { from: n - 1, limit: 1 }));
  const record = Array.isArray(page) ? str(page[0]) : '';
  // The contract keeps every epoch it counted: without one the node did not answer as it should.
  if (record.length !== 2 + 2 * EPOCH_RECORD) throw coded('Their node did not answer', 'unreachable');
  return record;
}

interface Opened {
  open: OpenEpoch;
  /** The peer's key it is for. */
  pub: PublicKeys;
}

/**
 * Epoch `n`, checked against the peer's pinned key (an older one only for what
 * was seen under it). `other-key`: made for a key the reader had before. Null:
 * none of the keys held opens it.
 */
async function epochOf(k: On, conv: Conv, pin: Pin | undefined, n: number): Promise<Opened | 'other-key' | null> {
  const { contract, thread, peer } = conv;
  const record = decodeEpoch(await epochRecord(contract, n));
  if (record.epoch !== n) return null;
  if (![record.keyIdLo, record.keyIdHi].some((id) => same(id, toHex(k.pub.keyId)))) return 'other-key';
  const candidates = keysForEpoch(pin, thread, n).map((key) => parseKeyRecord(key));
  // An epoch of the reader's own opens without the peer's key.
  for (const candidate of candidates.length ? candidates : [k.pub]) {
    try {
      const open = await openEpoch({ thread, me: k.me, peer }, record, k.mine, k.pub, candidate);
      return { open, pub: candidates.find((c) => same(toHex(c.keyId), open.keyIds.peer)) ?? candidate };
    } catch {
      // The next key.
    }
  }
  return null;
}

/** Whether epoch 1 of a conversation is one this person signed: it is theirs, not one made up around them. */
async function iStarted(k: On, contract: string, thread: string, peer: string): Promise<boolean> {
  const hex = await epochRecord(contract, 1);
  try {
    const record = decodeEpoch(hex);
    if (record.epoch !== 1 || !same(record.creator, k.me)) return false;
    await openEpoch({ thread, me: k.me, peer }, record, k.mine, k.pub, k.pub);
    return true;
  } catch {
    return false;
  }
}

// ─── Conversations held ─────────────────────────────────────────────────────

/** Each Conversation contract the node holds for this person: whether they host it. */
async function heldConversations(): Promise<Map<string, boolean>> {
  const mine = await myContracts();
  const held = new Map(mine.filter((c) => nameOf(c.contract) === 'Conversation').map((c) => [c.id, c.role === 'partner']));
  for (const [contract, hosted] of held) if (hosted) own.add(contract);
  for (const c of mine) if (held.get(c.id) === false && c.hosts?.length) hostsOf.set(c.id, c.hosts.map((h) => h.agent));
  return held;
}

interface Conv {
  thread: string;
  contract: string;
  host: string;
  hosted: boolean;
  peer: string;
}

function conversations(me: string, s: DeviceState, held: Map<string, boolean>, peer: string): Conv[] {
  return Object.entries(s.threads).flatMap(([thread, t]) => {
    if (!t.contract || !same(t.peer, peer)) return [];
    const hosted = held.get(t.contract);
    if (hosted === false) keptBy.set(t.contract, t.peer);
    return hosted === undefined ? [] : [{ thread, contract: t.contract, hosted, host: hosted ? me : t.peer, peer: t.peer }];
  });
}

/** The conversation with `peer`: an open one, else (`aside`) one set aside by starting again. */
function current(me: string, s: DeviceState, held: Map<string, boolean>, peer: string): { conv: Conv | null; aside: boolean } {
  const notes = parseNotes(s.notes);
  const all = conversations(me, s, held, peer);
  const open = pickConversation(all.filter((c) => !isPaused(notes, c.thread)));
  return open ? { conv: open, aside: false } : { conv: pickConversation(all), aside: all.length > 0 };
}

const peersOf = (s: DeviceState): string[] => [...new Map(Object.values(s.threads).map((t) => [low(t.peer), t.peer])).values()];

/**
 * Two contracts for one thread: the other person accepted on two devices, and the
 * lower id counts. But never once they wrote in the first: a second one would then
 * take from the screen what they said.
 */
const replaces = (contract: string, before: DeviceState['threads'][string]): boolean =>
  !!before.contract && low(contract) < low(before.contract) && before.fetched === 0;

/** Whether this one holds what of theirs was read before on this thread (it came back from the copy), and the one noted does not. */
async function saidMore(k: On, st: ConvState, noted: string): Promise<boolean> {
  const seen = Math.max(0, ...(await readRows(k.me, st.thread, false, 1, MOST)).map((r) => r.seq));
  return st.hostCount >= seen && ((await convState(noted).catch(() => null))?.hostCount ?? seen) < seen;
}

/** Notes down conversations the node holds that this browser does not know: another device made or joined them. */
async function discover(k: On, held: Map<string, boolean>): Promise<boolean> {
  let found = false;
  const s = await loadState(k.me);
  const notes = parseNotes(s.notes);
  const known = new Set(Object.values(s.threads).map((t) => t.contract));
  for (const [contract, hosted] of held) {
    if (known.has(contract) || rejected.has(contract)) continue;
    try {
      const st = await convState(contract);
      if (!same(hosted ? st.host : st.peer, k.me)) continue;
      const peer = hosted ? st.peer : st.host;
      // A server that says someone else keeps what it keeps: it would show under that person's name.
      if (!hosted && hostsOf.has(contract) && !hostsOf.get(contract)?.some((h) => same(h, st.host))) continue;
      // Starting again could not read its thread, and noted the contract instead.
      let setAside = wasSetAside(notes, contract);
      if (!hosted && !setAside && !wasSetAside(notes, st.thread) && !(await iStarted(k, contract, st.thread, peer))) {
        // Not set down as rejected: it is held, and the notes that make it good may not be here yet.
        if (!s.olderHeld.includes(contract)) continue;
        // Started under another key, before messages were turned on again here.
        setAside = true;
      }
      const rival = s.threads[st.thread]?.contract;
      const holdsMore = !hosted && !!rival && (await saidMore(k, st, rival));
      await updateState(k.me, (d) => {
        const before = d.threads[st.thread];
        if (threadTaken(d.threads, d.requests, st.thread, peer)) return;
        // Two contracts for one thread (two devices accepted): the lowest.
        // `found` only when something is written: a look that finds it again says nothing new.
        if (before?.contract && !(hosted ? low(contract) < low(before.contract) : holdsMore || replaces(contract, before))) return;
        const theirs = hosted ? st.peerCount : st.hostCount;
        d.threads[st.thread] = { peer: checksum(peer), contract, epoch: st.epoch, ownSeq: 0, next: 0, fetched: 0, read: theirs };
        if (setAside) d.notes = JSON.stringify(withPaused(parseNotes(d.notes), st.thread));
        const waiting = d.requests[low(peer)] as Request | undefined;
        if (waiting && (same(waiting.thread, st.thread) || !(setAside || wasSetAside(notes, st.thread)))) {
          // Accepted here while the reader's own request waited, and cut off before this was noted: its words still go.
          if (!same(waiting.thread, st.thread)) d.outbox.push({ id: crypto.randomUUID(), peer: checksum(peer), text: waiting.text, at: waiting.at });
          delete d.requests[low(peer)];
        }
        found = true;
      });
    } catch {
      // Not readable now; the others are.
    }
  }
  return found;
}

// ─── Peers ──────────────────────────────────────────────────────────────────

/** The key and the device on someone's card, if they take messages. */
const usableKey = (card: PersonCardView | null): card is PersonCardView => {
  if (!card?.keyRecord || !card.device) return false;
  try {
    return readDeviceRecord(card.device, card.owner, parseKeyRecord(card.keyRecord)) !== null;
  } catch {
    return false;
  }
};

/** Pins what the card shows on first use, and takes in their device where the key is the pinned one. */
function noteCard(d: DeviceState, peer: string, card: PersonCardView): void {
  if (!d.pins[low(peer)]) pinKey(d, peer, card.keyRecord);
  if (!same(d.pins[low(peer)].keyRecord, card.keyRecord)) return;
  const pub = parseKeyRecord(card.keyRecord);
  adopt(d, peer, pub, readDeviceRecord(card.device, peer, pub), Date.now());
}

/** Pins the key on first use. Never replaces one: a different key is the reader's to accept (repinKey). */
function pinKey(s: DeviceState, peer: string, keyRecord: string): void {
  const before = s.pins[low(peer)];
  if (!before) s.pins[low(peer)] = { keyRecord, comparedAt: null, changedAt: [] };
  else if (!same(before.keyRecord, keyRecord)) throw new MessageError('bad-key');
}

/** After the warning: the new key, with the old one kept for the epochs already seen. */
function repinKey(s: DeviceState, peer: string, keyRecord: string): void {
  const before = s.pins[low(peer)] as Pin | undefined;
  if (!before || same(before.keyRecord, keyRecord)) return pinKey(s, peer, keyRecord);
  const seen = Object.fromEntries(
    Object.entries(s.threads).filter(([, t]) => same(t.peer, peer)).map(([thread, t]) => [thread, t.epoch]),
  );
  s.pins[low(peer)] = replacedPin(before, keyRecord, seen, Date.now());
}

/** The members-only communities of the reader, from their own copies. */
function communities(): Promise<Communities> {
  if (communitiesRead && Date.now() - communitiesRead.at < 30_000) return communitiesRead.found;
  const found = myContracts().then(async (mine): Promise<Communities> => {
    const out: Community[] = [];
    let unread = false;
    for (const c of mine) {
      if (c.role !== 'partner' || !isGlokiEngageCommunityContract({ contract: c.contract ?? '' })) continue;
      try {
        if (!(await communityAccess(c.id)).membersOnly) continue;
        const members = await getCommunityMembers(c.id);
        for (const m of members) rememberPerson(m.agent, { node: m.address, profile: m.profile ?? '' });
        const name = (await getCommunityDetails({ contractId: c.id }))?.name ?? '';
        out.push({ name, membersOnly: true, members: members.map((m) => m.agent) });
      } catch {
        // One community that cannot be read says nothing about the others.
        unread = true;
      }
    }
    return { list: out, unread };
  });
  const asked = { at: Date.now(), found };
  communitiesRead = asked;
  const askAgain = () => {
    if (communitiesRead === asked) communitiesRead = null;
  };
  // "Try again" must ask again.
  found.then(({ unread }) => unread && askAgain(), askAgain);
  return found;
}

/** The name of a members-only community shared with `peer`, or null. Throws `unreachable` when that cannot be known now. */
async function communityWith(me: string, peer: string): Promise<string | null> {
  const { list: known, unread } = await communities();
  const name = sharedCommunity(known, me, peer);
  if (name === null && unread) throw coded('A community could not be read', 'unreachable');
  return name;
}

/** Leaves something in a person's inbox, joining it as a guest first. */
async function introduce(peer: string, inbox: string, data: string): Promise<void> {
  const pointer = await findPointer(peer);
  if (!pointer || !inbox) throw coded('Their node is not known', 'unreachable');
  await answered(peer, () =>
    write(inbox, 'introduce', { data }, { guest: { host: { server: pointer.node, agent: peer }, ...INBOX }, quiet: true }), WRITE_WITHIN_MS);
}

// ─── Notes ──────────────────────────────────────────────────────────────────

const shape = (n: Notes): string => JSON.stringify(mergeNotes(n, emptyNotes()));

/** Brings this browser's notes and the card's together. Offline leaves them here for next time. */
async function syncNotes(k: On): Promise<boolean> {
  let learned = false;
  for (let tries = 0; tries < 3; tries++) {
    const [v, sealed] = tuple(await read(k.card.id, 'get_notes'), ['current', 'sealedNotes']);
    const version = num(v);
    let remote = emptyNotes();
    if (version > 0) {
      try {
        remote = parseNotes(openNotes(fromHex(k.root), k.card.id, version, str(sealed)));
      } catch (err) {
        // Written by a newer app: not ours to write over.
        if (err instanceof MessageError && err.code === 'newer-app') return learned;
      }
    }
    let before = '';
    const s = await updateState(k.me, (d) => {
      before = shape(parseNotes(d.notes));
      d.notes = JSON.stringify(mergeNotes(parseNotes(d.notes), remote));
      d.notesVersion = Math.max(d.notesVersion, version);
    });
    const merged = parseNotes(s.notes);
    learned ||= shape(merged) !== before;
    if (shape(merged) === shape(remote)) return learned;
    try {
      const sealedNotes = sealNotes(fromHex(k.root), k.card.id, version + 1, JSON.stringify(merged));
      await write(k.card.id, 'put_notes', { next: version + 1, sealedNotes }, { quiet: true });
      return learned;
    } catch (err) {
      if (!/notes have changed/i.test(err instanceof Error ? err.message : '')) return learned;
    }
  }
  return learned;
}

async function note(k: On, change: (n: Notes) => Notes): Promise<void> {
  await updateState(k.me, (d) => {
    d.notes = JSON.stringify(change(parseNotes(d.notes)));
  });
  changed();
  await syncNotes(k).catch(() => undefined);
}

// ─── The inbox ──────────────────────────────────────────────────────────────

interface Left {
  from: string;
  at: number;
  serial: number;
  intro: Intro;
}
type Asked = Left & { intro: Extract<Intro, { kind: 'request' }> };

async function inbox(k: On): Promise<Left[]> {
  const contract = k.card.inbox;
  if (!contract) return [];
  const [serial, count] = tuple(await read(contract, 'get_state'), ['lastSerial', 'inUse', 'isOpen']).map(num);
  // Every entry kept raises the serial: the same one means the same entries.
  if (inboxRead?.contract === contract && inboxRead.serial === serial && inboxRead.count === count) return inboxRead.left;
  const out: Left[] = [];
  for (let from = 0; from < Math.min(count, 200); from += 20) {
    for (const entry of list(await read(contract, 'get_intros', { from, limit: 20 }))) {
      const sender = str(entry.from);
      const intro = unpackIntro(str(entry.data));
      if (!intro || !/^0x[0-9a-f]{40}$/i.test(sender) || same(sender, k.me)) continue;
      out.push({ from: checksum(sender), at: num(entry.at) * 1000, serial: num(entry.serial), intro });
    }
  }
  out.sort((a, b) => a.serial - b.serial);
  // One that came while the pages were read is above the serial, and read next time.
  inboxRead = { contract, serial, count, left: out };
  return out;
}

const requestsIn = (left: Left[]): Asked[] => left.filter((l): l is Asked => l.intro.kind === 'request');

const hashOf = (hex: string): string => toHex(sha256(fromHex(hex)));

/** A request's text, if its signature and its seals hold and it is for this device. Opened once, then kept. */
async function requestText(k: On, asked: Asked): Promise<{ text: string; at: number } | null> {
  const { intro, from } = asked;
  const hash = hashOf(intro.envelope);
  const shown = (a: { text: string; sentAt: number }) => ({ text: a.text, at: messageAt(asked.at, a.sentAt, true) });
  const known = (await loadState(k.me)).asked[hash];
  if (known && same(known.from, from) && same(known.thread, intro.thread)) return shown(known);
  if (known || unopened.has(hash)) return null;
  const c = { thread: low(intro.thread), me: k.me, peer: from };
  let letter: Letter;
  let pub: PublicKeys;
  try {
    const record = decodeEpoch(intro.epoch1);
    if (record.epoch !== 1 || !same(record.creator, from)) throw new MessageError('cannot-open');
    pub = parseKeyRecord(intro.keyRecord);
    letter = unpackLetter(openMessage(c, await openEpoch(c, record, k.mine, k.pub, pub), from, 1, intro.envelope));
    if (!sameBytes(letter.tag, tagOf(k.identity))) throw new MessageError('cannot-open');
  } catch {
    // Not for this key or this device, or made up: it does not show.
    unopened.add(hash);
    return null;
  }
  const olm = await loadOlm();
  let found: ReturnType<typeof takeRequest> = null;
  await updateState(k.me, (d) => {
    found = takeRequest(olm, d, c, hash, letter, pub, asked.at);
  });
  if (!found) unopened.add(hash);
  return found && shown(found);
}

/** What rules.ts says about a request, from what this browser and the reader's copies hold. */
async function judge(k: On, s: DeviceState, held: Map<string, boolean>, asked: Asked) {
  const notes = parseNotes(s.notes);
  const convs = conversations(k.me, s, held, asked.from).filter((c) => !isPaused(notes, c.thread));
  const { list: known, unread } = await communities();
  const community = sharedCommunity(known, k.me, asked.from);
  const facts = {
    me: k.me,
    from: asked.from,
    blocked: isBlocked(notes, asked.from),
    declined: isDeclined(notes, asked.intro.thread),
    hosted: convs.some((c) => c.hosted),
    joined: convs.some((c) => !c.hosted),
    community,
    ownRequestOpen: !!s.requests[low(asked.from)],
    foreignThread: threadTaken(s.threads, s.requests, asked.intro.thread, asked.from),
  };
  const action = judgeRequest(facts);
  // The community that did not answer would make a difference: nothing is known yet.
  if (community === null && unread && judgeRequest({ ...facts, community: '' }) !== action) {
    throw coded('A community could not be read', 'unreachable');
  }
  return { action, community, convs };
}

/** One form of a request: it is made again when the other person's device changes, and any of them may be accepted. */
const formOf = (epoch1: string, envelope: string): string => hashOf(low(epoch1) + low(envelope).slice(2));

/** The address of a conversation this person accepted elsewhere: joined, and held only if it is what they asked for. */
async function takePointer(k: On, left: Left): Promise<boolean> {
  if (left.intro.kind !== 'pointer') return false;
  const { thread, contract } = left.intro;
  const s = await loadState(k.me);
  const request = s.requests[low(left.from)] as Request | undefined;
  if (Object.values(s.threads).some((t) => t.contract && same(t.contract, contract))) return false;
  // Not left out for someone blocked: their server would see that nobody came, and so that they are.
  // The conversation stays hidden (isHidden, unreadCount).
  if (rejected.has(contract)) return false;
  // Never over a thread that is someone else's.
  if (threadTaken(s.threads, s.requests, thread, left.from)) return false;
  // No call to the node of someone who was not asked and could not have been.
  if (!request && (await communityWith(k.me, left.from)) === null) return false;
  const mine = await myContracts();
  // They can leave the address of a second contract for a conversation there is.
  const before = s.threads[low(thread)] as DeviceState['threads'][string] | undefined;
  if (before && mine.some((c) => c.id === before.contract) && !replaces(contract, before)) return false;
  const node = (await findPointer(left.from).catch(() => null))?.node ?? request?.node;
  if (!node) return false;
  const held = mine.some((c) => c.id === contract);
  // Nor on a new phone, which has not noted the first one yet (discover does).
  if (!before) for (const [other, hosted] of await heldConversations()) {
    if (other === contract || hosted || rejected.has(other)) continue;
    const st = await convState(other).catch(() => null);
    if (st && same(st.thread, thread) && same(st.host, left.from)) return false;
  }
  keptBy.set(contract, left.from);
  // A server that does not answer is not waited for as long as joining may take.
  if (!held) await cardOf(left.from);
  if (!held) await answered(left.from, () => join(contract, { server: node, agent: left.from }, CONVERSATION, { guest: true, quiet: true }), WRITE_WITHIN_MS);
  const st = await convState(contract, true).catch(async (err: unknown) => {
    // Joined but not seen: it is not kept unchecked, and the address is still in the inbox.
    if (!held) await leave(contract, { quiet: true }).catch(() => undefined);
    throw err;
  });
  let good = same(st.host, left.from) && same(st.peer, k.me) && same(st.thread, thread);
  if (good && request && same(request.thread, thread)) {
    const [first] = await messages(contract, 0, 1);
    const form = first && formOf(await epochRecord(contract, 1), first.envelope);
    good = !!first && [formOf(request.epoch1, request.envelope), ...request.before].includes(form) && same(first.sender, k.me) && first.seq === 1;
  } else if (good) {
    // Set aside by starting again: its first epoch was signed with the key that was lost.
    // Only one the node held before: a stranger can name any thread in a pointer.
    good = (held && wasSetAside(parseNotes(s.notes), st.thread)) || (await iStarted(k, contract, st.thread, left.from));
  }
  if (!good) {
    // One the node held before is left as it is.
    if (!held) {
      rejected.add(contract);
      await leave(contract, { quiet: true }).catch(() => undefined);
    }
    return false;
  }
  await updateState(k.me, (d) => {
    // Only what this browser sent: the count in the contract shows when its data is older than its sessions.
    const ownSeq = request && same(request.thread, thread) ? 1 : 0;
    d.threads[st.thread] = { peer: left.from, contract, epoch: st.epoch, ownSeq, next: 0, fetched: 0, read: held ? st.hostCount : 0 };
    const waiting = d.requests[low(left.from)];
    // A conversation made for an earlier request: the words of this one still go.
    if (waiting && !same(waiting.thread, thread)) d.outbox.push({ id: crypto.randomUUID(), peer: left.from, text: waiting.text, at: waiting.at });
    delete d.requests[low(left.from)];
  });
  return true;
}

/** Tells the one who asked where the conversation is. */
async function sendPointer(k: On, peer: string, card: PersonCardView, thread: string, contract: string, serial: number): Promise<void> {
  await introduce(peer, card.inbox, packPointer({ thread, contract }));
  await updateState(k.me, (d) => {
    const t = d.threads[thread];
    if (t) t.answered = serial;
  });
}

/**
 * Accepts a request: deploys the conversation and leaves its address with the
 * sender. `say`: the reader's own first words, when both wrote first.
 */
async function acceptAsked(k: On, asked: Asked, say?: { text: string; at: number }): Promise<void> {
  const peer = asked.from;
  const { thread, keyRecord, epoch1, envelope } = asked.intro;
  const card = await cardOf(peer);
  if (!usableKey(card)) throw coded('They have not turned on messages', 'refused');
  // Their key is not the one the request was made with.
  if (!same(card.keyRecord, keyRecord)) throw new MessageError('bad-key');
  const held = await heldConversations();
  await discover(k, held);
  const before = await loadState(k.me);
  if (threadTaken(before.threads, before.requests, thread, peer)) throw coded('That conversation is with someone else', 'refused');
  const mine = conversations(k.me, before, held, peer).filter((c) => c.hosted);
  const reused = pickConversation(mine.filter((c) => c.thread === thread)) ?? pickConversation(mine);
  const contract = reused?.contract ?? (await deploy({
    ...CONVERSATION, name: 'Conversation', args: { peer, thread, epoch1, first: envelope }, quiet: true,
  }));
  const used = reused?.thread ?? low(thread);
  await updateState(k.me, (d, add) => {
    // A different key pinned before stays (noteCard): the conversation opens with the warning, and what waits goes after it.
    // The first message was read as the request.
    const words = d.asked[hashOf(envelope)];
    if (words && used === low(thread)) add({ thread: used, mine: false, seq: 1, sentAt: words.sentAt, text: words.text });
    d.threads[used] ??= { peer, contract, epoch: 1, ownSeq: 0, next: 1, fetched: 1, read: 1 };
    d.threads[used].contract = contract;
    noteCard(d, peer, card);
    delete d.requests[low(peer)];
    if (say) d.outbox.push({ id: crypto.randomUUID(), peer, text: say.text, at: say.at });
  });
  if (isPaused(parseNotes((await loadState(k.me)).notes), used)) await note(k, (n) => withResumed(n, used));
  changed();
  // Their node away: the next look sends it again.
  await sendPointer(k, peer, card, used, contract, asked.serial).catch(() => undefined);
}

// ─── Taking messages in ─────────────────────────────────────────────────────

/** A peer reads the card before each send, so later than this after a switch nothing goes to another device. */
const SWITCH_GRACE_MS = 10 * 60_000;
/** What one conversation may take of one look: the rest comes with the next, after everyone else's. */
const PAGES_A_LOOK = 10;
const LOOK_WITHIN_MS = 10_000;

/**
 * Takes in the other person's messages from where this browser stopped, in
 * their order. `stopped`: what comes next waits for the reader (a changed key)
 * or for a newer app. `more`: enough for one look, others are waiting too. Throws when a node or this browser failed: the message
 * then stays where it is and is read again.
 */
async function readIn(k: On, conv: Conv, fresh: boolean): Promise<'end' | 'stopped' | 'more'> {
  const { contract, thread, peer } = conv;
  const place = { thread, me: k.me, peer };
  const st = await convState(contract, fresh);
  let s = await loadState(k.me);
  if ((s.threads[thread]?.next ?? st.total) >= st.total) return 'end';
  const olm = await loadOlm();
  let shown: PersonCardView | null | undefined;
  const theirCard = async () => (shown === undefined ? (shown = await cardOf(peer)) : shown);
  if (!s.pins[low(peer)]) {
    const card = await theirCard();
    if (!usableKey(card)) return 'stopped';
    s = await updateState(k.me, (d) => noteCard(d, peer, card));
  }
  const pin = s.pins[low(peer)];
  const epochs = new Map<number, Opened | 'other-key' | null>();
  let { next, fetched: seq } = s.threads[thread];
  // Messages that need nothing stored are passed together with the next one that does.
  let passed: Parameters<typeof moveOn>[2] | null = null;
  const settle = async () => {
    const to = passed;
    if (to) await updateState(k.me, (d) => moveOn(d, thread, to));
    passed = null;
  };
  const began = Date.now();
  for (let pages = 0; next < st.total; pages++) {
    if (pages >= PAGES_A_LOOK || Date.now() - began > LOOK_WITHIN_MS) {
      await settle();
      return 'more';
    }
    const page = await messages(contract, next, Math.min(st.total, next + PAGE)).catch(async (err: unknown) => {
      // What was passed is not read again.
      await settle();
      throw err;
    });
    if (!page.length) {
      await settle();
      throw coded('Their node did not answer', 'unreachable');
    }
    for (const m of page) {
      const index = next++;
      if (same(m.sender, k.me)) {
        passed = { index, seq, epoch: 0 };
        continue;
      }
      // Not the next one of theirs: the host does not show the conversation as it is.
      if (!same(m.sender, peer) || m.seq !== seq + 1) {
        await settle();
        return 'stopped';
      }
      let epoch = 0;
      let pub = k.pub;
      let letter: Letter | null = null;
      try {
        epoch = messageEpoch(m.envelope);
        if (!epochs.has(epoch)) epochs.set(epoch, await epochOf(k, conv, pin, epoch));
        const found = epochs.get(epoch) ?? null;
        if (found === 'other-key') {
          passed = { index, seq: ++seq, epoch };
          continue;
        }
        if (found) {
          pub = found.pub;
          letter = unpackLetter(openMessage(place, found.open, peer, m.seq, m.envelope));
        } else {
          // Under another key than the pinned one: it waits for the answer to the warning.
          const card = await theirCard();
          if (!usableKey(card) || keyChanged(pin.keyRecord, card.keyRecord)) {
            await settle();
            return 'stopped';
          }
        }
      } catch (err) {
        if (!(err instanceof MessageError)) throw err;
        if (err.code === 'newer-app') {
          newer.set(contract, index);
          await settle();
          return 'stopped';
        }
      }
      if (letter && !sameBytes(letter.tag, tagOf(k.identity))) {
        // The card shows this device, yet they were told of another.
        // Not on the word of someone blocked: it would have the reader start again, which forgets the block.
        if (m.at > (s.device?.since ?? 0) + SWITCH_GRACE_MS && !isBlocked(parseNotes(s.notes), peer)) await alarm(k.me);
        passed = { index, seq: ++seq, epoch };
        continue;
      }
      const slot = { index, seq: ++seq, epoch, hash: hashOf(m.envelope), letter, pub };
      try {
        await updateState(k.me, (d, add) => {
          if (passed) moveOn(d, thread, passed);
          takeSlot(olm, d, add, place, slot, m.at);
        });
      } catch (err) {
        if (!(err instanceof MessageError) || err.code !== 'newer-app') throw err;
        newer.set(contract, index);
        await settle();
        return 'stopped';
      }
      passed = null;
    }
  }
  await settle();
  return 'end';
}

const alarm = (me: string) =>
  updateState(me, (d) => {
    d.alarm ??= { at: Date.now() };
  });

/** The conversations shown, taken in. True: every one that is not stopped was read to its end. */
async function readAll(k: On, held: Map<string, boolean>, only?: string): Promise<boolean> {
  let whole = true;
  const s = await loadState(k.me);
  for (const peer of only ? [only] : peersOf(s)) {
    const { conv, aside } = current(k.me, s, held, peer);
    if (!conv || aside) continue;
    try {
      if ((await readIn(k, conv, !!only)) === 'more') {
        whole = false;
        changed();
      }
      stuck.delete(conv.contract);
    } catch (err) {
      whole = false;
      // Their node away is said elsewhere; this is about this browser.
      if (!isAway(err)) stuck.add(conv.contract);
    }
  }
  return whole;
}

// ─── This device ────────────────────────────────────────────────────────────

const FALLBACK_DAYS = 7;

/** Puts this device's record on the card, as the version that comes next there. */
async function putRecord(k: { me: string; mine: PersonKeys }, cardId: string, version: number, put: (next: number, record: string) => Promise<unknown>) {
  const s = await updateState(k.me, (d) => {
    if (d.device) Object.assign(d.device, { version, pending: true });
  });
  if (!s.device) throw coded('This browser holds no device', 'not-found');
  await put(version, toHex(recordOf(k.me, s.device, k.mine)));
  await updateState(k.me, (d) => {
    if (d.device?.version === version) d.device.pending = false;
  });
  return cardId;
}

const quietRecord = (cardId: string) => (next: number, deviceRecord: string) =>
  write(cardId, 'set_device', { next, deviceRecord }, { quiet: true });

/**
 * Keeps the card and this device in step, and makes a new fallback key each week.
 * `whole`: everything waiting was read, so nothing made with the key before the
 * last one is still to be opened.
 */
async function tendDevice(k: On, whole: boolean): Promise<void> {
  const { device } = await loadState(k.me);
  if (!device) return;
  const ours = sameBytes(k.seen.bytes, recordOf(k.me, device, k.mine));
  if (k.seen.version > device.version || (k.seen.version === device.version && !ours)) {
    // This device's name at a number it did not write: someone with the code did.
    await alarm(k.me);
    await putRecord(k, k.card.id, k.seen.version + 1, quietRecord(k.card.id));
  } else if (device.pending && ours) {
    await updateState(k.me, (d) => {
      if (d.device) d.device.pending = false;
    });
  } else if (device.pending) {
    await putRecord(k, k.card.id, device.version, quietRecord(k.card.id));
  } else if (whole && ours && Date.now() - device.madeAt > FALLBACK_DAYS * 86_400_000) {
    const olm = await loadOlm();
    const { device: next } = await updateState(k.me, (d) => renewFallback(olm, d, Date.now()));
    if (next) await putRecord(k, k.card.id, next.version, quietRecord(k.card.id));
  }
}

// ─── A look at everything ───────────────────────────────────────────────────

/**
 * Both wrote first and they are the one to accept: the reader's own request goes
 * to their inbox again, once a session, in case theirs lost it (a full or new inbox).
 */
async function nudge(k: On, s: DeviceState, asked: Asked): Promise<void> {
  const request = s.requests[low(asked.from)] as Request | undefined;
  const key = `${asked.from} ${request?.thread}`;
  if (!request?.delivered || nudged.has(key) || (await requestText(k, asked)) === null) return;
  const card = await cardOf(asked.from);
  if (!usableKey(card) || keyChanged(s.pins[low(asked.from)]?.keyRecord, card.keyRecord)) return;
  await introduce(asked.from, card.inbox, request.data);
  nudged.add(key);
}

/** What waits for this person, taken in. `only`: what concerns that one person. */
async function takeIn(me: string, only?: string): Promise<void> {
  const k = await look(me);
  if (k.status !== 'on') return;
  let news = false;
  let whole = true;
  if (!only) news = await syncNotes(k).catch(() => false);
  const left = (await inbox(k)).filter((l) => !only || same(l.from, only));
  for (const l of left) {
    if (l.intro.kind !== 'pointer') continue;
    // One that cannot be taken now is tried again at the next look.
    news = (await takePointer(k, l).catch(() => false)) || news;
  }
  const held = await heldConversations();
  news = (await discover(k, held)) || news;
  for (const asked of requestsIn(left)) {
    try {
      const s = await loadState(me);
      const { action, convs } = await judge(k, s, held, asked);
      if (action === 'accept-now') {
        const request = s.requests[low(asked.from)];
        if ((await requestText(k, asked)) === null) continue;
        await acceptAsked(k, asked, { text: request.text, at: request.at });
        news = true;
      } else if (action === 'show') {
        // Opened now, while this device holds the key it was made for.
        await requestText(k, asked);
      } else if (action === 'wait') {
        await nudge(k, s, asked);
      } else if (action === 'resend-pointer') {
        const conv = pickConversation(convs.filter((c) => c.hosted));
        if (!conv) continue;
        const thread = s.threads[conv.thread];
        if (asked.serial <= (thread.answered ?? 0)) continue;
        // Accepted on another device, and they have written since: they have the address.
        if (thread.answered === undefined && (await convState(conv.contract)).peerCount > 1) {
          await updateState(me, (d) => {
            d.threads[conv.thread].answered = asked.serial;
          });
          continue;
        }
        const card = await cardOf(asked.from);
        if (usableKey(card)) await sendPointer(k, asked.from, card, conv.thread, conv.contract, asked.serial);
      }
    } catch {
      // Their node away, or a bad entry: the rest goes on.
      whole = false;
    }
  }
  whole = (await readAll(k, held, only)) && whole;
  if (!only) {
    const waiting = new Set(requestsIn(left).map((l) => hashOf(l.intro.envelope)));
    if (Object.keys((await loadState(me)).asked).some((hash) => !waiting.has(hash))) {
      await updateState(me, (d) => {
        for (const hash of Object.keys(d.asked)) if (!waiting.has(hash)) delete d.asked[hash];
      });
    }
    // Neither holds up what was read.
    await tendDevice(k, whole).catch(() => undefined);
    news = (await tendCopy(k).catch(() => false)) || news;
  }
  if (news) changed();
}

/** A request that did not reach its inbox. Safe to repeat: an inbox keeps one per sender. */
async function deliverRequest(me: string, peer: string): Promise<void> {
  const s = await loadState(me);
  const request = s.requests[low(peer)] as Request | undefined;
  if (!request || request.delivered || isBlocked(parseNotes(s.notes), peer)) return;
  const card = await cardOf(peer);
  // A changed key waits for the warning.
  if (!usableKey(card) || keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord)) return;
  await introduce(peer, card.inbox, request.data);
  await updateState(me, (d) => {
    if (d.requests[low(peer)]) d.requests[low(peer)].delivered = true;
  });
  changed();
}

/**
 * A request in someone's inbox was sealed for the device they had then. Where
 * that has changed, or the key it was made with is about to go, it is made again
 * and left once more: looked at once a session.
 */
async function renewRequest(me: string, peer: string): Promise<void> {
  const s = await loadState(me);
  const request = s.requests[low(peer)];
  if (!request?.delivered || renewed.has(low(peer)) || isBlocked(parseNotes(s.notes), peer)) return;
  const card = await cardOf(peer);
  renewed.add(low(peer));
  if (!usableKey(card) || keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord)) return;
  const pub = parseKeyRecord(card.keyRecord);
  const now = laterRecord(deviceOf(s, peer, pub), readDeviceRecord(card.device, peer, pub));
  if (!now || (toHex(now.identity) === request.to && now.version < request.toVersion + 2)) return;
  await makeRequest(await on(me), peer, card, request.thread, request.text, request.at);
  await deliverRequest(me, peer);
}

// A write the contract refuses is recorded too, and its event starts another
// look: what just failed is left alone for a while, unless the person asks.
const RETRY_AFTER_MS = 30_000;
const failedAt = new Map<string, number>();

/** Whether their server answers. Asked before a send takes the lock: a silent one must not hold up what goes to others. */
const answers = (peer: string): Promise<boolean> => cardOf(peer).then(() => true, () => false);
const asking = new Set<string>();

/** Whom something waits for: since when, and how many looks in a row it stayed. */
const waitsFor = new Map<string, { at: number; times: number }>();
let nextLook: ReturnType<typeof setTimeout> | undefined;

/** Nothing tells the app that a server is back: what waits is looked at again after a while, then less often. */
function lookLater(peer: string): void {
  const before = waitsFor.get(peer);
  if (before && restOf(before, RETRY_AFTER_MS) > 0) return;
  waitsFor.set(peer, { at: Date.now(), times: (before?.times ?? 0) + 1 });
  clearTimeout(nextLook);
  nextLook = setTimeout(changed, Math.min(...[...waitsFor.values()].map((w) => restOf(w, RETRY_AFTER_MS)).filter((ms) => ms > 0)) + 50);
  // Nothing but this waits for it, where a test runs without a page.
  (nextLook as { unref?: () => void }).unref?.();
}

/** Sends what waits, in the background: a node that is away must not hold up a screen. */
function sendWaiting(me: string): void {
  void (async () => {
    if ((await look(me)).status !== 'on') return;
    const s = await loadState(me);
    const notes = parseNotes(s.notes);
    const requests = Object.keys(s.requests).filter((peer) => !isBlocked(notes, peer) && (!s.requests[peer].delivered || !renewed.has(low(peer))));
    const waiting = s.outbox.map((o) => low(o.peer)).filter((peer) => !isBlocked(notes, peer) && Date.now() - (failedAt.get(peer) ?? 0) >= RETRY_AFTER_MS);
    await Promise.all([...new Set([...requests.map(low), ...waiting])].map(async (peer) => {
      if (asking.has(peer)) return;
      asking.add(peer);
      const there = await answers(checksum(peer)).finally(() => asking.delete(peer));
      if (there) await exclusive(me, async () => {
        await deliverRequest(me, checksum(peer)).catch(() => undefined);
        await renewRequest(me, checksum(peer)).catch(() => undefined);
        if (Date.now() - (failedAt.get(peer) ?? 0) >= RETRY_AFTER_MS) await flush(me, checksum(peer));
      }).catch(() => undefined);
    }));
    const now = await loadState(me);
    const still = new Set([...Object.keys(now.requests).filter((peer) => !now.requests[peer].delivered), ...now.outbox.map((o) => low(o.peer))]
      .filter((peer) => !isBlocked(notes, peer)));
    for (const peer of waitsFor.keys()) if (!still.has(peer)) waitsFor.delete(peer);
    for (const peer of still) lookLater(peer);
  })().catch(() => undefined);
}

/** Asks the servers of other people's conversations, all at once and before the lock is taken: the look then finds the answers. */
async function askServers(me: string): Promise<void> {
  const s = await loadState(me);
  if (!s.root || !s.device) return;
  const notes = parseNotes(s.notes);
  const threads = Object.entries(s.threads);
  const wanted: string[] = [];
  for (const [contract, hosted] of await heldConversations()) {
    if (hosted || rejected.has(contract)) continue;
    const known = threads.find(([, t]) => t.contract === contract);
    if (known) keptBy.set(contract, known[1].peer);
    if (!known || !isPaused(notes, known[0])) wanted.push(contract);
  }
  for (let i = 0; i < wanted.length; i += 10) {
    await Promise.all(wanted.slice(i, i + 10).map((contract) => convState(contract).catch(() => null)));
  }
}

let queued: Promise<void> | null = null;
/** One look for all who ask at once. */
function takeInAll(me: string): Promise<void> {
  queued ??= askServers(me).catch(() => undefined).then(() => exclusive(me, async () => {
    queued = null;
    await takeIn(me);
  })).then(() => sendWaiting(me)).catch((err) => {
    queued = null;
    throw err;
  });
  return queued;
}

// ─── Sending ────────────────────────────────────────────────────────────────

/** After a timeout: whether the sealed text is in the contract after all. The outer layer may have been made again, the inside never is. */
async function isStored(k: On, conv: Conv, pin: Pin | undefined, total: number, sealed: SealedBody): Promise<boolean> {
  for (let end = total; end > 0; end -= PAGE) {
    const mine = (await messages(conv.contract, Math.max(0, end - PAGE), end)).filter((m) => same(m.sender, k.me));
    const at = mine.find((m) => m.seq === sealed.seq);
    if (at) {
      try {
        const epoch = await epochOf(k, conv, pin, messageEpoch(at.envelope));
        if (!epoch || epoch === 'other-key') return false;
        const place = { thread: conv.thread, me: k.me, peer: conv.peer };
        return sameBytes(unpackLetter(openMessage(place, epoch.open, k.me, at.seq, at.envelope)).body, fromHex(sealed.body));
      } catch (err) {
        if (err instanceof MessageError) return false;
        throw err;
      }
    }
    if (mine.some((m) => m.seq < sealed.seq)) return false;
  }
  return false;
}

/** Puts one waiting message into the conversation. False: it stays waiting. */
async function deliver(k: On, conv: Conv, item: DeviceState['outbox'][number], theirs: PublicKeys): Promise<boolean> {
  const place = { thread: conv.thread, me: k.me, peer: conv.peer };
  const sentAt = Math.floor(item.at / 1000);
  const olm = await loadOlm();
  const done = async (seq: number, epoch: number): Promise<true> => {
    await updateState(k.me, (d, add) => {
      // Also when it was deleted here while it was on its way: it is in the conversation.
      add({ thread: conv.thread, mine: true, seq, sentAt, text: item.text });
      d.outbox = d.outbox.filter((o) => o.id !== item.id);
      const t = d.threads[conv.thread];
      if (!t) return;
      t.ownSeq = Math.max(t.ownSeq, seq);
      t.epoch = Math.max(t.epoch, epoch);
    });
    changed();
    return true;
  };
  let unreachable = false;
  for (let tries = 0; tries < 3; tries++) {
    let s = await loadState(k.me);
    const thread = s.threads[conv.thread];
    const pin = s.pins[low(conv.peer)] as Pin | undefined;
    const st = await convState(conv.contract, true);
    // A host that shows fewer epochs than were seen is not written to.
    if (!thread || st.epoch < thread.epoch) return false;
    const count = conv.hosted ? st.hostCount : st.peerCount;
    let sealed = s.outbox.find((o) => o.id === item.id)?.sealed;
    // After a timeout the message may be there already.
    if (sealed && count >= sealed.seq && (await isStored(k, conv, pin, st.total, sealed))) return done(sealed.seq, st.epoch);
    if (unreachable) return false;
    const to = deviceOf(s, conv.peer, theirs);
    if (!to) return false;
    const seq = count + 1;
    if (!sealed || sealed.seq !== seq || sealed.to !== toHex(to.identity)) {
      s = await updateState(k.me, (d) => {
        const waiting = d.outbox.find((o) => o.id === item.id);
        const t = d.threads[conv.thread];
        if (!waiting || !t) return;
        // Another tab was first, where the browser has no locks.
        if (waiting.sealed?.seq === seq && waiting.sealed.to === toHex(to.identity)) return;
        // The contract holds messages of the reader that this device did not send.
        const behind = count > t.ownSeq;
        waiting.sealed = sealText(olm, d, place, { seq, sentAt, got: t.fetched, text: item.text }, to, behind);
        t.ownSeq = Math.max(t.ownSeq, count);
      });
      sealed = s.outbox.find((o) => o.id === item.id)?.sealed;
      // Dropped meanwhile.
      if (!sealed) return true;
    }
    try {
      const found = await epochOf(k, conv, pin, st.epoch).catch(() => null);
      let epoch = found && found !== 'other-key' ? found.open : null;
      if (!epoch || !same(epoch.keyIds.peer, toHex(theirs.keyId))) {
        const made = await createEpoch(place, st.epoch + 1, k.mine, theirs);
        const record = encodeEpoch(made.record);
        await atHost(conv.contract, () => write(conv.contract, 'new_epoch', { n: st.epoch + 1, record }, { quiet: true }), WRITE_WITHIN_MS);
        epoch = made.open;
      }
      const envelope = toHex(sealMessage(place, epoch, seq, wrap(k, s.device, sealed)));
      await atHost(conv.contract, () => write(conv.contract, 'send', { seq, envelope }, { quiet: true }), WRITE_WITHIN_MS);
      return done(seq, epoch.epoch);
    } catch (err) {
      // Refused (another device or epoch was first): read again. Away: one more look, then it waits.
      unreachable = errorCode(err) !== 'refused';
    }
  }
  return false;
}

/** What Olm sealed, with what the other device needs to open it. */
function wrap(k: On, device: Device | null, sealed: SealedBody): Uint8Array {
  if (!device) throw coded('This browser holds no device', 'not-found');
  return packLetter(fromHex(sealed.to), sealed.kind, recordOf(k.me, device, k.mine), fromHex(sealed.body), sealed.plainLength);
}

/** The waiting messages to one person, in order, until one does not go. */
async function flush(me: string, peer: string): Promise<void> {
  for (;;) {
    const s = await loadState(me);
    const item = s.outbox.find((o) => same(o.peer, peer));
    if (!item || isBlocked(parseNotes(s.notes), peer)) return;
    const { conv, aside } = current(me, s, await heldConversations(), peer);
    if (!conv || aside) return;
    const k = await on(me);
    // Before each send: the key on their card.
    const card = await cardOf(peer);
    if (!usableKey(card) || keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord)) return;
    await updateState(me, (d) => noteCard(d, peer, card));
    if (!(await deliver(k, conv, item, parseKeyRecord(card.keyRecord)))) {
      failedAt.set(low(peer), Date.now());
      return;
    }
  }
}

/** A send the person asked for: the screen shows it going, then how it went. */
function flushShown(me: string, peer: string): Promise<void> {
  sending.set(low(peer), (sending.get(low(peer)) ?? 0) + 1);
  changed();
  return answers(peer)
    .then((there) => (there ? exclusive(me, async () => {
      await deliverRequest(me, peer).catch(() => undefined);
      await flush(me, peer);
    }) : undefined))
    .catch(() => undefined)
    .finally(() => {
      const left = (sending.get(low(peer)) ?? 1) - 1;
      if (left > 0) sending.set(low(peer), left);
      else sending.delete(low(peer));
      changed();
    });
}

// ─── Turning on and off ─────────────────────────────────────────────────────

/**
 * Sign-in already trusts the app with the three contracts, so turning on asks
 * nothing. Where the node refuses a step for want of that trust (a source left
 * out then), it is asked for once, and the step goes again, on the node's page
 * if it still has to.
 */
async function trusted<T>(step: (quiet: boolean) => Promise<T>): Promise<T> {
  try {
    return await step(true);
  } catch (err) {
    if (!needsTrust(err)) throw err;
    await trustSources(PEOPLE_SOURCES);
    return step(false);
  }
}

/** Whether a copy is kept is the person's choice, made with the code in front of them. */
export interface TurningOn {
  code: string;
  finish: (choice: { copy: boolean }) => Promise<void>;
}

async function publish(me: string, cardId: string, keys: PersonKeys, inboxId: string, profile: string): Promise<void> {
  const next = (await deviceOnCard(cardId)).version + 1;
  await putRecord({ me, mine: keys }, cardId, next, (n, deviceRecord) =>
    trusted((quiet) => write(cardId, 'set_messages', { record: toHex(keys.record), box: inboxId, next: n, deviceRecord }, { quiet })));
  await setProfileMarker(profile, cardId);
  await updateState(me, (d) => {
    d.unpublished = null;
  });
  if (currentAgent() !== me) throw coded('Signed out', 'signed-out');
}

async function deviceOnCard(cardId: string): Promise<{ version: number; since: number }> {
  const [version, since] = tuple(await read(cardId, 'get_device'), ['current', 'since']);
  return { version: num(version), since: num(since) * 1000 };
}

/** The copy as the person chose it. The choice is kept until it is carried out: messages are on either way. */
async function choose(k: On, copy: boolean, step: typeof trusted): Promise<void> {
  const owner = ownerOf(k.me, k.root, k.pub);
  if (copy) await startCopy(owner, step);
  // Turned on again with the code of before, and this time without one.
  else await stopCopy(owner, step);
  await updateState(k.me, (d) => {
    d.wantCopy = null;
  });
}

/** What is left to do about the copy: read it, start or stop it as chosen, add what is new. True: words came back. */
async function tendCopy(k: On, step: typeof trusted = (go) => go(true)): Promise<boolean> {
  const owner = ownerOf(k.me, k.root, k.pub);
  const { toRestore, wantCopy } = await loadState(k.me);
  try {
    if (toRestore) await restoreCopy(owner);
    if (wantCopy !== null) await choose(k, wantCopy, step);
    await saveCopy(owner);
    copyWaits = false;
  } catch (err) {
    copyWaits = true;
    throw err;
  }
  return toRestore;
}

/** After messages were turned on, from the same click. What fails here is tried again at each look. */
async function settle(me: string): Promise<void> {
  const k = await look(me);
  if (k.status !== 'on') return;
  await syncNotes(k).catch(() => false);
  await tendCopy(k, trusted).catch(() => false);
}

const newInbox = (): Promise<string> => trusted((quiet) => deploy({ ...INBOX, name: 'Inbox', args: {}, quiet }));
const theCard = (): Promise<string> => trusted((quiet) => ensureCard({ quiet }));

/** The code to save, and the step that turns messages on: call `finish` from the click on Continue. */
export async function turnOn(): Promise<TurningOn> {
  const me = session();
  // A key this browser already has (messages turned off before) is used again, with its code.
  const held = (await loadState(me)).root;
  // With no key here there may be conversations from an older one, in which nothing could be opened: they are set aside, as there.
  if (!held) return startAgain();
  const root = fromHex(held);
  return {
    code: formatRecoveryCode(root),
    finish: async ({ copy }) => {
      const profile = await findOwnProfileId();
      if (!profile) throw coded('Set up your profile first', 'not-found');
      const olm = await loadOlm();
      await exclusive(me, async () => {
        const cardId = await theCard();
        const inboxId = await newInbox();
        const keys = await personKeys(root);
        const device = newDevice(olm, Date.now());
        const held = await heldConversations();
        // Kept before it is published: a published key with no root here would be lost.
        await updateState(me, (d) => {
          const known = new Set(Object.values(d.threads).map((t) => t.contract));
          d.root = toHex(root);
          d.device ??= device;
          d.device.since = Date.now();
          // Another device may have written to the copy, or used another key, since they were turned off here.
          Object.assign(d, { wantCopy: copy, toRestore: true, olderHeld: [...held].filter(([c, hosted]) => !hosted && !known.has(c)).map(([c]) => c) });
        });
        await publish(me, cardId, keys, inboxId, profile);
        await settle(me);
      });
      changed();
    },
  };
}

/**
 * Opens messages in this browser with the saved code, from a click. It becomes
 * the one device that reads them; what another device had comes back only from a
 * copy. Throws `bad-code` when the code is not this person's. A new code that was
 * cut off before it reached the card (`unpublished`) gets there now.
 */
export async function openWithCode(code: string): Promise<void> {
  const me = session();
  const root = parseRecoveryCode(code);
  const card = await myCard();
  const keys = await personKeys(root);
  if (!card?.keyRecord) throw new MessageError('bad-code');
  if (!same(card.keyRecord, toHex(keys.record))) {
    const { root: held, unpublished } = await loadState(me);
    // Only over the key it was made to replace: an older code never comes back this way.
    if (held !== toHex(root) || unpublished === null || !same(unpublished, card.keyRecord)) throw new MessageError('bad-code');
    const profile = await findOwnProfileId();
    if (!profile) throw coded('Set up your profile first', 'not-found');
    await exclusive(me, async () => {
      await publish(me, card.id, keys, card.inbox || (await newInbox()), profile);
      await settle(me);
    });
    changed();
    await takeInAll(me).catch(() => undefined);
    return;
  }
  const olm = await loadOlm();
  await exclusive(me, async () => {
    const device = newDevice(olm, Date.now());
    await updateState(me, (d) => {
      d.toRestore = true;
      if (d.root === toHex(root) && d.device) return;
      // A copy goes with its key: one made under another could never be opened with this code.
      if (d.root !== toHex(root)) d.copy = emptyState().copy;
      Object.assign(d, { root: toHex(root), device, peers: {}, asked: {}, alarm: null, wantCopy: null, unpublished: null, olderHeld: [] });
      for (const waiting of d.outbox) delete waiting.sealed;
    });
    // Not read now: at the next look (tendCopy).
    await restoreCopy(ownerOf(me, toHex(root), parseKeyRecord(keys.record))).catch(() => undefined);
    await readHere(me, card.id, keys);
  });
  changed();
  await takeInAll(me).catch(() => undefined);
}

/** Makes this browser the device that reads, whichever one the card names. */
async function readHere(me: string, cardId: string, keys: PersonKeys): Promise<void> {
  await updateState(me, (d) => {
    if (d.device) d.device.since = Date.now();
    d.alarm = null;
  });
  const next = (await deviceOnCard(cardId)).version + 1;
  await putRecord({ me, mine: keys }, cardId, next, (n, deviceRecord) =>
    trusted((quiet) => write(cardId, 'set_device', { next: n, deviceRecord }, { quiet })));
}

/** From a click, where another device reads this person's messages: from now on this one does. */
export async function openHere(): Promise<void> {
  const me = session();
  await exclusive(me, async () => {
    const card = await myCard();
    const { root } = await loadState(me);
    if (!card || !root) throw coded('This browser holds no key', 'not-found');
    const { mine, pub } = await keysFor(root);
    // What the other device put in the copy meanwhile. Taking over does not wait for it: the next look reads it then.
    await updateState(me, (d) => {
      d.toRestore = true;
    });
    await restoreCopy(ownerOf(me, root, pub)).catch(() => undefined);
    await readHere(me, card.id, mine);
  });
  changed();
  await takeInAll(me).catch(() => undefined);
}

/** What the Messages page says about devices and the copy. */
export async function deviceNotice(): Promise<DeviceNotice> {
  const none: DeviceNotice = { elsewhereSince: null, alarm: false, restored: null, copy: 'none', copyWaits: false };
  if (!enabled() || !currentAgent()) return none;
  const me = session();
  const s = await loadState(me);
  const k = await look(me);
  const since = k.status === 'elsewhere' && k.card ? (await deviceOnCard(k.card.id)).since : 0;
  return {
    elsewhereSince: since || null, alarm: !!s.alarm, restored: s.restored,
    copy: s.copy.contract ? 'on' : s.copy.index > 0 ? 'stopped' : 'none',
    copyWaits: (copyWaits && s.toRestore) || (s.wantCopy !== null && s.wantCopy !== !!s.copy.contract),
  };
}

/** The reader has seen the notices: the alarm (it was them) and what came back. */
export async function dismissNotices(): Promise<void> {
  await updateState(session(), (d) => {
    // Raised again only by what comes after now.
    if (d.alarm && d.device) d.device.since = Date.now();
    d.alarm = null;
    d.restored = null;
  });
  changed();
}

/** From a click: starts or stops the copy. What is in it stays in the node's records. */
export async function setCopy(copy: boolean): Promise<void> {
  const me = session();
  await exclusive(me, async () => {
    const k = await on(me);
    // The wish stays if this fails half way: the next look carries it out.
    await updateState(me, (d) => {
      d.wantCopy = copy;
    });
    await choose(k, copy, trusted);
    await tendCopy(k, trusted).catch(() => false);
  });
  changed();
}

/** A new key, for someone who lost their code or has none here. Call `finish` from the click on Continue. */
export async function startAgain(): Promise<TurningOn> {
  const me = session();
  const root = newRecoveryRoot();
  return {
    code: formatRecoveryCode(root),
    finish: async ({ copy }) => {
      const profile = await findOwnProfileId();
      if (!profile) throw coded('Set up your profile first', 'not-found');
      const olm = await loadOlm();
      await exclusive(me, async () => {
        const cardId = await theCard();
        const card = await myCard();
        const inboxId = card?.inbox || (await newInbox());
        const keys = await personKeys(root);
        // Every conversation held is set aside: the block list went with the old key.
        const before = await loadState(me);
        const paused = await Promise.all([...(await heldConversations()).keys()].map(async (contract) => {
          const known = Object.entries(before.threads).find(([, t]) => t.contract === contract)?.[0];
          // Its server away, maybe for good: the contract is noted, and `discover` sets the thread aside once it can be read.
          return known ?? (await convState(contract).then((st) => st.thread, () => contract));
        }));
        const version = num(tuple(await read(cardId, 'get_notes'), ['current', 'sealedNotes'])[0]);
        const device = newDevice(olm, Date.now());
        await updateState(me, (d) => {
          // The words this browser holds stay: they are this person's, whatever the key.
          Object.assign(d, {
            ...emptyState(), root: toHex(root), device, notesVersion: version, rows: d.rows,
            notes: JSON.stringify({ ...emptyNotes(), paused }),
            // Whose keys were accepted stays: a changed one still waits for the reader's word.
            pins: d.pins, names: d.names, wantCopy: copy, unpublished: card?.keyRecord ?? '',
          });
        });
        forget();
        await publish(me, cardId, keys, inboxId, profile);
        // A new one is open.
        if (card?.inbox) await write(inboxId, 'set_open', { on: true }, { quiet: true }).catch(() => undefined);
        await settle(me);
      });
      changed();
    },
  };
}

/** From a click: takes the key off the card and closes the inbox. What this browser holds stays, for when they are turned on again. */
export async function turnOff(): Promise<void> {
  const me = session();
  const card = await myCard();
  if (!card) return;
  const next = (await deviceOnCard(card.id)).version + 1;
  await write(card.id, 'set_messages', { record: '0x', box: '', next, deviceRecord: '0x' });
  if (card.inbox) await write(card.inbox, 'set_open', { on: false }, { quiet: true }).catch(() => undefined);
  if (currentAgent() === me) changed();
}

export async function showCode(): Promise<string> {
  const { root } = await loadState(session());
  if (!root) throw coded('This browser holds no code', 'not-found');
  return formatRecoveryCode(fromHex(root));
}

export async function forgetHere(): Promise<void> {
  const me = session();
  await forgetState(me);
  // Again once what was under way is done: it may have written its words back.
  await exclusive(me, () => forgetState(me));
  forget();
  changed();
}

// ─── What the screens list ──────────────────────────────────────────────────

export async function listRequests(): Promise<MessageRequest[]> {
  if (!enabled() || !currentAgent()) return [];
  const me = session();
  await takeInAll(me);
  const k = await look(me);
  if (k.status !== 'on') return [];
  const s = await loadState(me);
  const held = await heldConversations();
  const notes = parseNotes(s.notes);
  const out = new Map<string, MessageRequest>();
  for (const asked of requestsIn(await inbox(k))) {
    // Not known now whether it may show: it does not, and is looked at again.
    const judged = await judge(k, s, held, asked).catch(() => null);
    if (judged?.action !== 'show') continue;
    const found = await requestText(k, asked);
    if (found) out.set(low(asked.from), { from: asked.from, thread: asked.intro.thread, ...found, community: judged.community, reopened: false });
  }
  // Conversations set aside by starting again come back as requests, without their words.
  for (const peer of peersOf(s)) {
    const { conv, aside } = current(me, s, held, peer);
    if (!conv || !aside || out.has(low(peer)) || isBlocked(notes, peer) || isDeclined(notes, conv.thread)) continue;
    const community = sharedCommunity((await communities()).list, me, peer);
    out.set(low(peer), { from: checksum(peer), thread: conv.thread, text: '', at: 0, community, reopened: true });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** The first message's time (rules.messageAt): the sender's own is inside it. */
async function firstAt(k: On, conv: Conv, m: Msg): Promise<number> {
  const [row] = await readRows(k.me, conv.thread, same(m.sender, k.me), m.seq, m.seq);
  return row ? messageAt(m.at, row.sentAt, true) : m.at;
}

/** When the newest message the reader is shown was sent. */
async function lastAt(k: On, conv: Conv, notes: Notes, total: number): Promise<number> {
  const writes = writesSeen(conv.contract);
  const blocks = JSON.stringify(notes.blocked.filter((b) => same(b.agent, conv.peer)));
  const held = lastTimes.get(conv.contract);
  if (held?.writes === writes && held.blocks === blocks) return held.at;
  let at = 0;
  // Twenty pages back at most: past that there is only what a block hides.
  for (let end = total; end > 0 && end > total - 20 * PAGE; end -= PAGE) {
    const from = Math.max(0, end - PAGE);
    const page = (await messages(conv.contract, from, end)).map((m, i) => ({ ...m, i, mine: same(m.sender, k.me) }));
    const last = lastShown(notes, conv.peer, page);
    if (!last) continue;
    at = from === 0 && last.i === 0 ? await firstAt(k, conv, last) : last.at;
    break;
  }
  lastTimes.set(conv.contract, { writes, blocks, at });
  return at;
}

/** The contract takes no more a side. */
const MOST = 20_000;

/** The newest `limit` messages of a conversation as this browser keeps them, for when the contract cannot be read. */
async function kept(
  me: string, thread: string, t: DeviceState['threads'][string], limit: number,
): Promise<{ lines: Kept[]; more: boolean }> {
  const from = { mine: Math.max(1, t.ownSeq - limit + 1), theirs: Math.max(1, t.fetched - limit + 1) };
  const lines = keptLines(
    await readRows(me, thread, true, from.mine, MOST),
    await readRows(me, thread, false, from.theirs, MOST),
    Date.now(),
  );
  return { lines: lines.slice(-limit), more: lines.length > limit || from.mine > 1 || from.theirs > 1 };
}

/** `ask`: whether the servers are asked; without, from this browser's store alone. */
async function summaries(me: string, k: On, ask: boolean): Promise<ConversationSummary[]> {
  const s = await loadState(me);
  const held = await heldConversations();
  const notes = parseNotes(s.notes);
  const out: ConversationSummary[] = [];
  for (const peer of peersOf(s)) {
    const { conv, aside } = current(me, s, held, peer);
    if (!conv || aside) continue;
    const t = s.threads[conv.thread];
    let theirs = t.fetched;
    let at: number | undefined;
    // Of someone blocked nothing is asked for the list: how far back it looks would tell them.
    if (ask && !isBlocked(notes, peer)) try {
      const st = await convState(conv.contract);
      theirs = conv.hosted ? st.peerCount : st.hostCount;
      at = await lastAt(k, conv, notes, st.total);
    } catch {
      // Their node is away: the conversation is listed all the same, with what is kept here.
    }
    at ??= lastShown(notes, peer, (await kept(me, conv.thread, t, PAGE)).lines)?.at ?? 0;
    at = Math.max(at, ...s.outbox.filter((o) => same(o.peer, peer)).map((o) => o.at));
    const blocked = isBlocked(notes, peer);
    const unread = blocked ? 0 : unreadCount(notes, peer, t.read, theirs);
    out.push({ peer: checksum(peer), thread: conv.thread, unread, lastAt: at, blocked });
  }
  return out.sort((a, b) => b.lastAt - a.lastAt);
}

export async function listConversations(): Promise<ConversationSummary[]> {
  if (!enabled() || !currentAgent()) return [];
  const me = session();
  await takeInAll(me);
  const k = await look(me);
  return k.status === 'on' ? summaries(me, k, true) : [];
}

/** The conversations as this browser knows them, at once: for while the servers are asked. */
export async function peekConversations(): Promise<ConversationSummary[]> {
  if (!enabled() || !currentAgent()) return [];
  const me = session();
  const k = await look(me);
  return k.status === 'on' ? summaries(me, k, false) : [];
}

/** The reader's own first messages that nobody answered yet, newest first. */
export async function listSent(): Promise<SentRequest[]> {
  if (!enabled() || !currentAgent()) return [];
  const { requests, notes } = await loadState(session());
  return Object.entries(requests)
    .filter(([to]) => !isBlocked(parseNotes(notes), to))
    .map(([to, { at, delivered }]) => ({ to: checksum(to), at, delivered }))
    .sort((a, b) => b.at - a.at);
}

/** The names people had when they were last read, by lower-case id. Encrypted in this browser with the rest. */
export async function knownNames(): Promise<Record<string, string>> {
  return enabled() && currentAgent() ? (await loadState(session())).names : {};
}

/** Notes the name of someone the reader writes with; of nobody else. */
export async function rememberName(peer: string, name: string): Promise<void> {
  if (!enabled() || !currentAgent()) return;
  const me = session();
  const key = low(peer);
  const s = await loadState(me);
  if (!name || s.names[key] === name || !(s.requests[key] || peersOf(s).some((p) => same(p, peer)))) return;
  await updateState(me, (d) => {
    d.names[key] = name;
  });
}

export async function listBlocked(): Promise<string[]> {
  if (!enabled() || !currentAgent()) return [];
  const notes = parseNotes((await loadState(session())).notes);
  return [...new Set(notes.blocked.filter((b) => b.until === undefined).map((b) => b.agent))]
    .filter((a) => /^0x[0-9a-f]{40}$/.test(a))
    .map((a) => checksum(a));
}

// ─── One person ─────────────────────────────────────────────────────────────

/** For what a screen can do without. */
const QUICK_MS = 2_000;
/** The key a person's card had when it was read last for a request that waits here: a slow answer still counts. */
const lateKeys = new Map<string, string>();

/** `again`: the reader is writing again, so a request old enough does not count. Gives the card it judged by. */
async function writable(me: string, peer: string, again = false): Promise<{ can: CanWrite; card: PersonCardView | null }> {
  const s = await loadState(me);
  const held = await heldConversations();
  const notes = parseNotes(s.notes);
  const { conv, aside } = current(me, s, held, peer);
  const k = await look(me);
  let theirRequest = false;
  // A community did not answer: "no community shared" would then be a guess.
  let unsure = false;
  if (k.status === 'on') {
    for (const asked of requestsIn(await inbox(k)).filter((a) => same(a.from, peer))) {
      const judged = await judge(k, s, held, asked).catch(() => null);
      if (judged) theirRequest = judged.action === 'show' && (await requestText(k, asked)) !== null;
      else unsure = true;
    }
  }
  const request = s.requests[low(peer)];
  const ownRequest = !!request && !(again && mayWriteAgain(request.at, Date.now()));
  let shared = true;
  if (!conv && !theirRequest && !ownRequest) {
    const { list: known, unread } = await communities();
    shared = sharedCommunity(known, me, peer) !== null;
    unsure ||= unread;
  }
  const facts: WriteFacts = {
    self: same(me, peer),
    blocked: isBlocked(notes, peer),
    conversation: !!conv,
    paused: aside,
    declined: !!conv && isDeclined(notes, conv.thread),
    theirRequest,
    ownRequest,
    undelivered: !!request && !request.delivered,
    shared,
    card: 'not-asked',
    keyChanged: false,
  };
  const known = judgeWrite(facts);
  if (known) return { can: known === 'no-shared-community' && unsure ? 'unreachable' : known, card: null };
  let card: PersonCardView | null = null;
  const pinned = s.pins[low(peer)]?.keyRecord;
  try {
    const asked = cardOf(peer);
    if (facts.undelivered && !again) void asked.then((late) => {
      const key = late?.keyRecord ?? '';
      if (key === (lateKeys.get(low(peer)) ?? '')) return;
      lateKeys.set(low(peer), key);
      // Came after the screen had its answer, and the reader must hear of it.
      if (keyChanged(pinned, key)) changed();
    }, () => undefined);
    // One that waits here only asks whether their key changed: without a quick answer it still waits.
    card = await (facts.undelivered && !again
      ? Promise.race([asked, new Promise<never>((_, reject) => setTimeout(() => reject(coded('No answer yet', 'unreachable')), QUICK_MS))])
      : asked);
    facts.card = usableKey(card) ? 'on' : 'off';
    facts.keyChanged = keyChanged(pinned, card?.keyRecord ?? '');
  } catch {
    facts.card = 'unreachable';
    const late = lateKeys.get(low(peer));
    if (late && facts.undelivered && !again) {
      facts.card = 'on';
      facts.keyChanged = keyChanged(pinned, late);
    }
  }
  return { can: judgeWrite(facts) ?? 'unreachable', card };
}

export async function canWriteTo(peer: string): Promise<CanWrite> {
  if (!enabled() || !currentAgent()) return 'not-on';
  const me = session();
  if (same(me, peer)) return 'self';
  askAgain(peer);
  const look = exclusive(me, () => takeIn(me, peer)).catch(() => undefined);
  const kept = (await loadState(me)).requests[low(peer)] as Request | undefined;
  // On its way to a server that may be away, which holds the lock: that it waits is known already.
  await (kept && !kept.delivered ? Promise.race([look, new Promise((done) => setTimeout(done, QUICK_MS))]) : look);
  return (await writable(me, peer)).can;
}

/** Makes a request with these words for the key and the device on their card, and keeps it to be delivered. */
async function makeRequest(k: On, peer: string, card: PersonCardView, thread: string, text: string, at: number): Promise<void> {
  const theirs = parseKeyRecord(card.keyRecord);
  const place = { thread, me: k.me, peer };
  const olm = await loadOlm();
  const epoch = await createEpoch(place, 1, k.mine, theirs);
  const epoch1 = encodeEpoch(epoch.record);
  const node = (await findPointer(peer))?.node ?? '';
  const sentAt = Math.floor(at / 1000);
  await updateState(k.me, (d, add) => {
    noteCard(d, peer, card);
    // In a session of its own: nothing counts requests, so nothing would show that this browser's data is older.
    const to = deviceOf(d, peer, theirs);
    if (!to) throw new MessageError('bad-key');
    const sealed = sealText(olm, d, place, { seq: 1, sentAt, got: 0, text }, to, true);
    const envelope = toHex(sealMessage(place, epoch.open, 1, wrap(k, d.device, sealed)));
    const old = d.requests[low(peer)];
    d.requests[low(peer)] = {
      thread, text, epoch1, envelope, inbox: card.inbox, at, delivered: false, node, to: sealed.to, toVersion: to.version,
      data: packRequest({ thread, keyRecord: toHex(k.mine.record), epoch1, envelope }),
      before: old && same(old.thread, thread) ? [formOf(old.epoch1, old.envelope), ...old.before].slice(0, 20) : [],
    };
    // It is the first message of the conversation, if there comes to be one.
    add({ thread, mine: true, seq: 1, sentAt, text });
  });
}

/** How long a screen waits to see a first message delivered: after that it says that it waits here. */
const KEPT_FOR_MS = 3_000;

/**
 * A first message, up to 500 characters. Safe to repeat until it is in their
 * inbox (retry). One unanswered for 7 days may be replaced by another.
 */
export async function sendRequest(peer: string, text: string): Promise<void> {
  const me = session();
  askAgain(peer);
  const words = text.trim();
  if (isBlank(words) || length(words) > MAX_REQUEST_CHARS) throw new MessageError('too-long');
  let stored = () => {};
  const isStored = new Promise<void>((done) => {
    stored = done;
  });
  const doing = exclusive(me, async () => {
    const k = await on(me);
    // Writing again: an answer that came meanwhile is taken in first.
    if ((await loadState(me)).requests[low(peer)]) await takeIn(me, peer).catch(() => undefined);
    const { can, card } = await writable(me, peer, true);
    if (can === 'key-changed') throw new MessageError('bad-key');
    if (can !== 'request' || !usableKey(card)) {
      throw coded('A request cannot be sent to them now', can === 'unreachable' ? 'unreachable' : 'refused');
    }
    const thread = toHex(crypto.getRandomValues(new Uint8Array(32)));
    await makeRequest(k, peer, card, thread, words, Date.now());
    changed();
    stored();
    await deliverRequest(me, peer).catch(() => undefined);
  });
  // Once it is kept here, the person need not wait for a server that may be away.
  await Promise.race([doing, isStored.then(() => new Promise((done) => setTimeout(done, KEPT_FOR_MS)))]);
}

export async function sentRequest(peer: string): Promise<{ text: string; at: number; delivered: boolean; canWriteAgain: boolean } | null> {
  if (!enabled() || !currentAgent()) return null;
  const request = (await loadState(session())).requests[low(peer)];
  if (!request) return null;
  const { text, at, delivered } = request;
  return { text, at, delivered, canWriteAgain: mayWriteAgain(at, Date.now()) };
}

export async function accept(peer: string): Promise<void> {
  const me = session();
  askAgain(peer);
  await exclusive(me, async () => {
    const k = await on(me);
    const s = await loadState(me);
    const held = await heldConversations();
    const { conv, aside } = current(me, s, held, peer);
    if (conv && aside) {
      await note(k, (n) => withResumed(n, conv.thread));
      return;
    }
    const asked = requestsIn(await inbox(k)).filter((a) => same(a.from, peer)).pop();
    const action = asked && (await judge(k, s, held, asked)).action;
    if (asked && (action === 'show' || action === 'accept-now') && (await requestText(k, asked))) return acceptAsked(k, asked);
    // Accepted a moment ago (two taps, two devices).
    if (!conv) throw coded('There is no request from them', 'not-found');
  });
  changed();
}

/** Deletes their request. Nothing happens anywhere but in the reader's own notes. */
export async function decline(peer: string): Promise<void> {
  const me = session();
  await exclusive(me, async () => {
    const k = await on(me);
    const { conv, aside } = current(me, await loadState(me), await heldConversations(), peer);
    const threads = requestsIn(await inbox(k)).filter((a) => same(a.from, peer)).map((a) => a.intro.thread);
    if (conv && aside) threads.push(conv.thread);
    await note(k, (n) => threads.reduce(withDeclined, n));
  });
}

/** How many messages the peer has in the conversation. `sure`: throws when the contract cannot be read now. */
async function theirCount(me: string, peer: string, sure = false): Promise<number> {
  const s = await loadState(me);
  const { conv } = current(me, s, await heldConversations(), peer);
  if (!conv) return 0;
  const seen = s.threads[conv.thread].fetched;
  const st = await convState(conv.contract, sure).catch((err) => {
    if (sure) throw isAway(err) ? coded('Their node did not answer', 'unreachable', err) : err;
    return null;
  });
  return Math.max(seen, st ? (conv.hosted ? st.peerCount : st.hostCount) : 0);
}

export async function block(peer: string): Promise<void> {
  const me = session();
  askAgain(peer);
  await exclusive(me, async () => {
    const k = await on(me);
    const count = await theirCount(me, peer);
    await note(k, (n) => withBlock(n, peer, count));
  });
}

export async function unblock(peer: string): Promise<void> {
  const me = session();
  askAgain(peer);
  await exclusive(me, async () => {
    const k = await on(me);
    // A lower count would show what they sent while blocked: without the contract's word they stay blocked.
    const count = await theirCount(me, peer, true);
    await note(k, (n) => withUnblock(n, peer, count));
  });
}

export async function readConversation(peer: string, { earlier = 0 }: { earlier?: number } = {}): Promise<ConversationView> {
  const empty: ConversationView = { peer, thread: null, lines: [], canWrite: 'not-on', hasEarlier: false, stuck: false };
  if (!enabled() || !currentAgent()) return empty;
  const me = session();
  await askFirst(me, peer);
  await exclusive(me, () => takeIn(me, peer)).catch(() => undefined);
  let canWrite: CanWrite;
  let card: PersonCardView | null;
  let k: Look;
  try {
    ({ can: canWrite, card } = await writable(me, peer));
    k = await look(me);
  } catch (err) {
    // The reader's own node is away: what is kept here can be read all the same.
    const view = isAway(err) ? await keptView(me, peer, earlier) : null;
    if (!view) throw err;
    return view;
  }
  if (k.status !== 'on') return empty;
  card ??= await cardOf(peer).catch(() => null);
  // First use pins; a change waits for the warning.
  if (usableKey(card)) await updateState(me, (d) => noteCard(d, peer, card));
  const s = await loadState(me);
  const { conv } = current(me, s, await heldConversations(), peer);
  const stored: StoredLine[] = [];
  let hasEarlier = false;
  if (conv) try {
    const st = await convState(conv.contract);
    const from = Math.max(0, st.total - PAGE - Math.max(0, earlier));
    hasEarlier = from > 0;
    const page = await messages(conv.contract, from, st.total);
    const rowsOf = async (mine: boolean) => {
      const seqs = page.filter((m) => same(m.sender, me) === mine).map((m) => m.seq);
      const rows = seqs.length ? await readRows(me, conv.thread, mine, Math.min(...seqs), Math.max(...seqs)) : [];
      return new Map(rows.map((row) => [row.seq, row]));
    };
    const [mine, theirs] = [await rowsOf(true), await rowsOf(false)];
    const { next } = s.threads[conv.thread];
    // Read here before, and not shown by their server any more: what this phone holds stays on the screen.
    const given = new Set(page.filter((m) => same(m.sender, peer)).map((m) => m.seq));
    const since = from === 0 ? 1 : Math.min(...given);
    if (Number.isFinite(since) && (await readRows(me, conv.thread, false, since, MOST)).some((r) => r.text !== undefined && !given.has(r.seq))) {
      const view = await keptView(me, peer, earlier);
      if (view) return { ...view, canWrite, hostAway: undefined, taken: true };
    }
    // One that landed without this browser hearing of it yet shows once, as waiting.
    const going = new Set(s.outbox.filter((o) => same(o.peer, peer)).map((o) => o.sealed?.seq));
    for (const [i, m] of page.entries()) {
      const index = from + i;
      const sender = same(m.sender, me) ? 'me' : 'them';
      const row = (sender === 'me' ? mine : theirs).get(m.seq);
      const base = { sender, seq: m.seq, at: m.at } as const;
      if (row?.text !== undefined) stored.push({ ...base, at: messageAt(m.at, row.sentAt, index === 0), text: row.text });
      else if (row) stored.push({ ...base, failed: 'cannot-open' });
      else if (sender === 'me') {
        if (!going.has(m.seq)) stored.push({ ...base, failed: 'elsewhere' });
      } else if (index < next) stored.push({ ...base, failed: 'elsewhere' });
      else stored.push({ ...base, failed: newer.get(conv.contract) === index ? 'newer-app' : 'not-yet' });
    }
  } catch (err) {
    const view = isAway(err) ? await keptView(me, peer, earlier) : null;
    if (!view) throw err;
    // Whether they can be written to was found out above.
    return { ...view, canWrite };
  }
  return { peer, thread: conv?.thread ?? null, lines: linesOf(s, peer, stored), canWrite, hasEarlier, stuck: !!conv && stuck.has(conv.contract) };
}

function linesOf(s: DeviceState, peer: string, stored: StoredLine[]): ConversationView['lines'] {
  return buildLines(
    parseNotes(s.notes),
    peer,
    stored,
    { key: (s.pins[low(peer)] as Pin | undefined)?.changedAt ?? [], device: s.peers[low(peer)]?.changedAt ?? [] },
    s.outbox.filter((o) => same(o.peer, peer)),
    sending.has(low(peer)) ? 'sending' : 'waiting',
  );
}

/**
 * A conversation whose contract cannot be read now, from the rows stored here
 * and what waits to go. Null: this browser knows of none with them. It calls no node.
 */
async function keptView(me: string, peer: string, earlier: number): Promise<ConversationView | null> {
  const s = await loadState(me);
  if (!s.root || !s.device) return null;
  const { conv, aside } = current(me, s, await heldConversations(), peer);
  if (!conv) return null;
  const notes = parseNotes(s.notes);
  const { lines: stored, more } = await kept(me, conv.thread, s.threads[conv.thread], PAGE + Math.max(0, earlier));
  const canWrite = judgeWrite({
    self: same(me, peer), blocked: isBlocked(notes, peer), conversation: true, paused: aside, declined: isDeclined(notes, conv.thread),
    theirRequest: false, ownRequest: false, undelivered: false, shared: true, card: 'unreachable', keyChanged: false,
  }) ?? 'unreachable';
  return { peer, thread: conv.thread, lines: linesOf(s, peer, stored), canWrite, hasEarlier: more, stuck: true, hostAway: true };
}

/** The conversation as this browser knows it, at once: for while the servers are asked. Null: nothing is known. */
export async function peekConversation(peer: string): Promise<ConversationView | null> {
  if (!enabled() || !currentAgent()) return null;
  const view = await keptView(session(), peer, 0);
  return view && { ...view, stuck: false, hostAway: undefined };
}

/** A conversation kept by a server not heard of yet is asked for before the lock is taken: a silent one holds up nobody else. */
async function askFirst(me: string, peer: string): Promise<void> {
  const { conv } = current(me, await loadState(me), await heldConversations(), peer);
  if (conv && !conv.hosted && !states.has(conv.contract)) await convState(conv.contract).catch(() => null);
}

export async function markRead(peer: string): Promise<void> {
  if (!enabled() || !currentAgent()) return;
  const me = session();
  let marked = false;
  await updateState(me, (d) => {
    marked = false;
    for (const t of Object.values(d.threads)) {
      if (!same(t.peer, peer) || t.read >= t.fetched) continue;
      t.read = t.fetched;
      marked = true;
    }
  });
  if (marked) changed();
}

/** Resolves once the message is kept to send; how it goes shows in the conversation. */
export async function send(peer: string, text: string): Promise<void> {
  const me = session();
  askAgain(peer);
  const words = text.trim();
  if (isBlank(words) || length(words) > MAX_MESSAGE_CHARS) throw new MessageError('too-long');
  // Another device reads now: the text stays in the box. A node that is away says nothing about that.
  const seen = await look(me).catch(() => null);
  if (seen && seen.status !== 'on') {
    changed();
    throw coded('Messages are not on in this browser', 'refused');
  }
  const s = await loadState(me);
  const { conv, aside } = current(me, s, await heldConversations(), peer);
  const notes = parseNotes(s.notes);
  if (!conv || isBlocked(notes, peer) || (aside && !isDeclined(notes, conv.thread))) {
    throw coded('There is no open conversation with them', 'refused');
  }
  // Writing again takes up a conversation that was set aside and then deleted.
  if (aside) await note(await on(me), (n) => withResumed(n, conv.thread));
  await updateState(me, (d) => {
    d.outbox.push({ id: crypto.randomUUID(), peer, text: words, at: Date.now() });
  });
  void flushShown(me, peer);
}

export async function retry(peer: string): Promise<void> {
  askAgain(peer);
  await flushShown(session(), peer);
}

export async function dropWaiting(peer: string, id: string): Promise<void> {
  await updateState(session(), (d) => {
    d.outbox = d.outbox.filter((o) => o.id !== id || !same(o.peer, peer));
  });
  changed();
}

/** After the key warning: their new key is the pinned one, and what waited goes. */
export async function keepWriting(peer: string): Promise<void> {
  const me = session();
  askAgain(peer);
  const card = await cardOf(peer);
  if (!usableKey(card)) throw coded('They have not turned on messages', 'refused');
  await exclusive(me, async () => {
    const s = await loadState(me);
    const waiting = s.requests[low(peer)];
    // A request made for the old key cannot be opened with the new one: it is made again.
    const remake = waiting && keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord);
    await updateState(me, (d) => {
      repinKey(d, peer, card.keyRecord);
      noteCard(d, peer, card);
    });
    if (remake) await makeRequest(await on(me), peer, card, waiting.thread, waiting.text, waiting.at);
  });
  changed();
  void flushShown(me, peer);
}

const groups = (digits: string): string => digits.match(/.{1,5}/g)?.join(' ') ?? '';

export async function safetyCode(peer: string): Promise<SafetyCode | null> {
  if (!enabled() || !currentAgent()) return null;
  const me = session();
  const s = await loadState(me);
  const pin = s.pins[low(peer)];
  if (!s.root || !pin) return null;
  const { mine } = await keysFor(s.root);
  return {
    mine: groups(safetyDigits(me, mine.record)),
    theirs: groups(safetyDigits(peer, fromHex(pin.keyRecord))),
    comparedAt: pin.comparedAt,
  };
}

export async function setCompared(peer: string, matches: boolean): Promise<void> {
  await updateState(session(), (d) => {
    const pin = d.pins[low(peer)];
    if (pin) pin.comparedAt = matches ? Date.now() : null;
  });
  changed();
}
