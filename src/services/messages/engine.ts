// Messages, wired to the node: what rules.ts decides, done with the contracts
// (PersonCard, Inbox, Conversation), crypto.ts and this browser's store. The
// protocol: docs/MESSAGES.md.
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
import { hasPeople } from '../../features';
import { CONVERSATION, INBOX, PEOPLE_SOURCES } from '../contractSources';
import { currentAgent, deploy, join, leave, myContracts, needsTrust, onEvent, read, trustSources, write, writesSeen } from '../ibc';
import { coded, errorCode } from '../errorText';
import { isDemoDataMode } from '../dataMode';
import { fromHex, toHex } from '../crypto/index';
import { communityAccess, getCommunityDetails, getCommunityMembers, isGlokiEngageCommunityContract } from '../contracts/glokiEngageCommunity';
import { findOwnProfileId, setProfileMarker } from '../../components/identity/agent/digitalAgentContract';
import { ensureCard, findPointer, myCard, readCard, type PersonCardView } from '../people/card';
import { rememberPerson } from '../people/pointers';
import {
  createEpoch, decodeEpoch, encodeEpoch, formatRecoveryCode, messageEpoch, MessageError, newRecoveryRoot, openEpoch, openMessage,
  openNotes, packPointer, packRequest, parseKeyRecord, parseRecoveryCode, personKeys, safetyDigits, sealMessage, sealNotes,
  unpackIntro, type Intro, type OpenEpoch, type PersonKeys, type PublicKeys,
} from './crypto';
import { forgetState, loadState, updateState, type DeviceState } from './store';
import {
  buildLines, canWriteTo as judgeWrite, emptyNotes, isBlocked, isDeclined, isPaused, judgeRequest, keyChanged,
  keysForEpoch, lastShown, length, mayWriteAgain, mergeNotes, messageAt, parseNotes, pickConversation, replacedPin, same,
  sharedCommunity, storedSeq, threadTaken, unreadCount, wasSetAside, withBlock, withDeclined, withResumed, withUnblock,
  type Community, type Notes, type Pin, type Sent, type StoredLine, type WriteFacts,
} from './rules';
import {
  MAX_MESSAGE_CHARS, MAX_REQUEST_CHARS, type CanWrite, type ConversationSummary, type ConversationView,
  type MessageRequest, type MessagesStatus, type SafetyCode,
} from './types';

// The store's records, with what only the engine reads.
type Thread = DeviceState['threads'][string] & { answered?: number };
type Request = DeviceState['requests'][string] & { node?: string };

const low = (s: string): string => s.toLowerCase();
const PAGE = 50;

// ─── Session ────────────────────────────────────────────────────────────────

const enabled = (): boolean => hasPeople('messages') && !isDemoDataMode();

// What is kept in memory belongs to one person; another signing in starts empty.
let cacheOf = '';
const states = new Map<string, { writes: number; value: ConvState }>();
const lastTimes = new Map<string, { writes: number; blocks: string; at: number }>();
const opened = new Map<string, { text: string; at: number } | null>();
const rejected = new Set<string>();
const nudged = new Set<string>();
const sending = new Set<string>();
let keysOfRoot: { root: string; keys: Promise<{ mine: PersonKeys; pub: PublicKeys }> } | null = null;
let communitiesRead: { at: number; list: Promise<Community[]> } | null = null;

function forget(): void {
  states.clear();
  lastTimes.clear();
  opened.clear();
  rejected.clear();
  nudged.clear();
  sending.clear();
  failedAt.clear();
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

/** Calls `listener` after something in messages changed, here or on the node. */
export function onChange(listener: () => void): () => void {
  listeners.add(listener);
  if (!watching && enabled()) {
    watching = true;
    onEvent((event) => {
      if (event.action !== 'contract_write' || !event.contract || !listeners.size) return;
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
}
type Look = On | { status: 'off' | 'needs-code'; me: string; card: PersonCardView | null };

async function look(me: string): Promise<Look> {
  const card = await myCard();
  if (!card?.keyRecord) return { status: 'off', me, card };
  const { root } = await loadState(me);
  if (!root) return { status: 'needs-code', me, card };
  const { mine, pub } = await keysFor(root);
  if (!same(card.keyRecord, toHex(mine.record))) return { status: 'needs-code', me, card };
  return { status: 'on', me, card, root, mine, pub };
}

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
  const [host, peer, thread, epoch, hostCount, peerCount, total] = tuple(await read(contract, 'get_state'), [
    'hostAgent', 'peerAgent', 'thread', 'epoch', 'hostCount', 'peerCount', 'total',
  ]);
  const value = {
    host: str(host), peer: str(peer), thread: low(str(thread)), epoch: num(epoch),
    hostCount: num(hostCount), peerCount: num(peerCount), total: num(total),
  };
  states.set(contract, { writes, value });
  return value;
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
    const page = list(await read(contract, 'get_messages', { from: at, limit: PAGE }));
    out.push(...page.map((m) => ({ sender: str(m.sender), seq: num(m.seq), at: num(m.at) * 1000, envelope: str(m.envelope) })));
    if (!page.length) break;
  }
  return out;
}

async function epochRecord(contract: string, n: number): Promise<string> {
  const page = await read(contract, 'get_epochs', { from: n - 1, limit: 1 });
  return Array.isArray(page) ? str(page[0]) : '';
}

/** Epoch `n`, checked against the peer's pinned key (an older one only for what was seen under it). Null: it cannot be opened here. */
async function epochOf(k: On, contract: string, thread: string, peer: string, pin: Pin | undefined, n: number): Promise<OpenEpoch | null> {
  const record = decodeEpoch(await epochRecord(contract, n));
  if (record.epoch !== n) return null;
  // An epoch of the reader's own opens without the peer's key.
  const candidates = keysForEpoch(pin, thread, n);
  for (const candidate of candidates.length ? candidates : [null]) {
    try {
      return await openEpoch({ thread, me: k.me, peer }, record, k.mine, k.pub, candidate ? parseKeyRecord(candidate) : k.pub);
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
  return new Map(mine.filter((c) => nameOf(c.contract) === 'Conversation').map((c) => [c.id, c.role === 'partner']));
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
      // Not set down as rejected: it is held, and the notes that make it good may not be here yet.
      if (!hosted && !wasSetAside(notes, st.thread) && !(await iStarted(k, contract, st.thread, peer))) continue;
      await updateState(k.me, (d) => {
        const before = d.threads[st.thread];
        if (threadTaken(d.threads, d.requests, st.thread, peer)) return;
        // Two contracts for one thread (two devices accepted): the lowest.
        // `found` only when something is written: a look that finds it again says nothing new.
        if (before?.contract && low(before.contract) <= low(contract)) return;
        const theirs = hosted ? st.peerCount : st.hostCount;
        const mine = hosted ? st.hostCount : st.peerCount;
        d.threads[st.thread] = { peer: checksum(peer), contract, epoch: st.epoch, ownSeq: mine, fetched: theirs, read: theirs };
        if (d.requests[low(peer)]?.thread === st.thread) delete d.requests[low(peer)];
        found = true;
      });
    } catch {
      // Not readable now; the others are.
    }
  }
  return found;
}

// ─── Peers ──────────────────────────────────────────────────────────────────

const usableKey = (card: PersonCardView | null): card is PersonCardView => {
  if (!card?.keyRecord) return false;
  try {
    parseKeyRecord(card.keyRecord);
    return true;
  } catch {
    return false;
  }
};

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
function communities(): Promise<Community[]> {
  if (communitiesRead && Date.now() - communitiesRead.at < 30_000) return communitiesRead.list;
  const found = myContracts().then(async (mine) => {
    const out: Community[] = [];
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
      }
    }
    return out;
  });
  communitiesRead = { at: Date.now(), list: found };
  found.catch(() => {
    communitiesRead = null;
  });
  return found;
}

/** Leaves something in a person's inbox, joining it as a guest first. */
async function introduce(peer: string, inbox: string, data: string): Promise<void> {
  const pointer = await findPointer(peer);
  if (!pointer || !inbox) throw coded('Their node is not known', 'unreachable');
  await write(inbox, 'introduce', { data }, { guest: { host: { server: pointer.node, agent: peer }, ...INBOX }, quiet: true });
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
  if (!k.card.inbox) return [];
  const count = num(tuple(await read(k.card.inbox, 'get_state'), ['lastSerial', 'inUse', 'isOpen'])[1]);
  const out: Left[] = [];
  for (let from = 0; from < Math.min(count, 200); from += 20) {
    for (const entry of list(await read(k.card.inbox, 'get_intros', { from, limit: 20 }))) {
      const sender = str(entry.from);
      const intro = unpackIntro(str(entry.data));
      if (!intro || !/^0x[0-9a-f]{40}$/i.test(sender) || same(sender, k.me)) continue;
      out.push({ from: checksum(sender), at: num(entry.at) * 1000, serial: num(entry.serial), intro });
    }
  }
  return out.sort((a, b) => a.serial - b.serial);
}

const requestsIn = (left: Left[]): Asked[] => left.filter((l): l is Asked => l.intro.kind === 'request');

/** A request's text, if its signature and its seal hold. */
async function requestText(k: On, asked: Asked): Promise<{ text: string; at: number } | null> {
  const key = `${asked.from} ${asked.serial} ${k.root}`;
  const known = opened.get(key);
  if (known !== undefined) return known;
  let found: { text: string; at: number } | null = null;
  try {
    const { intro, from } = asked;
    const record = decodeEpoch(intro.epoch1);
    if (record.epoch === 1 && same(record.creator, from)) {
      const c = { thread: intro.thread, me: k.me, peer: from };
      const epoch = await openEpoch(c, record, k.mine, k.pub, parseKeyRecord(intro.keyRecord));
      const message = openMessage(c, epoch, from, 1, intro.envelope);
      if (message.text.trim() && length(message.text) <= MAX_REQUEST_CHARS) {
        found = { text: message.text, at: messageAt(asked.at, message.sentAt, true) };
      }
    }
  } catch {
    // Not for this key, or made up: it does not show.
  }
  opened.set(key, found);
  return found;
}

/** What rules.ts says about a request, from what this browser and the reader's copies hold. */
async function judge(k: On, s: DeviceState, held: Map<string, boolean>, asked: Asked) {
  const notes = parseNotes(s.notes);
  const convs = conversations(k.me, s, held, asked.from).filter((c) => !isPaused(notes, c.thread));
  const community = sharedCommunity(await communities(), k.me, asked.from);
  const action = judgeRequest({
    me: k.me,
    from: asked.from,
    blocked: isBlocked(notes, asked.from),
    declined: isDeclined(notes, asked.intro.thread),
    hosted: convs.some((c) => c.hosted),
    joined: convs.some((c) => !c.hosted),
    community,
    ownRequestOpen: !!s.requests[low(asked.from)],
    foreignThread: threadTaken(s.threads, s.requests, asked.intro.thread, asked.from),
  });
  return { action, community, convs };
}

/** The address of a conversation this person accepted elsewhere: joined, and held only if it is what they asked for. */
async function takePointer(k: On, left: Left): Promise<boolean> {
  if (left.intro.kind !== 'pointer') return false;
  const { thread, contract } = left.intro;
  const s = await loadState(k.me);
  const request = s.requests[low(left.from)] as Request | undefined;
  if (Object.values(s.threads).some((t) => t.contract && same(t.contract, contract))) return false;
  if (rejected.has(contract) || isBlocked(parseNotes(s.notes), left.from)) return false;
  // Never over a thread that is someone else's.
  if (threadTaken(s.threads, s.requests, thread, left.from)) return false;
  // No call to the node of someone who was not asked and could not have been.
  if (!request && !sharedCommunity(await communities(), k.me, left.from)) return false;
  const node = (await findPointer(left.from))?.node ?? request?.node;
  if (!node) return false;
  const held = (await myContracts()).some((c) => c.id === contract);
  if (!held) await join(contract, { server: node, agent: left.from }, CONVERSATION, { guest: true, quiet: true });
  const st = await convState(contract, true);
  let good = same(st.host, left.from) && same(st.peer, k.me) && same(st.thread, thread);
  if (good && request && same(request.thread, thread)) {
    const [first] = await messages(contract, 0, 1);
    good = same(await epochRecord(contract, 1), request.epoch1) && !!first && same(first.envelope, request.envelope)
      && same(first.sender, k.me) && first.seq === 1;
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
    d.threads[st.thread] = { peer: left.from, contract, epoch: st.epoch, ownSeq: st.peerCount, fetched: st.hostCount, read: 0 };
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
    const t = d.threads[thread] as Thread | undefined;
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
  const card = await readCard(peer);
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
  const used = reused?.thread ?? thread;
  await updateState(k.me, (d) => {
    // A different key pinned before stays: the conversation opens with the warning, and what waits goes after it.
    if (!d.pins[low(peer)]) pinKey(d, peer, keyRecord);
    // The first message was read as the request.
    d.threads[used] ??= { peer, contract, epoch: 1, ownSeq: 0, fetched: 1, read: 1 };
    d.threads[used].contract = contract;
    delete d.requests[low(peer)];
    if (say) d.outbox.push({ id: crypto.randomUUID(), peer, text: say.text, at: say.at });
  });
  if (isPaused(parseNotes((await loadState(k.me)).notes), used)) await note(k, (n) => withResumed(n, used));
  changed();
  // Their node away: the next look sends it again.
  await sendPointer(k, peer, card, used, contract, asked.serial).catch(() => undefined);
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
  const card = await readCard(asked.from);
  if (!usableKey(card) || keyChanged(s.pins[low(asked.from)]?.keyRecord, card.keyRecord)) return;
  await introduce(asked.from, card.inbox, request.data);
  nudged.add(key);
}

/** What waits for this person, taken in. `only`: what concerns that one person. */
async function takeIn(me: string, only?: string): Promise<void> {
  const k = await look(me);
  if (k.status !== 'on') return;
  let news = false;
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
      } else if (action === 'wait') {
        await nudge(k, s, asked);
      } else if (action === 'resend-pointer') {
        const conv = pickConversation(convs.filter((c) => c.hosted));
        if (!conv) continue;
        const thread = s.threads[conv.thread] as Thread;
        if (asked.serial <= (thread.answered ?? 0)) continue;
        // Accepted on another device, and they have written since: they have the address.
        if (thread.answered === undefined && (await convState(conv.contract)).peerCount > 1) {
          await updateState(me, (d) => {
            (d.threads[conv.thread] as Thread).answered = asked.serial;
          });
          continue;
        }
        const card = await readCard(asked.from);
        if (usableKey(card)) await sendPointer(k, asked.from, card, conv.thread, conv.contract, asked.serial);
      }
    } catch {
      // Their node away, or a bad entry: the rest goes on.
    }
  }
  if (news) changed();
}

/** A request that did not reach its inbox. Safe to repeat: an inbox keeps one per sender. */
async function deliverRequest(me: string, peer: string): Promise<void> {
  const s = await loadState(me);
  const request = s.requests[low(peer)] as Request | undefined;
  if (!request || request.delivered || isBlocked(parseNotes(s.notes), peer)) return;
  const card = await readCard(peer);
  // A changed key waits for the warning.
  if (!usableKey(card) || keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord)) return;
  await introduce(peer, card.inbox, request.data);
  await updateState(me, (d) => {
    if (d.requests[low(peer)]) d.requests[low(peer)].delivered = true;
  });
  changed();
}

// A write the contract refuses is recorded too, and its event starts another
// look: what just failed is left alone for a while, unless the person asks.
const RETRY_AFTER_MS = 30_000;
const failedAt = new Map<string, number>();

/** Sends what waits, in the background: a node that is away must not hold up a screen. */
function sendWaiting(me: string): void {
  void exclusive(me, async () => {
    const s = await loadState(me);
    for (const request of Object.keys(s.requests)) await deliverRequest(me, checksum(request)).catch(() => undefined);
    for (const peer of new Set(s.outbox.map((o) => low(o.peer)))) {
      if (Date.now() - (failedAt.get(peer) ?? 0) < RETRY_AFTER_MS) continue;
      await flush(me, checksum(peer)).catch(() => undefined);
    }
  }).catch(() => undefined);
}

let queued: Promise<void> | null = null;
/** One look for all who ask at once. */
function takeInAll(me: string): Promise<void> {
  queued ??= exclusive(me, async () => {
    queued = null;
    await takeIn(me);
  }).then(() => sendWaiting(me)).catch((err) => {
    queued = null;
    throw err;
  });
  return queued;
}

// ─── Sending ────────────────────────────────────────────────────────────────

/** The reader's messages the contract holds after number `after`, opened. */
async function sentAfter(k: On, conv: Conv, pin: Pin | undefined, total: number, after: number): Promise<Sent[]> {
  const out: Sent[] = [];
  const epochs = new Map<number, OpenEpoch | null>();
  for (let end = total; end > 0; end -= PAGE) {
    const page = await messages(conv.contract, Math.max(0, end - PAGE), end);
    const mine = page.filter((m) => same(m.sender, k.me));
    for (const m of mine.filter((x) => x.seq > after)) {
      try {
        const n = messageEpoch(m.envelope);
        if (!epochs.has(n)) epochs.set(n, await epochOf(k, conv.contract, conv.thread, conv.peer, pin, n));
        const epoch = epochs.get(n);
        if (!epoch) continue;
        const message = openMessage({ thread: conv.thread, me: k.me, peer: conv.peer }, epoch, k.me, m.seq, m.envelope);
        out.push({ seq: m.seq, sentAt: message.sentAt, text: message.text });
      } catch {
        // Not one that could be matched.
      }
    }
    if (mine.some((m) => m.seq <= after)) break;
  }
  return out;
}

/** Puts one waiting message into the conversation. False: it stays waiting. */
async function deliver(k: On, conv: Conv, item: DeviceState['outbox'][number], theirs: PublicKeys): Promise<boolean> {
  const done = async (seq: number, epoch: number): Promise<true> => {
    await updateState(k.me, (d) => {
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
    const s = await loadState(k.me);
    const thread = s.threads[conv.thread];
    const pin = s.pins[low(conv.peer)] as Pin | undefined;
    const st = await convState(conv.contract, true);
    // A host that shows fewer epochs than were seen is not written to.
    if (!thread || st.epoch < thread.epoch) return false;
    const count = conv.hosted ? st.hostCount : st.peerCount;
    // After a timeout the message may be there already.
    if (count > thread.ownSeq) {
      const seq = storedSeq(item, thread.ownSeq, await sentAfter(k, conv, pin, st.total, thread.ownSeq));
      if (seq !== null) return done(seq, st.epoch);
    }
    if (unreachable) return false;
    const c = { thread: conv.thread, me: k.me, peer: conv.peer };
    try {
      let epoch = await epochOf(k, conv.contract, conv.thread, conv.peer, pin, st.epoch).catch(() => null);
      if (!epoch || !same(epoch.keyIds.peer, toHex(theirs.keyId))) {
        const made = await createEpoch(c, st.epoch + 1, k.mine, theirs);
        await write(conv.contract, 'new_epoch', { n: st.epoch + 1, record: encodeEpoch(made.record) }, { quiet: true });
        epoch = made.open;
      }
      const envelope = toHex(sealMessage(c, epoch, {
        seq: count + 1, sentAt: Math.floor(item.at / 1000), got: thread.fetched, text: item.text,
      }));
      await write(conv.contract, 'send', { seq: count + 1, envelope }, { quiet: true });
      return done(count + 1, epoch.epoch);
    } catch (err) {
      // Refused (another device or epoch was first): read again. Away: one more look, then it waits.
      unreachable = errorCode(err) !== 'refused';
    }
  }
  return false;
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
    const card = await readCard(peer);
    if (!usableKey(card) || keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord)) return;
    await updateState(me, (d) => pinKey(d, peer, card.keyRecord));
    if (!(await deliver(k, conv, item, parseKeyRecord(card.keyRecord)))) {
      failedAt.set(low(peer), Date.now());
      return;
    }
  }
}

/** A send the person asked for: the screen shows it going, then how it went. */
function flushShown(me: string, peer: string): Promise<void> {
  sending.add(low(peer));
  changed();
  return exclusive(me, async () => {
    await deliverRequest(me, peer).catch(() => undefined);
    await flush(me, peer);
  })
    .catch(() => undefined)
    .finally(() => {
      sending.delete(low(peer));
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

async function publish(me: string, cardId: string, keys: PersonKeys, inboxId: string, profile: string): Promise<void> {
  await trusted((quiet) => write(cardId, 'set_messages', { record: toHex(keys.record), box: inboxId }, { quiet }));
  await setProfileMarker(profile, cardId);
  if (currentAgent() !== me) throw coded('Signed out', 'signed-out');
}

const newInbox = (): Promise<string> => trusted((quiet) => deploy({ ...INBOX, name: 'Inbox', args: {}, quiet }));
const theCard = (): Promise<string> => trusted((quiet) => ensureCard({ quiet }));

/** The code to save, and the step that turns messages on: call `finish` from the click on Continue. */
export async function turnOn(): Promise<{ code: string; finish: () => Promise<void> }> {
  const me = session();
  // A key this browser already has (messages turned off before) is used again, with its code.
  const held = (await loadState(me)).root;
  const root = held ? fromHex(held) : newRecoveryRoot();
  return {
    code: formatRecoveryCode(root),
    finish: async () => {
      const profile = await findOwnProfileId();
      if (!profile) throw coded('Set up your profile first', 'not-found');
      await exclusive(me, async () => {
        const cardId = await theCard();
        const inboxId = await newInbox();
        const keys = await personKeys(root);
        // Kept before it is published: a published key with no root here would be lost.
        await updateState(me, (d) => {
          d.root = toHex(root);
        });
        await publish(me, cardId, keys, inboxId, profile);
        const k = await look(me);
        if (k.status === 'on') await syncNotes(k).catch(() => false);
      });
      changed();
    },
  };
}

/** Opens messages in this browser with the saved code. Throws `bad-code` when it is not this person's. */
export async function openWithCode(code: string): Promise<void> {
  const me = session();
  const root = parseRecoveryCode(code);
  const card = await myCard();
  const keys = await personKeys(root);
  if (!card?.keyRecord || !same(card.keyRecord, toHex(keys.record))) throw new MessageError('bad-code');
  await updateState(me, (d) => {
    d.root = toHex(root);
  });
  changed();
  await takeInAll(me).catch(() => undefined);
}

/** A new key, for someone who lost their code. Call `finish` from the click on Continue. */
export async function startAgain(): Promise<{ code: string; finish: () => Promise<void> }> {
  const me = session();
  const root = newRecoveryRoot();
  return {
    code: formatRecoveryCode(root),
    finish: async () => {
      const profile = await findOwnProfileId();
      if (!profile) throw coded('Set up your profile first', 'not-found');
      await exclusive(me, async () => {
        const cardId = await theCard();
        const card = await myCard();
        const inboxId = card?.inbox || (await newInbox());
        const keys = await personKeys(root);
        // Every conversation held is set aside: the block list went with the old key.
        const before = await loadState(me);
        const paused: string[] = [];
        for (const contract of (await heldConversations()).keys()) {
          const known = Object.entries(before.threads).find(([, t]) => t.contract === contract)?.[0];
          paused.push(known ?? (await convState(contract)).thread);
        }
        const version = num(tuple(await read(cardId, 'get_notes'), ['current', 'sealedNotes'])[0]);
        await updateState(me, (d) => {
          Object.assign(d, {
            root: toHex(root), pins: {}, threads: {}, requests: {}, outbox: [], notesVersion: version,
            notes: JSON.stringify({ ...emptyNotes(), paused }),
          });
        });
        forget();
        await publish(me, cardId, keys, inboxId, profile);
        await write(inboxId, 'set_open', { on: true }, { quiet: true }).catch(() => undefined);
        const k = await look(me);
        if (k.status === 'on') await syncNotes(k).catch(() => false);
      });
      changed();
    },
  };
}

/** From a click: takes the key off the card and closes the inbox. What was written stays readable here. */
export async function turnOff(): Promise<void> {
  const me = session();
  const card = await myCard();
  if (!card) return;
  await write(card.id, 'set_messages', { record: '0x', box: '' });
  if (card.inbox) await write(card.inbox, 'set_open', { on: false }, { quiet: true }).catch(() => undefined);
  if (currentAgent() === me) changed();
}

export async function showCode(): Promise<string> {
  const { root } = await loadState(session());
  if (!root) throw coded('This browser holds no code', 'not-found');
  return formatRecoveryCode(fromHex(root));
}

export async function forgetHere(): Promise<void> {
  await forgetState(session());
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
    const { action, community } = await judge(k, s, held, asked);
    if (action !== 'show') continue;
    const found = await requestText(k, asked);
    if (found) out.set(low(asked.from), { from: asked.from, thread: asked.intro.thread, ...found, community, reopened: false });
  }
  // Conversations set aside by starting again come back as requests, without their words.
  for (const peer of peersOf(s)) {
    const { conv, aside } = current(me, s, held, peer);
    if (!conv || !aside || out.has(low(peer)) || isBlocked(notes, peer) || isDeclined(notes, conv.thread)) continue;
    const community = sharedCommunity(await communities(), me, peer);
    out.set(low(peer), { from: checksum(peer), thread: conv.thread, text: '', at: 0, community, reopened: true });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** The first message's time (rules.messageAt): the sender's own is inside it. */
async function firstAt(k: On, conv: Conv, pin: Pin | undefined, m: Msg): Promise<number> {
  try {
    const epoch = await epochOf(k, conv.contract, conv.thread, conv.peer, pin, messageEpoch(m.envelope));
    if (!epoch) return m.at;
    const c = { thread: conv.thread, me: k.me, peer: conv.peer };
    const sender = same(m.sender, k.me) ? k.me : conv.peer;
    return messageAt(m.at, openMessage(c, epoch, sender, m.seq, m.envelope).sentAt, true);
  } catch {
    return m.at;
  }
}

/** When the newest message the reader is shown was sent. */
async function lastAt(k: On, conv: Conv, pin: Pin | undefined, notes: Notes, total: number): Promise<number> {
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
    at = from === 0 && last.i === 0 ? await firstAt(k, conv, pin, last) : last.at;
    break;
  }
  lastTimes.set(conv.contract, { writes, blocks, at });
  return at;
}

export async function listConversations(): Promise<ConversationSummary[]> {
  if (!enabled() || !currentAgent()) return [];
  const me = session();
  await takeInAll(me);
  const k = await look(me);
  if (k.status !== 'on') return [];
  const s = await loadState(me);
  const held = await heldConversations();
  const notes = parseNotes(s.notes);
  const out: ConversationSummary[] = [];
  for (const peer of peersOf(s)) {
    const { conv, aside } = current(me, s, held, peer);
    if (!conv || aside) continue;
    const t = s.threads[conv.thread];
    let theirs = t.fetched;
    let at = 0;
    try {
      const st = await convState(conv.contract);
      theirs = conv.hosted ? st.peerCount : st.hostCount;
      at = await lastAt(k, conv, s.pins[low(peer)], notes, st.total);
    } catch {
      // Their node is away: the conversation is listed all the same.
    }
    at = Math.max(at, ...s.outbox.filter((o) => same(o.peer, peer)).map((o) => o.at));
    const blocked = isBlocked(notes, peer);
    const unread = blocked ? 0 : unreadCount(notes, peer, t.read, theirs);
    out.push({ peer: checksum(peer), thread: conv.thread, unread, lastAt: at, blocked });
  }
  return out.sort((a, b) => b.lastAt - a.lastAt);
}

export async function listBlocked(): Promise<string[]> {
  if (!enabled() || !currentAgent()) return [];
  const notes = parseNotes((await loadState(session())).notes);
  return [...new Set(notes.blocked.filter((b) => b.until === undefined).map((b) => b.agent))]
    .filter((a) => /^0x[0-9a-f]{40}$/.test(a))
    .map((a) => checksum(a));
}

// ─── One person ─────────────────────────────────────────────────────────────

/** `again`: the reader is writing again, so a request old enough does not count. Gives the card it judged by. */
async function writable(me: string, peer: string, again = false): Promise<{ can: CanWrite; card: PersonCardView | null }> {
  const s = await loadState(me);
  const held = await heldConversations();
  const notes = parseNotes(s.notes);
  const { conv, aside } = current(me, s, held, peer);
  const k = await look(me);
  let theirRequest = false;
  if (k.status === 'on') {
    for (const asked of requestsIn(await inbox(k)).filter((a) => same(a.from, peer))) {
      theirRequest = (await judge(k, s, held, asked)).action === 'show' && (await requestText(k, asked)) !== null;
    }
  }
  const request = s.requests[low(peer)];
  const ownRequest = !!request && !(again && mayWriteAgain(request.at, Date.now()));
  const facts: WriteFacts = {
    self: same(me, peer),
    blocked: isBlocked(notes, peer),
    conversation: !!conv,
    paused: aside,
    declined: !!conv && isDeclined(notes, conv.thread),
    theirRequest,
    ownRequest,
    undelivered: !!request && !request.delivered,
    shared: !conv && !theirRequest && !ownRequest ? !!sharedCommunity(await communities(), me, peer) : true,
    card: 'not-asked',
    keyChanged: false,
  };
  const known = judgeWrite(facts);
  if (known) return { can: known, card: null };
  let card: PersonCardView | null = null;
  try {
    card = await readCard(peer);
    facts.card = usableKey(card) ? 'on' : 'off';
    facts.keyChanged = keyChanged(s.pins[low(peer)]?.keyRecord, card?.keyRecord ?? '');
  } catch {
    facts.card = 'unreachable';
  }
  return { can: judgeWrite(facts) ?? 'unreachable', card };
}

export async function canWriteTo(peer: string): Promise<CanWrite> {
  if (!enabled() || !currentAgent()) return 'not-on';
  const me = session();
  if (same(me, peer)) return 'self';
  await exclusive(me, () => takeIn(me, peer)).catch(() => undefined);
  return (await writable(me, peer)).can;
}

/** A request with these words, locked for the key on their card. */
async function makeRequest(k: On, peer: string, card: PersonCardView, thread: string, text: string, at: number): Promise<Request> {
  const theirs = parseKeyRecord(card.keyRecord);
  const c = { thread, me: k.me, peer };
  const epoch = await createEpoch(c, 1, k.mine, theirs);
  const epoch1 = encodeEpoch(epoch.record);
  const envelope = toHex(sealMessage(c, epoch.open, { seq: 1, sentAt: Math.floor(at / 1000), got: 0, text }));
  const data = packRequest({ thread, keyRecord: toHex(k.mine.record), epoch1, envelope });
  const node = (await findPointer(peer))?.node ?? '';
  return { thread, text, epoch1, envelope, data, inbox: card.inbox, at, delivered: false, node };
}

/**
 * A first message, up to 500 characters. Safe to repeat until it is in their
 * inbox (retry). One unanswered for 7 days may be replaced by another.
 */
export async function sendRequest(peer: string, text: string): Promise<void> {
  const me = session();
  const words = text.trim();
  if (!words || length(words) > MAX_REQUEST_CHARS) throw new MessageError('too-long');
  await exclusive(me, async () => {
    const k = await on(me);
    // Writing again: an answer that came meanwhile is taken in first.
    if ((await loadState(me)).requests[low(peer)]) await takeIn(me, peer).catch(() => undefined);
    const { can, card } = await writable(me, peer, true);
    if (can === 'key-changed') throw new MessageError('bad-key');
    if (can !== 'request' || !usableKey(card)) throw coded('A request cannot be sent to them now', 'refused');
    const thread = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const request = await makeRequest(k, peer, card, thread, words, Date.now());
    await updateState(me, (d) => {
      pinKey(d, peer, card.keyRecord);
      d.requests[low(peer)] = request;
    });
    changed();
    await deliverRequest(me, peer).catch(() => undefined);
  });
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
    if (asked && (await requestText(k, asked)) !== null) {
      const { action } = await judge(k, s, held, asked);
      if (action === 'show' || action === 'accept-now') return acceptAsked(k, asked);
    }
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

/** How many messages the peer has in the conversation, by this person's copy. */
async function theirCount(me: string, peer: string): Promise<number> {
  const s = await loadState(me);
  const { conv } = current(me, s, await heldConversations(), peer);
  if (!conv) return 0;
  const seen = s.threads[conv.thread].fetched;
  const st = await convState(conv.contract).catch(() => null);
  return Math.max(seen, st ? (conv.hosted ? st.peerCount : st.hostCount) : 0);
}

export async function block(peer: string): Promise<void> {
  const me = session();
  await exclusive(me, async () => {
    const k = await on(me);
    const count = await theirCount(me, peer);
    await note(k, (n) => withBlock(n, peer, count));
  });
}

export async function unblock(peer: string): Promise<void> {
  const me = session();
  await exclusive(me, async () => {
    const k = await on(me);
    const count = await theirCount(me, peer);
    await note(k, (n) => withUnblock(n, peer, count));
  });
}

export async function readConversation(peer: string, { earlier = 0 }: { earlier?: number } = {}): Promise<ConversationView> {
  const empty: ConversationView = { peer, thread: null, lines: [], canWrite: 'not-on', hasEarlier: false };
  if (!enabled() || !currentAgent()) return empty;
  const me = session();
  await exclusive(me, () => takeIn(me, peer)).catch(() => undefined);
  const { can: canWrite } = await writable(me, peer);
  const k = await look(me);
  if (k.status !== 'on') return { ...empty, canWrite };
  const card = await readCard(peer).catch(() => null);
  // First use pins; a change waits for the warning.
  if (usableKey(card)) await updateState(me, (d) => {
    if (!d.pins[low(peer)]) pinKey(d, peer, card.keyRecord);
  });
  const s = await loadState(me);
  const { conv } = current(me, s, await heldConversations(), peer);
  const pin = s.pins[low(peer)] as Pin | undefined;
  const stored: StoredLine[] = [];
  let hasEarlier = false;
  if (conv) {
    const st = await convState(conv.contract, true);
    const from = Math.max(0, st.total - PAGE - Math.max(0, earlier));
    hasEarlier = from > 0;
    const epochs = new Map<number, OpenEpoch | null>();
    let seen = 0;
    for (const [i, m] of (await messages(conv.contract, from, st.total)).entries()) {
      const sender = same(m.sender, me) ? 'me' : 'them';
      if (sender === 'them') seen = Math.max(seen, m.seq);
      const base = { sender, seq: m.seq, at: m.at } as const;
      try {
        const n = messageEpoch(m.envelope);
        if (!epochs.has(n)) epochs.set(n, await epochOf(k, conv.contract, conv.thread, peer, pin, n).catch(() => null));
        const epoch = epochs.get(n);
        if (!epoch) stored.push({ ...base, failed: 'cannot-open' });
        else {
          const message = openMessage({ thread: conv.thread, me, peer }, epoch, sender === 'me' ? me : peer, m.seq, m.envelope);
          stored.push({ ...base, at: messageAt(m.at, message.sentAt, from + i === 0), text: message.text });
        }
      } catch (err) {
        stored.push({ ...base, failed: err instanceof MessageError && err.code === 'newer-app' ? 'newer-app' : 'cannot-open' });
      }
    }
    const t = s.threads[conv.thread];
    if (seen > t.fetched || st.epoch > t.epoch) {
      await updateState(me, (d) => {
        const now = d.threads[conv.thread];
        if (!now) return;
        now.fetched = Math.max(now.fetched, seen);
        now.epoch = Math.max(now.epoch, st.epoch);
      });
    }
  }
  const lines = buildLines(
    parseNotes(s.notes),
    peer,
    stored,
    pin?.changedAt ?? [],
    s.outbox.filter((o) => same(o.peer, peer)),
    sending.has(low(peer)) ? 'sending' : 'waiting',
  );
  return { peer, thread: conv?.thread ?? null, lines, canWrite, hasEarlier };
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
  const words = text.trim();
  if (!words || length(words) > MAX_MESSAGE_CHARS) throw new MessageError('too-long');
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
  const card = await readCard(peer);
  if (!usableKey(card)) throw coded('They have not turned on messages', 'refused');
  await exclusive(me, async () => {
    const s = await loadState(me);
    const waiting = s.requests[low(peer)];
    // A request made for the old key cannot be opened with the new one: it is made again.
    const remade = waiting && keyChanged(s.pins[low(peer)]?.keyRecord, card.keyRecord)
      ? await makeRequest(await on(me), peer, card, waiting.thread, waiting.text, waiting.at)
      : null;
    await updateState(me, (d) => {
      repinKey(d, peer, card.keyRecord);
      if (remade && d.requests[low(peer)]) d.requests[low(peer)] = remade;
    });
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
