// The words the message screens and the message services share.
// The protocol: docs/MESSAGES.md. The contracts: PersonCard.sol, Inbox.sol, Conversation.sol.

/**
 * Whether this person can use messages in this browser.
 * - `off`: they have not turned messages on (or turned them off).
 * - `needs-code`: they are on, but this browser does not hold the key.
 * - `elsewhere`: this browser holds the key, but another device reads the messages now.
 * - `unreachable`: their own node did not answer.
 */
export type MessagesStatus = 'loading' | 'off' | 'needs-code' | 'elsewhere' | 'on' | 'unreachable';

/** Whether another person can be written to, and why not. */
export type CanWrite =
  | 'yes' // a conversation is open
  | 'request' // a first message, up to 500 characters
  | 'waiting' // a request was sent and not answered
  | 'they-asked' // their request waits for an answer
  | 'not-on' // they have not turned messages on (or turned them off)
  | 'no-shared-community'
  | 'blocked' // the reader blocked them
  | 'key-changed' // sending waits for the reader's answer to the warning
  | 'unreachable'
  | 'self';

/** Someone's first message, waiting for an answer. */
export interface MessageRequest {
  from: string;
  thread: string;
  text: string;
  /** When it reached the inbox, in ms. */
  at: number;
  /** A members-only community the reader and the sender are both in: its name. */
  community: string | null;
  /** A conversation set aside by starting again, not a new request: `text` is ''. */
  reopened: boolean;
}

export type Delivery = 'sent' | 'waiting' | 'sending';

/** One line of a conversation, oldest first. */
export type ConversationLine =
  | { kind: 'message'; id: string; mine: boolean; text: string; at: number; delivery: Delivery }
  /** `not-yet`: it waits for the reader's answer to the key warning, or for a newer app before it. */
  | { kind: 'unreadable'; id: string; mine: boolean; at: number; reason: 'cannot-open' | 'newer-app' | 'not-yet' }
  /** One or more in a row whose words only another device of the reader had. */
  | { kind: 'elsewhere'; id: string; from: 'me' | 'them' | 'both'; at: number }
  | { kind: 'key-changed'; id: string; at: number }
  /** The other person's messages are read on another device since. */
  | { kind: 'device-changed'; id: string; at: number };

export interface ConversationSummary {
  peer: string;
  thread: string;
  /** Messages from the other person that this browser has not shown yet. */
  unread: number;
  /** When the last message known here was stored, in ms. A blocked person's hidden ones do not count. */
  lastAt: number;
  /** The reader blocked this person. */
  blocked: boolean;
}

export interface ConversationView {
  peer: string;
  thread: string | null;
  lines: ConversationLine[];
  canWrite: CanWrite;
  /** Whether there are messages before the first line. */
  hasEarlier: boolean;
  /** This browser could not take new messages in. They are not lost: it tries again. */
  stuck: boolean;
  /**
   * The server that keeps the conversation, or the reader's own, did not answer:
   * the lines are what this browser keeps, and what waits. `stuck` is true then too.
   */
  hostAway?: boolean;
  /** Their server no longer shows something read here before: the lines are this browser's own. */
  taken?: boolean;
}

export interface DeviceNotice {
  /** When another device took over, in ms, where the status is `elsewhere`. */
  elsewhereSince: number | null;
  /** Another device used this person's messages, though not by a switch made here. */
  alarm: boolean;
  /** What came back from the copy: messages up to `until` (ms), or not all of it. */
  restored: { until: number; whole: boolean } | null;
  /** Whether an encrypted copy is kept. `stopped`: nothing is added, and what is in it can still come back. */
  copy: 'none' | 'on' | 'stopped';
  /** The copy could not be started, stopped or read yet: it is tried again at each look. */
  copyWaits: boolean;
}

/** A first message of the reader's own that nobody answered yet. */
export interface SentRequest {
  to: string;
  at: number;
  /** It reached the other person's server. */
  delivered: boolean;
}

export interface SafetyCode {
  /** The reader's own 30 digits, in groups of five. */
  mine: string;
  theirs: string;
  /** When the reader said the two matched, in ms. */
  comparedAt: number | null;
}

/** The most characters (code points) a first message and any later one may have. */
export const MAX_REQUEST_CHARS = 500;
export const MAX_MESSAGE_CHARS = 2000;
