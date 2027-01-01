// The encrypted copy of a person's messages on their own node (Backup.sol), for
// those who chose one: the words opened and sent here, never a device's keys or
// a session. Whoever has the recovery code and the node's records can read it.
import { BACKUP } from '../contractSources';
import { deploy, myContracts, read, write } from '../ibc';
import { fromHex, utf8 } from '../crypto/index';
import { CHUNK_ROOM, openChunk, sealChunk } from './crypto';
import { loadState, rowsAfter, updateState, type Row } from './store';

export interface CopyOwner {
  me: string;
  root: string;
  /** Names the key the copy belongs to: starting again makes another one. */
  keyId: string;
}

/** Runs a write, from a click or quietly. */
type Step = <T>(step: (quiet: boolean) => Promise<T>) => Promise<T>;

interface Found {
  contract: string;
  count: number;
  open: boolean;
}

/** The copy made under this key, if there is one. */
async function find(o: CopyOwner): Promise<Found | null> {
  const mine = (await myContracts(false, BACKUP.contractName))
    .filter((c) => c.role === 'partner' && (c.contract ?? '').split(':').pop() === BACKUP.contractName)
    .map((c) => c.id)
    .sort();
  for (const contract of mine) {
    const state = await read(contract, 'get_state');
    const named = state as Record<string, unknown>;
    const [key, count, open] = Array.isArray(state) ? (state as unknown[]) : [named.key, named.count, named.isOpen];
    if (String(key).toLowerCase() === o.keyId.toLowerCase()) return { contract, count: Number(count) || 0, open: open === true };
  }
  return null;
}

/** From a click. Goes on where it stopped, if it was on before. */
export async function startCopy(o: CopyOwner, trusted: Step): Promise<void> {
  const found = await find(o);
  if (found && !found.open) await trusted((quiet) => write(found.contract, 'set_open', { on: true }, { quiet }));
  const contract = found?.contract
    ?? (await trusted((quiet) => deploy({ ...BACKUP, name: 'Backup', args: { key: o.keyId }, quiet })));
  await updateState(o.me, (d) => {
    d.copy = { ...d.copy, contract, index: found?.count ?? 0 };
  });
}

/** Asks the node which copy there is: another device may have started it, or an earlier stop have landed. */
export async function stopCopy(o: CopyOwner, trusted: Step): Promise<void> {
  const found = await find(o);
  if (found?.open) await trusted((quiet) => write(found.contract, 'set_open', { on: false }, { quiet }));
  await updateState(o.me, (d) => {
    d.copy.contract = null;
  });
}

/** One row in a chunk: thread, whether the owner wrote it, number, time, words. */
type Line = [thread: string, mine: 0 | 1, seq: number, sentAt: number, text: string];

const placeIn = (row: Pick<Row, 'thread' | 'mine' | 'seq'>): string => `${row.thread.toLowerCase()} ${row.mine ? 1 : 0} ${row.seq}`;

const isLine = (v: unknown): v is Line =>
  Array.isArray(v) && typeof v[0] === 'string' && (v[1] === 0 || v[1] === 1) && Number.isInteger(v[2])
  && Number.isInteger(v[3]) && typeof v[4] === 'string';

/** Writes what is new since the last chunk. */
export async function saveCopy(o: CopyOwner): Promise<void> {
  for (;;) {
    const { copy } = await loadState(o.me);
    if (!copy.contract) return;
    const rows = await rowsAfter(o.me, copy.cursor, 100);
    if (!rows.length) return;
    const lines: Line[] = [];
    let size = 2;
    let cursor = copy.cursor;
    for (const row of rows) {
      if (row.text !== undefined) {
        const line: Line = [row.thread, row.mine ? 1 : 0, row.seq, row.sentAt, row.text];
        const more = utf8(JSON.stringify(line)).length + 1;
        if (size + more > CHUNK_ROOM) break;
        size += more;
        lines.push(line);
      }
      cursor = row.n;
    }
    let index = copy.index;
    if (lines.length) {
      // A chunk that landed without this browser hearing of it stays: the same rows twice do no harm.
      const found = await find(o);
      // Stopped on another device, or a stop whose answer was lost: it takes nothing more.
      if (found && !found.open) {
        await updateState(o.me, (d) => {
          d.copy.contract = null;
        });
        return;
      }
      index = Math.max(index, found?.count ?? 0);
      const chunk = sealChunk(fromHex(o.root), copy.contract, index, utf8(JSON.stringify(lines)));
      await write(copy.contract, 'add', { index, chunk }, { quiet: true });
      index += 1;
    }
    await updateState(o.me, (d) => {
      Object.assign(d.copy, { index, cursor });
    });
  }
}

/**
 * Brings the words back into an empty browser. A chunk is encrypted for its place,
 * so the first one that is missing or moved ends it, and that is said.
 */
export async function restoreCopy(o: CopyOwner): Promise<void> {
  const found = await find(o);
  if (!found) {
    await updateState(o.me, (d) => {
      d.toRestore = false;
    });
    return;
  }
  // What this browser holds, in the order it was added.
  const here = new Map<string, number>();
  for (let n = 0; ;) {
    const rows = await rowsAfter(o.me, n, 500);
    if (!rows.length) break;
    for (const row of rows) {
      n = row.n;
      if (!here.has(placeIn(row))) here.set(placeIn(row), row.text === undefined ? 0 : row.n);
    }
  }
  const inCopy = new Set<string>();
  let until = 0;
  let index = 0;
  while (index < found.count) {
    const page = await read(found.contract, 'get_chunks', { from: index, limit: 10 });
    const rows: Row[] = [];
    let opened = 0;
    for (const sealed of Array.isArray(page) ? page : []) {
      try {
        const lines: unknown = JSON.parse(new TextDecoder().decode(openChunk(fromHex(o.root), found.contract, index + opened, String(sealed))));
        for (const line of Array.isArray(lines) ? lines.filter(isLine) : []) {
          const row = { thread: line[0], mine: line[1] === 1, seq: line[2], sentAt: line[3], text: line[4] };
          inCopy.add(placeIn(row));
          if (!here.has(placeIn(row))) rows.push(row);
          until = Math.max(until, Math.min(line[3] * 1000, Date.now()));
        }
      } catch {
        break;
      }
      opened++;
    }
    await updateState(o.me, (_d, add) => rows.forEach(add));
    index += opened;
    if (!opened) break;
  }
  // The first row held here that is not in the copy (0: one without words, which never goes there).
  const missing = [...here].filter(([place, n]) => n > 0 && !inCopy.has(place)).map(([, n]) => n);
  const more = [...inCopy].some((place) => !here.has(place));
  await updateState(o.me, (d) => {
    // What came back is in the copy already; what this browser had before may not be.
    const cursor = missing.length ? missing.reduce((a, b) => Math.min(a, b)) - 1 : d.rows;
    d.copy = { contract: found.open ? found.contract : null, index: found.count, cursor };
    d.toRestore = false;
    // Said when there is something to say: words came back, or not all of them did.
    if (more || !here.size || index < found.count) d.restored = { until, whole: index === found.count };
  });
}
