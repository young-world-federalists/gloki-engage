// The press after a lost answer (29 Dec 2026).
//
// services/lostAnswer.ts says what became of ONE write. A form is pressed more than once: a certain "no"
// to the second press (a blocked window, "Not now") says nothing about the first, whose answer was lost
// and which may stand on the page. So what was sent is kept until it is known to be there, or until
// it is certain that no press ever sent it.
//
// The same limit as lostAnswer.ts: only for something a person writes and everyone then sees. Never for
// agreeing, backing, seconding or voting.
import { settleWrite, writeOutcome, type Settled } from './lostAnswer.ts';

type Look<T> = () => Promise<T | null | undefined | false>;
interface Pauses { pausesMs?: readonly number[] }

/** Stands for the lost answer of an earlier press, whose own error is gone (a closed sheet, a reload). */
const LOST = new Error('no result for request (an earlier press)');

/**
 * After a failed press: whether the item is there, and whether to keep that it `mayBeThere`.
 * `sentBefore`: the same words were sent by an earlier press that was never settled.
 */
export async function settlePress<T>(err: unknown, look: Look<T>, sentBefore: boolean, pauses: Pauses = {}): Promise<{ settled: Settled<T>; mayBeThere: boolean }> {
  const certainNo = writeOutcome(err) === 'notWritten';
  // This press sent nothing, but the earlier one may have: one look for it before saying "not sent".
  const settled = certainNo && sentBefore ? await settleWrite(LOST, look, { pausesMs: [] }) : await settleWrite(err, look, pauses);
  return { settled, mayBeThere: settled.state !== 'saved' && (sentBefore || !certainNo) };
}

/** What was sent and may be there: the words, and the ids that already said the same before the first press. */
export interface Sent { value: string; known: string[] }

/** `sendOnce` did not end with the item there. `settled` says what is known; `cause` is what the write threw. */
export class NotSent extends Error {
  readonly settled: Settled<unknown>;
  constructor(settled: Settled<unknown>, cause: unknown) {
    super(`Not known to be sent: ${settled.state}`, { cause });
    this.name = 'NotSent';
    this.settled = settled;
  }
}

export interface SendOnce {
  value: string;
  /** What `keep` was last given, by an earlier press, an earlier sheet or before a reload. */
  kept: Sent | null;
  keep: (sent: Sent | null) => void;
  /** The ids on the page now that say the same. Asked at the first press only. */
  onPage: () => string[];
  /** The ids that say the same, read from the contract now. It must throw when the read fails. */
  read: () => Promise<string[]>;
  send: () => Promise<void>;
}

/** Sends `value` unless an earlier press already did. Resolves once it is there; rejects with `NotSent`. */
export async function sendOnce({ value, kept, keep, onPage, read, send }: SendOnce, pauses: Pauses = {}): Promise<void> {
  const earlier = kept?.value === value ? kept : null;
  const known = earlier?.known ?? onPage();
  const look = async () => (await read()).find((id) => !known.includes(id));
  if (earlier) {
    const before = await settleWrite(LOST, look, { pausesMs: [] });
    if (before.state === 'unknown') throw new NotSent(before, LOST);
    if (before.state === 'saved') {
      keep(null);
      return;
    }
  }
  // Kept before it is sent: a reload meanwhile must not make the same words a second one.
  keep({ value, known });
  try {
    await send();
  } catch (err) {
    const { settled, mayBeThere } = await settlePress(err, look, earlier !== null, pauses);
    if (!mayBeThere) keep(null);
    if (settled.state !== 'saved') throw new NotSent(settled, err);
    return;
  }
  keep(null);
}
