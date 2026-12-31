// What the relay keeps on disk: for each mailbox the devices registered in it
// and the messages scheduled for later, nothing else. No time of registration
// beyond the expiry day, no record of anything sent.
import { open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

const WRITE_AFTER_MS = 200;

const sorted = (map) => [...map].sort(([a], [b]) => (a < b ? -1 : 1));

/**
 * Reads the state file and keeps it up to date. `mailboxes` is
 * Map(mailbox -> { regs: Map(reg -> device), slots: Map(slot -> item) }).
 * Call save() after a change: changes made close together share one write.
 */
export async function openStore(dir) {
  const path = join(dir, 'state.json');
  const mailboxes = new Map();
  try {
    // A state file that cannot be read stops the relay: writing over it would forget everyone.
    const read = JSON.parse(await readFile(path, 'utf8'));
    for (const [mailbox, box] of Object.entries(read.mailboxes)) {
      mailboxes.set(mailbox, { regs: new Map(Object.entries(box.regs)), slots: new Map(Object.entries(box.slots)) });
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  let writable = true;
  let dirty = false;
  let timer = null;
  let writing = Promise.resolve();

  async function writeNow() {
    if (!dirty) return;
    dirty = false;
    const out = {};
    // In the order of the ids, so the file says nothing of who came when.
    for (const [mailbox, box] of sorted(mailboxes)) {
      if (box.regs.size === 0 && box.slots.size === 0) mailboxes.delete(mailbox);
      else out[mailbox] = { regs: Object.fromEntries(sorted(box.regs)), slots: Object.fromEntries(sorted(box.slots)) };
    }
    try {
      const file = await open(`${path}.new`, 'w', 0o600);
      try {
        await file.writeFile(JSON.stringify({ v: 1, mailboxes: out }) + '\n');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(`${path}.new`, path);
      writable = true;
    } catch (err) {
      if (writable) console.error(`the state file could not be written (${err.code ?? err.name})`);
      writable = false;
      dirty = true; // tried again with the next change, tick or stop
    }
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    writing = writing.then(writeNow);
    return writing;
  }

  function save() {
    dirty = true;
    timer ??= setTimeout(() => void flush(), WRITE_AFTER_MS);
  }

  // Written once at the start, so a folder that cannot be written shows at once.
  dirty = true;
  await flush();

  return {
    mailboxes,
    save,
    flush,
    writable: () => writable,
    /** The mailbox's entry; `make` adds an empty one when there is none. */
    box(mailbox, make = false) {
      let box = mailboxes.get(mailbox);
      if (!box && make) {
        box = { regs: new Map(), slots: new Map() };
        mailboxes.set(mailbox, box);
      }
      return box;
    },
  };
}
