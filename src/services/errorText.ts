// One way to say that something failed (22 Dec 2026).
//
// A screen never shows the text of an exception: it is English, written for
// developers, and can carry an address or a contract's own words. A screen says
// what did not happen, keeps what the person typed or chose, and ends with one
// plain sentence from `errorText` in the reader's language. The exception itself
// goes to the console through `reportError`.
//
// `errorKind` reads the `code` that `services/ibc.ts` and `services/forum.ts`
// put on what they throw, and falls back to the wording of older throws.
import type { TFunction } from '../i18n';

export type ErrorKind = 'network' | 'windowClosed' | 'popupBlocked' | 'signedOut' | 'notFound' | 'alreadyVoted' | 'declined' | 'refused' | 'unsure' | 'noAnswer' | 'otherAccount' | 'clock' | 'askLimit' | 'noFounder' | 'notFounder' | 'notStarted' | 'alreadyStarted' | 'placeTaken' | 'placeMoved' | 'placeFree' | 'tooLong' | 'generic';

/** The codes thrown errors carry (`coded` below). */
export type ErrorCode = 'blocked' | 'closed' | 'dismissed' | 'signed-out' | 'not-found' | 'refused' | 'unreachable' | 'no-answer' | 'other-account' | 'forum-not-open' | 'too-late' | 'time-ran-out' | 'clock' | 'slow-line';

/** An Error with a code a screen can act on. The message stays for the console. */
export function coded(message: string, code: ErrorCode, cause?: unknown): Error & { code: ErrorCode } {
  const err = new Error(message, cause === undefined ? undefined : { cause }) as Error & { code: ErrorCode };
  err.code = code;
  return err;
}

/** The code on an error, or on the error it wraps. */
export function errorCode(err: unknown): string | undefined {
  let at: unknown = err;
  for (let depth = 0; depth < 4 && at && typeof at === 'object'; depth++) {
    const code = (at as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
    at = (at as { cause?: unknown }).cause;
  }
  return undefined;
}

/**
 * The node's words for a signed request whose time is more than a minute from its own clock
 * (ibc-go, dispatcher/auth.go). Nothing of it was done, and it says nothing about the session.
 */
const WRONG_TIME = /query expired|its time is wrong/i;

/** Whether the node turned a request away for its time: also true for the text of such an error. */
export function isWrongTime(err: unknown): boolean {
  return errorCode(err) === 'clock' || WRONG_TIME.test(err instanceof Error ? err.message : String(err ?? ''));
}

/**
 * Whether an answer from the node started to arrive and then stopped: the connection on the
 * person's side is too weak or broke on the way (`ibc.ts`, the list of contracts). It is also
 * unreachable (`isUnreachable`): the session is as good as before. Also true for the text of
 * such an error, which is all the store keeps.
 */
export function isSlowLine(err: unknown): boolean {
  return errorCode(err) === 'slow-line' || /\bslow line\b/i.test(err instanceof Error ? err.message : String(err ?? ''));
}

/**
 * Whether an error says that the node could not be reached: no connection, no
 * answer in time, or an answer that is not the node's own (the proxy in front
 * of it answers a restart with an empty page, which the client cannot read as
 * JSON). Also a request turned away for its time (`isWrongTime`): the session is as good as before.
 * Also true for the text of such an error, which is all the store keeps.
 * Any TypeError or SyntaxError counts, a fault in the app's own code too: a session kept for nothing does less harm than one lost.
 */
export function isUnreachable(err: unknown): boolean {
  if (err instanceof TypeError || err instanceof SyntaxError || errorCode(err) === 'unreachable' || isWrongTime(err) || isSlowLine(err)) return true;
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /failed to fetch|networkerror|load failed|timed? ?out|in time|\bunreachable\b|^SyntaxError\b/i.test(message);
}

/**
 * Why a kept session could not be resumed, or null when the session itself ended. A wrong clock and a slow
 * line count as "not reached" for the session (`isUnreachable`), but the person has something to put right, so the
 * words differ (components/identity/ResumeFailed.tsx).
 */
export type ResumeFailure = 'clock' | 'slowLine' | 'unreachable';
export function resumeFailure(err: unknown): ResumeFailure | null {
  if (isWrongTime(err)) return 'clock';
  if (isSlowLine(err)) return 'slowLine';
  return isUnreachable(err) ? 'unreachable' : null;
}

const BY_CODE: Record<string, ErrorKind> = {
  blocked: 'popupBlocked',
  closed: 'windowClosed',
  dismissed: 'declined',
  'signed-out': 'signedOut',
  'not-found': 'notFound',
  refused: 'refused',
  unreachable: 'network',
  'slow-line': 'network',
  'no-answer': 'noAnswer',
  'other-account': 'otherAccount',
  clock: 'clock',
};

const OWN_WORDS: [RegExp, ErrorKind][] = [
  [/You have asked as many people as you can/, 'askLimit'],
  [/No founder is named yet/, 'noFounder'],
  [/Only the named founder can start verification/, 'notFounder'],
  [/Verification has not started/, 'notStarted'],
  [/Verification has already started/, 'alreadyStarted'],
  [/Someone else is being verified right now/, 'placeTaken'],
  [/Someone else holds the place now/, 'placeMoved'],
  [/Nobody holds the place now/, 'placeFree'],
  // Several contracts say it, of a text or an address.
  [/(^|: )Too long$/, 'tooLong'],
];

export function errorKind(err: unknown): ErrorKind {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  // A vote that is already in is final: "try again" can never work, so it has its own sentence.
  if (/already voted/i.test(message)) return 'alreadyVoted';
  // The verified list's own refusals (GlokiVerification.sol, ApplicationSettings.sol,
  // verificationRegistry.ts): reloading the page changes nothing for any of them.
  const known = OWN_WORDS.find(([words]) => words.test(message));
  if (known) return known[1];
  const code = errorCode(err);
  if (code && BY_CODE[code]) return BY_CODE[code];
  if (WRONG_TIME.test(message)) return 'clock';
  // The request was sent and the node took it, but its outcome never came (60 s, @ouripoupko/ibc `submit`):
  // it may well be saved, so it must not read as "did not go through" (services/lostAnswer.ts).
  if (/^no result for request/i.test(message)) return 'unsure';
  // The person's node passes a call on to the node that holds the contract. When that one is down the
  // answer ends in "connection refused": nobody refused anything, the node is away.
  if (/no host answered|\bdial tcp\b|connection refused/i.test(message)) return 'network';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'network';
  if (err instanceof TypeError && /fetch|network|load failed/i.test(message)) return 'network';
  if (/timed out|in time|unreachable|Failed to fetch|NetworkError|Load failed/i.test(message)) return 'network';
  if (/approval window was closed/i.test(message)) return 'windowClosed';
  if (/blocked the approval window|approval window was blocked/i.test(message)) return 'popupBlocked';
  if (/Not signed in|did not sign you in/i.test(message)) return 'signedOut';
  // "Not now" in the node's window: the person's own choice, not a refusal by the network.
  if (/user denied|did not approve/i.test(message)) return 'declined';
  if (/no such contract/i.test(message)) return 'notFound';
  if (/refused|revert|denied|did not deploy|did not send/i.test(message)) return 'refused';
  return 'generic';
}

/** One plain sentence in the reader's language. Never the exception's own text. */
export function errorText(err: unknown, t: TFunction): string {
  switch (errorKind(err)) {
    case 'network':
      return t('error.network', 'Check your connection and try again.');
    case 'clock':
      return t('error.clock', 'The date or time on this device seems to be wrong, so the network did not accept this. Set the date and time to automatic in the settings of your device, then try again.');
    case 'windowClosed':
      return t('error.windowClosed', 'The window on your node was closed before we got an answer. We do not know if it went through. Reload the page to check before you try again.');
    case 'noAnswer':
      return t('error.noAnswer', 'We did not get an answer. We do not know if it went through. Check your connection, then reload the page to see before you try again.');
    case 'otherAccount':
      return t('error.otherAccount', 'You approved this with a different account from the one you use here, so it was not done for this account. Your node’s window still shows the other account. Open your node’s own page, press “Sign out” there, then come back here and try again.');
    case 'popupBlocked':
      return t('error.popupBlocked', 'Your browser blocked the window from your node. Press the button again.');
    case 'signedOut':
      return t('error.signedOut', 'You are signed out. Sign in again, then try once more.');
    case 'notFound':
      return t('error.notFound', 'This was not found on the network. It may come from an older version of the app.');
    case 'alreadyVoted':
      return t('error.alreadyVoted', 'Your vote is already recorded. You cannot vote again.');
    case 'askLimit':
      return t('error.askLimit', 'You have asked 50 people, the most one person can ask at a time. Take back one of your requests under “People you asked”, then ask again.');
    case 'noFounder':
      return t('error.noFounder', 'The project team has not named the first person yet, so nobody can start.');
    case 'notFounder':
      return t('error.notFounder', 'Only the person the project team has named can start this, and that is not this account. Nothing was changed.');
    case 'notStarted':
      return t('error.notStarted', 'Nobody is verified on this network yet, so nobody can vouch for you. Come back once the project team has started.');
    case 'alreadyStarted':
      return t('error.alreadyStarted', 'The list of verified people has already been started, perhaps from another window. It was not started a second time. This page shows how things stand now.');
    case 'placeTaken':
      return t('error.placeTaken', 'Someone else is being verified now. While fewer than four people are verified, only one person can be verified at a time. Try again when the place is free.');
    case 'placeMoved':
      return t('error.placeMoved', 'Someone else holds the place now, so nothing was changed. Look at who it is before you free it.');
    case 'placeFree':
      return t('error.placeFree', 'The place is already free, so there was nothing to change.');
    case 'tooLong':
      return t('error.tooLong', 'A text or an address in this is longer than the network takes, so it was not saved.');
    case 'declined':
      return t('error.declined', 'You did not approve this in the window from your node, so it was not sent.');
    case 'refused':
      return t('error.refused', 'The network did not accept this. Reload the page to see where it stands.');
    case 'unsure':
      return t('error.unsure', 'We did not get an answer. Look before you send it again.');
    default:
      return t('error.generic', 'That did not go through. Try again.');
  }
}

/**
 * `errorText` after a sentence that says what did not happen (`notDone`, given that text to end with).
 * Where nobody knows whether it went through, that sentence could be false and would contradict the
 * next one: then the plain sentence stands alone.
 */
export function failureText(err: unknown, t: TFunction, notDone: (error: string) => string): string {
  const error = errorText(err, t);
  return ['noAnswer', 'windowClosed'].includes(errorKind(err)) ? error : notDone(error);
}

/** For the console only. Nothing on screen. */
export function reportError(tag: string, err: unknown): void {
  console.error(`[${tag}]`, err);
}
