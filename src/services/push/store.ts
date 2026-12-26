// What push notifications keep on this device: the IndexedDB `gloki-push`, which
// the app and the service worker (public/push-sw.js) both read. Change a name or
// a shape here and there together.
//   kv      `on`, `showNames`, `lang`, `words`, `agent`, `endpoint`, `stale`, `open`
//   boxes   by mailbox: one registration for each members-only community
//   issues  by issue id (lower case): its title, for notices that name it
//   seen    by message id: when the worker showed it (the worker writes it)
export type StoreName = 'kv' | 'boxes' | 'issues' | 'seen';

export interface Box {
  mailbox: string;
  communityId: string;
  name?: string;
  sealKey: CryptoKey;
  /** This device in this mailbox, and the secret that lets it change that. */
  reg: string;
  secret: string;
  /** Seconds: until when the relay keeps it. */
  exp: number;
  /** Milliseconds: when it was last registered. */
  at: number;
}

const DB = 'gloki-push';
const STORES: readonly StoreName[] = ['kv', 'boxes', 'issues', 'seen'];

let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!request.result.objectStoreNames.contains(name)) {
          request.result.createObjectStore(name, name === 'boxes' ? { keyPath: 'mailbox' } : undefined);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
}

async function run<T>(name: StoreName, mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const open = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = open.transaction(name, mode);
    const request = act(tx.objectStore(name));
    tx.oncomplete = () => resolve(request.result as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const get = <T>(name: StoreName, key: string): Promise<T | undefined> => run<T | undefined>(name, 'readonly', (s) => s.get(key));
export const all = <T>(name: StoreName): Promise<T[]> => run<T[]>(name, 'readonly', (s) => s.getAll());
/** `key` is left out for `boxes`, which take it from the value. */
export const put = (name: StoreName, value: unknown, key?: string): Promise<unknown> => run(name, 'readwrite', (s) => s.put(value, key));
export const remove = (name: StoreName, key: string): Promise<unknown> => run(name, 'readwrite', (s) => s.delete(key));
export const clear = (name: StoreName): Promise<unknown> => run(name, 'readwrite', (s) => s.clear());
