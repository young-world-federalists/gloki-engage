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

interface Found {
  contract: string;
  count: number;
  open: boolean;
}

/** The copy made under this key, if there is one. */
async function find(o: CopyOwner): Promise<Found | null> {
  const mine = (await myContracts())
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
export async function startCopy(o: CopyOwner, trusted: <T>(step: (quiet: boolean) => Promise<T>) => Promise<T>): Promise<void> {
  const found = await find(o);
  if (found && !found.open) await trusted((quiet) => write(found.contract, 'set_open', { on: true }, { quiet }));
  const contract = found?.contract
    ?? (await trusted((quiet) => deploy({ ...BACKUP, name: 'Backup', args: { key: o.keyId }, quiet })));
  await updateState(o.me, (d) => {
    d.copy = { ...d.copy, contract, index: found?.count ?? 0 };
  });
}

export async function stopCopy(o: CopyOwner): Promise<void> {
  const { copy } = await loadState(o.me);
  if (copy.contract) await write(copy.contract, 'set_open', { on: false });
  await updateState(o.me, (d) => {
    d.copy.contract = null;
  });
}

/** One row in a chunk: thread, whether the owner wrote it, number, time, words. */
type Line = [thread: string, mine: 0 | 1, seq: number, sentAt: number, text: string];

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
      index = Math.max(index, (await find(o))?.count ?? 0);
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
  if (!found) return;
  const before = await loadState(o.me);
  // Nothing here that is not in the copy: what comes back need not go there again.
  const saved = before.copy.contract === found.contract ? before.copy.cursor === before.rows : before.rows === 0;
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
          rows.push({ thread: line[0], mine: line[1] === 1, seq: line[2], sentAt: line[3], text: line[4] });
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
  await updateState(o.me, (d) => {
    // What came back is in the copy already; what this browser had before may not be.
    d.copy = { contract: found.open ? found.contract : null, index: found.count, cursor: saved ? d.rows : 0 };
    d.restored = { until, whole: index === found.count };
  });
}
