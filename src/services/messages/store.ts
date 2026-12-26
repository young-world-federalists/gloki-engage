// What this browser keeps for messages: one blob per person in IndexedDB, sealed
// with an AES-GCM key that cannot be exported. That keeps the recovery root out
// of a casual dump; it does not keep it from a script running in this app.
// Opened message text is never stored.

export interface DeviceState {
  root: string | null;
  pins: Record<string, { keyRecord: string; comparedAt: number | null; changedAt: number[] }>;
  threads: Record<string, {
    peer: string; contract: string | null; epoch: number; ownSeq: number; fetched: number; read: number;
  }>;
  requests: Record<string, {
    thread: string; text: string; epoch1: string; envelope: string; data: string; inbox: string; at: number; delivered: boolean;
  }>;
  outbox: { id: string; peer: string; text: string; at: number }[];
  notesVersion: number;
  notes: string | null;
}

export const emptyState = (): DeviceState => ({
  root: null, pins: {}, threads: {}, requests: {}, outbox: [], notesVersion: 0, notes: null,
});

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

export const newStoreKey = (): Promise<CryptoKey> =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

const DB = 'gloki-messages';
const KEYS = 'keys';
const STATES = 'states';

let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(KEYS);
      request.result.createObjectStore(STATES);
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

/**
 * One transaction over both stores. `work` must only chain IndexedDB requests:
 * awaiting anything else would let the transaction commit under it.
 */
async function transaction<T>(mode: IDBTransactionMode, work: (keys: IDBObjectStore, states: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction([KEYS, STATES], mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('the messages store could not be used'));
    work(tx.objectStore(KEYS), tx.objectStore(STATES), (value) => { result = value; });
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
 * state it is given and does nothing else.
 */
export function updateState(agent: string, fn: (s: DeviceState) => void): Promise<DeviceState> {
  const id = agent.toLowerCase();
  return locked(id, async () => {
    for (let attempt = 0; attempt < 20; attempt++) {
      const before = await load(id);
      fn(before.state);
      const held = before.held ?? (await keyFor(id));
      const sealed = await sealState(held.key, id, before.state);
      const written = await transaction<boolean>('readwrite', (keys, states, done) => {
        keys.get(id).onsuccess = (k) => {
          states.get(id).onsuccess = (s) => {
            const sameKey = (k.target as IDBRequest<Held | undefined>).result?.id === held.id;
            const unchanged = ivOf((s.target as IDBRequest<Sealed | undefined>).result) === ivOf(before.sealed);
            if (sameKey && unchanged) states.put(sealed, id);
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

export function forgetState(agent: string): Promise<void> {
  const id = agent.toLowerCase();
  return locked(id, () =>
    transaction<void>('readwrite', (keys, states) => {
      keys.delete(id);
      states.delete(id);
    }),
  );
}
