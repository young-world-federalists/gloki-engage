// A write whose answer was lost (29 Dec 2026).
//
// A write can reach the node and be saved while its answer never comes back: no event within 60 s,
// the node's window closed after signing, a dropped connection. Told "Try again", the person makes a
// second cause, solution, note or issue, and none can be deleted. So a form that adds something
// asks here after a failed write: did it certainly not happen, or may it have? In the second case it
// looks for the item before it says anything.
//
// Only for something a person writes and everyone then sees (a cause, a reply, a solution, a note, an issue).
// Never after seconding, backing, approving or voting: nothing may be read because someone did that.
import type { TFunction } from '../i18n';
import { errorCode, errorKind, errorText } from './errorText.ts';

export type WriteOutcome = 'notWritten' | 'maybeWritten';

// services/ibc.ts gives these codes only to what never reached the ledger: the window was blocked or
// never opened, nobody is signed in, the contract reverted, there is no such contract, or the node turned the
// request away for its time (the device's clock is wrong; nothing was done).
const NOT_WRITTEN_CODES = new Set(['blocked', 'dismissed', 'signed-out', 'refused', 'not-found', 'clock']);

const NOT_WRITTEN_WORDS = [
  /^execution reverted/i,
  // The node decided on the deploy, and the answer is no.
  /^deploy failed:/i,
  // The node's page: "Not now".
  /^the user (denied|did not approve)/i,
  /blocked the approval window|approval window was blocked/i,
  // A silent call the node wants the person for: it signed nothing.
  /needs (your approval|the user)\b/i,
  /^Not signed in/i,
  /^no such contract/i,
  /^unknown method/i,
];

/** Every node that holds the contract could not even be connected to, so nothing was sent to any. */
function neverConnected(message: string): boolean {
  const [, hosts] = /^no host answered: ([\s\S]+)$/i.exec(message) ?? [];
  return !!hosts && hosts.split('\n').every((line) => /\bdial tcp\b/.test(line));
}

/**
 * What a caught error of ONE `contractWrite`, `write` or `deploy` says about that write.
 * 'maybeWritten' whenever it is not certain, a closed window and a lost connection included.
 * Of several writes in a row it speaks only of the one that threw: the ones before it are saved.
 */
export function writeOutcome(err: unknown): WriteOutcome {
  const code = errorCode(err);
  if (code) return NOT_WRITTEN_CODES.has(code) ? 'notWritten' : 'maybeWritten';
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return NOT_WRITTEN_WORDS.some((words) => words.test(message)) || neverConnected(message) ? 'notWritten' : 'maybeWritten';
}

export type Settled<T> =
  /** It is there: treat it as sent. */
  | { state: 'saved'; item: T }
  /** It is not there: it is safe to offer to try again. */
  | { state: 'notSaved' }
  /** Nobody knows: keep what the person wrote, and tell them to look first. */
  | { state: 'unknown' };

// Longer than the 2 s for which the same read shares one answer (services/ibc.ts), so each look is a
// new one; and a write can land a moment after its window was closed.
const PAUSES_MS: readonly number[] = [2500, 2500];
const LOOK_MS = 15_000;

function inTime<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The look timed out')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/**
 * After a failed write, whether the item is there. `look` reads again and gives the person's own new
 * item, or null (undefined, false) when it is not there; it must throw when the read fails.
 * It looks up to three times, over about five seconds, and not at all when the write certainly did
 * not happen. Never throws.
 */
export async function settleWrite<T>(
  err: unknown,
  look: () => Promise<T | null | undefined | false>,
  { pausesMs = PAUSES_MS, lookMs = LOOK_MS }: { pausesMs?: readonly number[]; lookMs?: number } = {},
): Promise<Settled<T>> {
  if (writeOutcome(err) === 'notWritten') return { state: 'notSaved' };
  // The last look decides: only an answer without the item says that it is not there.
  let answered = false;
  for (let i = 0; i <= pausesMs.length; i++) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, pausesMs[i - 1]));
    try {
      const item = await inTime(Promise.resolve().then(look), lookMs);
      if (item) return { state: 'saved', item };
      answered = true;
    } catch (failed) {
      console.error('[settleWrite]', failed);
      answered = false;
    }
  }
  return { state: answered ? 'notSaved' : 'unknown' };
}

/** The sentence for a write that did not end well (`notSaved` or `unknown`). Use it in place of `errorText`. */
export function failureText(settled: Settled<unknown>, err: unknown, t: TFunction): string {
  if (settled.state === 'unknown') {
    return t('error.unconfirmed', 'We could not confirm that this was saved. Look before you send it again.');
  }
  // It was looked for and is not there, so "we do not know if it went through" is no longer true.
  const kind = errorKind(err);
  return kind === 'windowClosed' || kind === 'unsure' || kind === 'noAnswer' ? t('error.generic', 'That did not go through. Try again.') : errorText(err, t);
}
