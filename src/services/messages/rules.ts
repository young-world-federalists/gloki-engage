// The decisions of the message protocol (docs/MESSAGES.md), with no node, no
// store and no screen in them, so that each can be tested (rules.test.ts). The
// engine reads what they ask about and does what they answer.
import type { CanWrite, ConversationLine, ConversationView, Delivery } from './types.ts';

/** Who may send a first message: people in a community the reader is in that is for members only. */
const REQUESTS_FROM = 'membersOnly';

export const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Characters as the limits count them: code points. */
export const length = (text: string): number => [...text].length;

export interface Community {
  name: string;
  membersOnly: boolean;
  members: readonly string[];
}

/** The name of a community that lets `peer` write to `me`, or null. */
export function sharedCommunity(communities: readonly Community[], me: string, peer: string): string | null {
  const has = (c: Community, who: string) => c.members.some((m) => same(m, who));
  const found = communities.find(
    (c) => (REQUESTS_FROM !== 'membersOnly' || c.membersOnly) && has(c, me) && has(c, peer),
  );
  return found ? found.name : null;
}

// ─── Notes: blocked, declined, paused ──────────────────────────────────────

interface Block {
  agent: string;
  /** The peer's messages after this one are hidden. */
  fromSeq: number;
  /** When it was made (ms): tells apart two blocks at the same count. */
  at: number;
  /** Set on unblock: the last message that stays hidden. */
  until?: number;
}

export interface Notes {
  blocked: Block[];
  /** Threads of requests (or paused conversations) the person deleted. */
  declined: string[];
  /**
   * Threads set aside when the person started again without their code. Where a
   * thread could not be read then, the conversation's contract id stands in its
   * place, and the thread is added once it can be.
   */
  paused: string[];
  /** Paused threads taken up again: kept apart, so that a merge cannot set them aside twice. */
  resumed: string[];
}

export const emptyNotes = (): Notes => ({ blocked: [], declined: [], paused: [], resumed: [] });

const texts = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.toLowerCase()))] : [];

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Reads stored notes; one bad entry is dropped, never the list. */
export function parseNotes(json: string | null): Notes {
  if (!json) return emptyNotes();
  let raw: Record<string, unknown>;
  try {
    raw = (JSON.parse(json) ?? {}) as Record<string, unknown>;
  } catch {
    return emptyNotes();
  }
  const blocked = (Array.isArray(raw.blocked) ? (raw.blocked as Block[]) : []).flatMap((b): Block[] =>
    b && typeof b.agent === 'string' && count(b.fromSeq)
      ? [{ agent: b.agent.toLowerCase(), fromSeq: b.fromSeq, at: count(b.at) ? b.at : 0, ...(count(b.until) ? { until: b.until } : {}) }]
      : [],
  );
  return { blocked, declined: texts(raw.declined), paused: texts(raw.paused), resumed: texts(raw.resumed) };
}

/** Both devices' notes: nothing either of them added is lost, and an unblock stays an unblock. */
export function mergeNotes(a: Notes, b: Notes): Notes {
  const blocks = new Map<string, Block>();
  for (const block of [...a.blocked, ...b.blocked]) {
    const key = `${block.agent} ${block.fromSeq} ${block.at}`;
    const held = blocks.get(key);
    const until = Math.max(held?.until ?? -1, block.until ?? -1);
    blocks.set(key, { agent: block.agent, fromSeq: block.fromSeq, at: block.at, ...(until >= 0 ? { until } : {}) });
  }
  const union = (x: string[], y: string[]) => [...new Set([...x, ...y])].sort();
  return {
    blocked: [...blocks.values()].sort((x, y) => x.agent.localeCompare(y.agent) || x.fromSeq - y.fromSeq || x.at - y.at),
    declined: union(a.declined, b.declined),
    paused: union(a.paused, b.paused),
    resumed: union(a.resumed, b.resumed),
  };
}

export const isBlocked = (notes: Notes, peer: string): boolean =>
  notes.blocked.some((b) => b.until === undefined && same(b.agent, peer));

/** Whether the peer's message `seq` was sent while they were blocked. */
export const isHidden = (notes: Notes, peer: string, seq: number): boolean =>
  notes.blocked.some((b) => same(b.agent, peer) && seq > b.fromSeq && (b.until === undefined || seq <= b.until));

export const isDeclined = (notes: Notes, thread: string): boolean => notes.declined.includes(thread.toLowerCase());

export const isPaused = (notes: Notes, thread: string): boolean =>
  notes.paused.includes(thread.toLowerCase()) && !notes.resumed.includes(thread.toLowerCase());

/** Whether starting again ever set this conversation aside, also when it was opened again since. */
export const wasSetAside = (notes: Notes, thread: string): boolean => notes.paused.includes(thread.toLowerCase());

export function withBlock(notes: Notes, peer: string, peerCount: number, now = Date.now()): Notes {
  if (isBlocked(notes, peer)) return notes;
  // Later than any block of theirs held, even one made in this same millisecond.
  const at = Math.max(now, ...notes.blocked.filter((b) => same(b.agent, peer)).map((b) => b.at + 1));
  return mergeNotes(notes, { ...emptyNotes(), blocked: [{ agent: peer.toLowerCase(), fromSeq: peerCount, at }] });
}

export const withUnblock = (notes: Notes, peer: string, peerCount: number): Notes => ({
  ...notes,
  blocked: notes.blocked.map((b) =>
    b.until === undefined && same(b.agent, peer) ? { ...b, until: Math.max(peerCount, b.fromSeq) } : b,
  ),
});

export const withDeclined = (notes: Notes, thread: string): Notes =>
  mergeNotes(notes, { ...emptyNotes(), declined: [thread.toLowerCase()] });

export const withPaused = (notes: Notes, thread: string): Notes =>
  mergeNotes(notes, { ...emptyNotes(), paused: [thread.toLowerCase()] });

export const withResumed = (notes: Notes, thread: string): Notes =>
  mergeNotes(notes, { ...emptyNotes(), resumed: [thread.toLowerCase()] });

// ─── Requests ──────────────────────────────────────────────────────────────

export interface Intake {
  me: string;
  from: string;
  blocked: boolean;
  declined: boolean;
  /** The reader hosts a conversation with them: they missed its address. */
  hosted: boolean;
  /** The reader is a guest in a conversation with them. */
  joined: boolean;
  community: string | null;
  /** The reader's own request to them is unanswered. */
  ownRequestOpen: boolean;
  /** The request names a thread the reader already has with someone else. */
  foreignThread: boolean;
}

/** A thread belongs to one person: whether it is held, or asked, with someone other than `peer`. */
export function threadTaken(
  threads: Readonly<Record<string, { peer: string }>>,
  requests: Readonly<Record<string, { thread: string }>>,
  thread: string,
  peer: string,
): boolean {
  const held = threads[thread.toLowerCase()];
  if (held && !same(held.peer, peer)) return true;
  return Object.entries(requests).some(([to, r]) => same(r.thread, thread) && !same(to, peer));
}

export type RequestAction = 'show' | 'ignore' | 'accept-now' | 'wait' | 'resend-pointer';

/**
 * What a request in the inbox leads to. When both wrote first, the lower agent
 * address accepts at once and the higher one waits, so only one deploys.
 * `show` and `accept-now` still need the request's signature and text to open.
 */
export function judgeRequest(f: Intake): RequestAction {
  if (same(f.me, f.from) || f.foreignThread) return 'ignore';
  // Before `blocked`: an address that stops coming would tell them they are.
  if (f.hosted) return 'resend-pointer';
  if (f.blocked) return 'ignore';
  if (f.joined || f.community === null) return 'ignore';
  // Writing to someone whose request was deleted is choosing to talk: it goes before `declined`.
  if (f.ownRequestOpen) return f.me.toLowerCase() < f.from.toLowerCase() ? 'accept-now' : 'wait';
  return f.declined ? 'ignore' : 'show';
}

/** After this long without an answer, the sender may write again (their request may be deleted, lost or unread). */
const REQUEST_AGAIN_AFTER_DAYS = 7;

export const mayWriteAgain = (sentAt: number, now: number): boolean => now - sentAt >= REQUEST_AGAIN_AFTER_DAYS * 86_400_000;

// ─── Pinned keys ───────────────────────────────────────────────────────────

/** A key replaced, and the highest epoch seen in each thread when it was: it opens nothing newer. */
interface OlderKey {
  keyRecord: string;
  upTo: Record<string, number>;
}

export interface Pin {
  keyRecord: string;
  comparedAt: number | null;
  changedAt: number[];
  older?: OlderKey[];
}

/** The pin after the reader accepted a new key. */
export function replacedPin(before: Pin, keyRecord: string, seen: Record<string, number>, now: number): Pin {
  return {
    keyRecord,
    comparedAt: null,
    changedAt: [...before.changedAt, now],
    older: [{ keyRecord: before.keyRecord, upTo: seen }, ...(before.older ?? [])].slice(0, 5),
  };
}

/** The peer's keys that may open epoch `n` of `thread`: the pinned one, and older ones only for what was seen. */
export function keysForEpoch(pin: Pin | undefined, thread: string, n: number): string[] {
  if (!pin) return [];
  const older = (pin.older ?? []).filter((o) => n <= (o.upTo?.[thread] ?? 0)).map((o) => o.keyRecord);
  return [pin.keyRecord, ...older].filter(Boolean);
}

// ─── Which conversation ────────────────────────────────────────────────────

export interface Held {
  contract: string;
  host: string;
}

/**
 * One of several conversations with the same person (two devices accepted, or
 * both ways round): the one both sides would pick, lowest host then lowest id.
 */
export function pickConversation<T extends Held>(held: readonly T[]): T | null {
  const key = (h: Held) => `${h.host} ${h.contract}`.toLowerCase();
  return held.reduce<T | null>((best, h) => (!best || key(h) < key(best) ? h : best), null);
}

// ─── Can write ─────────────────────────────────────────────────────────────

export interface WriteFacts {
  self: boolean;
  blocked: boolean;
  conversation: boolean;
  /** The conversation was set aside by starting again. */
  paused: boolean;
  declined: boolean;
  theirRequest: boolean;
  ownRequest: boolean;
  /** The reader's request has not reached the inbox. */
  undelivered: boolean;
  shared: boolean;
  /** Their card: not asked yet, not reachable, not taking messages, or taking them. */
  card: 'not-asked' | 'unreachable' | 'off' | 'on';
  keyChanged: boolean;
}

/**
 * Whether the person can be written to. `not-asked` comes back as null: the
 * answer then needs their card, a call to their node, which is made only when
 * nothing the reader holds already answers.
 */
export function canWriteTo(f: WriteFacts): CanWrite | null {
  if (f.self) return 'self';
  if (f.blocked) return 'blocked';
  if (f.conversation && !(f.paused && !f.declined)) {
    if (f.card === 'not-asked') return null;
    // An unreachable server does not stop writing: the message waits on the device.
    if (f.card === 'off') return 'not-on';
    return f.card === 'on' && f.keyChanged ? 'key-changed' : 'yes';
  }
  if (f.theirRequest || (f.conversation && f.paused)) return 'they-asked';
  if (f.ownRequest) {
    // One that has not left yet was made for the key pinned here: a changed key needs the reader's word first.
    if (f.undelivered && f.card === 'not-asked') return null;
    return f.undelivered && f.card === 'on' && f.keyChanged ? 'key-changed' : 'waiting';
  }
  if (!f.shared) return 'no-shared-community';
  if (f.card === 'not-asked') return null;
  if (f.card === 'unreachable') return 'unreachable';
  if (f.card === 'off') return 'not-on';
  return f.keyChanged ? 'key-changed' : 'request';
}

export const keyChanged = (pinned: string | undefined, current: string): boolean =>
  !!pinned && !!current && !same(pinned, current);

// ─── Reading ───────────────────────────────────────────────────────────────

/**
 * When a message shows as sent, in ms. The first one of a conversation is stored
 * when it is accepted: it keeps the sender's own time (seconds) when that is earlier.
 */
export const messageAt = (storedAt: number, sentAt: number, first: boolean): number =>
  first && sentAt > 0 && sentAt * 1000 < storedAt ? sentAt * 1000 : storedAt;

/** The newest of these messages (oldest first) that the reader is shown: a block hides without moving the list. */
export const lastShown = <T extends { mine: boolean; seq: number }>(notes: Notes, peer: string, stored: readonly T[]): T | null =>
  [...stored].reverse().find((m) => m.mine || !isHidden(notes, peer, m.seq)) ?? null;

/** The peer's messages not shown yet, leaving out those hidden by a block. */
export function unreadCount(notes: Notes, peer: string, read: number, peerCount: number): number {
  let n = 0;
  // The contract takes no more than 20,000 a side; a host's larger word is not looped over.
  for (let seq = Math.max(0, read) + 1; seq <= Math.min(peerCount, 20_000); seq++) {
    if (!isHidden(notes, peer, seq)) n++;
  }
  return n;
}

export type StoredLine =
  | { sender: 'me' | 'them'; seq: number; at: number; text: string }
  | { sender: 'me' | 'them'; seq: number; at: number; failed: 'cannot-open' | 'newer-app' | 'not-yet' | 'elsewhere' };

export type Kept = StoredLine & { mine: boolean };

/**
 * What a browser keeps of a conversation, in one list, for when the contract's
 * own order cannot be read. By the senders' clocks (seconds), but never one
 * side's messages out of their own order, and none later than now.
 */
export function keptLines(
  mine: readonly { seq: number; sentAt: number; text?: string }[],
  theirs: readonly { seq: number; sentAt: number; text?: string }[],
  now: number,
): Kept[] {
  const inOrder = (rows: typeof mine) => [...rows].sort((a, b) => a.seq - b.seq);
  const [me, them] = [inOrder(mine), inOrder(theirs)];
  const out: Kept[] = [];
  while (me.length || them.length) {
    const own = !them.length || (!!me.length && me[0].sentAt <= them[0].sentAt);
    const row = (own ? me : them).shift()!;
    const base = { mine: own, sender: own ? 'me' : 'them', seq: row.seq, at: Math.min(row.sentAt * 1000, now) } as const;
    out.push(row.text === undefined ? { ...base, failed: 'cannot-open' } : { ...base, text: row.text });
  }
  return out;
}

/**
 * A view already on screen, brought up to date from this browser's store alone
 * while the node is asked: what waits, and what of the reader's own went since.
 */
export function withWaiting(view: ConversationView, now: ConversationView): ConversationView {
  const waits = (l: ConversationLine) => l.kind === 'message' && l.delivery !== 'sent';
  const lines = view.lines.filter((l) => !waits(l));
  const seqOf = (l: ConversationLine) => (l.id.startsWith('me:') ? Number(l.id.slice(3)) : 0);
  const newest = lines.reduce((most, l) => Math.max(most, seqOf(l)), 0);
  return { ...view, lines: [...lines, ...now.lines.filter((l) => waits(l) || (l.kind === 'message' && seqOf(l) > newest))] };
}

/**
 * A conversation's lines: what the contract holds (arrival order, the peer's
 * blocked ones left out), the changes of key and device, then what still waits
 * on the device. A run of messages another device had is one line.
 */
export function buildLines(
  notes: Notes,
  peer: string,
  stored: readonly StoredLine[],
  changed: { key: readonly number[]; device: readonly number[] },
  waiting: readonly { id: string; text: string; at: number }[],
  delivery: Delivery,
): ConversationLine[] {
  const lines: ConversationLine[] = [];
  for (const m of stored) {
    if (m.sender === 'them' && isHidden(notes, peer, m.seq)) continue;
    const base = { id: `${m.sender}:${m.seq}`, at: m.at };
    const mine = m.sender === 'me';
    if ('text' in m) lines.push({ kind: 'message', ...base, mine, text: m.text, delivery: 'sent' });
    else if (m.failed !== 'elsewhere') lines.push({ kind: 'unreadable', ...base, mine, reason: m.failed });
    else {
      const last = lines[lines.length - 1];
      if (last?.kind !== 'elsewhere') lines.push({ kind: 'elsewhere', ...base, from: m.sender });
      else if (last.from !== m.sender) last.from = 'both';
    }
  }
  // A change before the oldest line shown goes first; each goes before the first line of that time or later.
  const changes = [
    ...changed.key.map((at) => ({ kind: 'key-changed', id: `key:${at}`, at }) as const),
    ...changed.device.map((at) => ({ kind: 'device-changed', id: `device:${at}`, at }) as const),
  ];
  for (const change of changes.sort((a, b) => a.at - b.at)) {
    const next = lines.findIndex((l) => l.at >= change.at);
    const at = next < 0 ? lines.length : next;
    // Two changes of device with nothing between them say one thing.
    if (change.kind === 'device-changed' && lines[at - 1]?.kind === 'device-changed') continue;
    lines.splice(at, 0, change);
  }
  for (const w of waiting) lines.push({ kind: 'message', id: w.id, mine: true, text: w.text, at: w.at, delivery });
  return lines;
}
