// What this browser keeps for messages, in IndexedDB: one blob per person (their
// root, their device's keys, the sessions, what waits to go) and one row per
// message opened or sent here. All of it is sealed with an AES-GCM key that
// cannot be exported. That keeps it out of a casual dump; it does not keep it
// from a script running in this app, nor from whoever holds the unlocked phone.
import type { HeldSession } from './inner.ts';
import type { Pin } from './rules.ts';

/** This browser as the one device that reads the person's messages. */
export interface Device {
  pickle: string;
  identity: string;
  fallback: string;
  /** The number of its record on the card, or of the one about to go there. */
  version: number;
  /** The record of this version is not known to be on the card. */
  pending: boolean;
  /** When the fallback key was made, in ms. */
  madeAt: number;
  /** When this device last became the one that reads, in ms. */
  since: number;
}

/** What is held about another person's devices. */
export interface Peer {
  /** The latest record of their device seen. */
  record: string | null;
  sessions: HeldSession[];
  /** When their record began to name another device, in ms. */
  changedAt: number[];
}

/** An outbox text sealed for a place and a device. A retry sends these same bytes. */
export interface SealedBody {
  seq: number;
  to: string;
  kind: number;
  body: string;
  plainLength: number;
}

export interface DeviceState {
  root: string | null;
  device: Device | null;
  /** Another device used this person's messages, though not by a switch made here. */
  alarm: { at: number } | null;
  pins: Record<string, Pin>;
  peers: Record<string, Peer>;
  threads: Record<string, {
    peer: string; contract: string | null; epoch: number;
    /** The reader's messages in the contract that this device knows of. */
    ownSeq: number;
    /** Where taking in goes on: a place in the contract's list. */
    next: number;
    /** The peer's messages before that place. */
    fetched: number;
    read: number;
    /** The inbox entry last answered with the conversation's address. */
    answered?: number;
  }>;
  requests: Record<string, {
    thread: string; text: string; epoch1: string; envelope: string; data: string; inbox: string; at: number; delivered: boolean;
    node: string;
    /** The device it was sealed for, and the number of its record then. */
    to: string; toVersion: number;
    /** Hashes of the forms it was sent in before (rules in engine.ts, `formOf`). */
    before: string[];
  }>;
  /** Requests opened, by the hash of their envelope: Olm opens a message once. */
  asked: Record<string, { from: string; thread: string; text: string; sentAt: number }>;
  outbox: { id: string; peer: string; text: string; at: number; sealed?: SealedBody }[];
  notesVersion: number;
  notes: string | null;
  /** The locked copy (Backup.sol): chunks written, and the last row in them. */
  copy: { contract: string | null; index: number; cursor: number };
  restored: { until: number; whole: boolean } | null;
  /** The copy still has to be read here: set before, cleared once it was, so a cut-off one is read again. */
  toRestore: boolean;
  /** The choice about the copy, until it is carried out. */
  wantCopy: boolean | null;
  /** The key on the card that this browser's new one is to replace, until it did. */
  unpublished: string | null;
  /** Conversations held when messages were turned on again here, unknown to this browser: maybe from another key. */
  olderHeld: string[];
  /** The names the reader's contacts were last shown with, for while their server is away. */
  names: Record<string, string>;
  /** Rows ever added: the next one's number. */
  rows: number;
}

export const emptyState = (): DeviceState => ({
  root: null, device: null, alarm: null, pins: {}, peers: {}, threads: {}, requests: {}, asked: {}, outbox: [],
  notesVersion: 0, notes: null, copy: { contract: null, index: 0, cursor: 0 }, restored: null,
  toRestore: false, wantCopy: null, unpublished: null, olderHeld: [], names: {}, rows: 0,
});

/** One message as it is kept here. Without `text`: it could not be opened, for good. */
export interface Row {
  thread: string;
  mine: boolean;
  seq: number;
  /** The sender's clock, in seconds. */
  sentAt: number;
  text?: string;
}

/** Adds a row in the same step as the state. A place that has one keeps it. */
export type AddRow = (row: Row) => void;

export interface Sealed { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }

/** The owner is bound in, so one person's blob does not open as another's. */
export async function sealState(key: CryptoKey, agent: string, state: DeviceState): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = new TextEncoder().encode(agent.toLowerCase());
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, new TextEncoder().encode(JSON.stringify(state)));
  return { iv, data };
}

/** Throws when the blob does not open: an empty state in its place would be written over the real one. */
export async function openState(key: CryptoKey, agent: string, sealed: Sealed): Promise<DeviceState> {
  const additionalData = new TextEncoder().encode(agent.toLowerCase());
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv, additionalData }, key, sealed.data);
  return { ...emptyState(), ...(JSON.parse(new TextDecoder().decode(plain)) as Partial<DeviceState>) };
}

const placeOf = (agent: string, row: Pick<Row, 'thread' | 'mine' | 'seq'>): [string, string, number, number] =>
  [agent.toLowerCase(), row.thread.toLowerCase(), row.mine ? 1 : 0, row.seq];

/** The first row for each place, as in the store: a second one in the same step would undo all of it. */
export function onePerPlace(rows: readonly Row[]): Row[] {
  const taken = new Set<string>();
  return rows.filter((row) => {
    const place = placeOf('', row).join(' ');
    return !taken.has(place) && taken.add(place);
  });
}

async function sealRow(key: CryptoKey, agent: string, row: Row): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = new TextEncoder().encode(placeOf(agent, row).join(' '));
  const body = JSON.stringify({ sentAt: row.sentAt, text: row.text });
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, new TextEncoder().encode(body)) };
}

async function openRow(key: CryptoKey, stored: StoredRow): Promise<Row & { n: number }> {
  const [, thread, mine, seq] = stored.place;
  const additionalData = new TextEncoder().encode(stored.place.join(' '));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: stored.iv, additionalData }, key, stored.data);
  const { sentAt, text } = JSON.parse(new TextDecoder().decode(plain)) as { sentAt: number; text?: string };
  return { thread, mine: mine === 1, seq, sentAt, text, n: stored.n };
}

export const newStoreKey = (): Promise<CryptoKey> =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

const DB = 'gloki-messages';
const KEYS = 'keys';
const STATES = 'states';
const TEXTS = 'texts';

interface StoredRow extends Sealed {
  agent: string;
  n: number;
  place: [string, string, number, number];
}

let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(KEYS);
      request.result.createObjectStore(STATES);
      request.result.createObjectStore(TEXTS, { keyPath: ['agent', 'n'] }).createIndex('place', 'place', { unique: true });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      db.onclose = () => { database = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((err) => {
    database = null;
    throw err;
  });
  return database;
}

type Work<T> = (keys: IDBObjectStore, states: IDBObjectStore, done: (value: T) => void, texts: IDBObjectStore) => void;

/**
 * One transaction over the stores. `work` must only chain IndexedDB requests:
 * awaiting anything else would let the transaction commit under it.
 */
async function transaction<T>(mode: IDBTransactionMode, work: Work<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction([KEYS, STATES, TEXTS], mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('the messages store could not be used'));
    work(tx.objectStore(KEYS), tx.objectStore(STATES), (value) => { result = value; }, tx.objectStore(TEXTS));
  });
}

interface Held { id: string; key: CryptoKey }

const read = (agent: string) =>
  transaction<{ held?: Held; sealed?: Sealed }>('readonly', (keys, states, done) => {
    const out: { held?: Held; sealed?: Sealed } = {};
    keys.get(agent).onsuccess = (e) => { out.held = (e.target as IDBRequest<Held | undefined>).result; };
    states.get(agent).onsuccess = (e) => { out.sealed = (e.target as IDBRequest<Sealed | undefined>).result; };
    done(out);
  });

/** The person's key, made on first use. Two tabs asking at once get the same one. */
async function keyFor(agent: string): Promise<Held> {
  const fresh: Held = { id: crypto.randomUUID(), key: await newStoreKey() };
  return transaction<Held>('readwrite', (keys, _states, done) => {
    keys.get(agent).onsuccess = (e) => {
      const held = (e.target as IDBRequest<Held | undefined>).result;
      if (!held) keys.add(fresh, agent);
      done(held ?? fresh);
    };
  });
}

const ivOf = (sealed?: Sealed): string => (sealed ? sealed.iv.join(',') : '');

async function load(agent: string): Promise<{ state: DeviceState; held?: Held; sealed?: Sealed }> {
  const { held, sealed } = await read(agent);
  if (!sealed) return { state: emptyState(), held };
  if (!held) throw new Error('the key of the stored messages is missing');
  return { state: await openState(held.key, agent, sealed), held, sealed };
}

const locked = <T>(agent: string, work: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks
    ? (navigator.locks.request(`${DB}:${agent}`, work) as Promise<T>)
    : work();

export async function loadState(agent: string): Promise<DeviceState> {
  return (await load(agent.toLowerCase())).state;
}

/**
 * Changes the stored state. A write goes in only if nothing was written since
 * the read, else it starts again, so two tabs do not undo each other even where
 * there are no locks. `fn` may therefore run more than once: it changes the
 * state it is given, adds rows, and does nothing else. State and rows go in
 * together or not at all.
 */
export function updateState(agent: string, fn: (s: DeviceState, add: AddRow) => void): Promise<DeviceState> {
  const id = agent.toLowerCase();
  return locked(id, async () => {
    for (let attempt = 0; attempt < 20; attempt++) {
      const before = await load(id);
      const asked: Row[] = [];
      fn(before.state, (row) => asked.push(row));
      const added = onePerPlace(asked);
      const first = before.state.rows + 1;
      before.state.rows += added.length;
      const held = before.held ?? (await keyFor(id));
      const sealed = await sealState(held.key, id, before.state);
      const rows: StoredRow[] = [];
      for (const [i, row] of added.entries()) {
        rows.push({ agent: id, n: first + i, place: placeOf(id, row), ...(await sealRow(held.key, id, row)) });
      }
      const written = await transaction<boolean>('readwrite', (keys, states, done, texts) => {
        keys.get(id).onsuccess = (k) => {
          states.get(id).onsuccess = (s) => {
            const sameKey = (k.target as IDBRequest<Held | undefined>).result?.id === held.id;
            const unchanged = ivOf((s.target as IDBRequest<Sealed | undefined>).result) === ivOf(before.sealed);
            if (sameKey && unchanged) {
              states.put(sealed, id);
              for (const row of rows) {
                texts.index('place').getKey(row.place).onsuccess = (e) => {
                  if ((e.target as IDBRequest<IDBValidKey | undefined>).result === undefined) texts.add(row);
                };
              }
            }
            done(sameKey && unchanged);
          };
        };
      });
      if (written) {
        // Asks the browser not to clear this under storage pressure. A refusal changes nothing.
        if (!before.sealed) void navigator.storage?.persist?.().catch(() => {});
        return before.state;
      }
    }
    throw new Error('the messages store kept changing');
  });
}

async function rowsIn(agent: string, find: (texts: IDBObjectStore) => IDBRequest<StoredRow[]>): Promise<(Row & { n: number })[]> {
  const { held } = await read(agent);
  if (!held) return [];
  const stored = await transaction<StoredRow[]>('readonly', (_keys, _states, done, texts) => {
    find(texts).onsuccess = (e) => done((e.target as IDBRequest<StoredRow[]>).result);
  });
  return Promise.all(stored.map((row) => openRow(held.key, row)));
}

/** The rows of one side of a conversation, for messages `from` to `to`. */
export function readRows(agent: string, thread: string, mine: boolean, from: number, to: number): Promise<Row[]> {
  if (from > to) return Promise.resolve([]);
  const id = agent.toLowerCase();
  const at = (seq: number) => placeOf(id, { thread, mine, seq });
  return rowsIn(id, (texts) => texts.index('place').getAll(IDBKeyRange.bound(at(from), at(to))));
}

/** Rows in the order they were added, after number `n`. */
export function rowsAfter(agent: string, n: number, limit: number): Promise<(Row & { n: number })[]> {
  const id = agent.toLowerCase();
  return rowsIn(id, (texts) => texts.getAll(IDBKeyRange.bound([id, n], [id, Infinity], true), limit));
}

export function forgetState(agent: string): Promise<void> {
  const id = agent.toLowerCase();
  return locked(id, () =>
    transaction<void>('readwrite', (keys, states, _done, texts) => {
      keys.delete(id);
      states.delete(id);
      texts.delete(IDBKeyRange.bound([id, 0], [id, Infinity]));
    }),
  );
}
