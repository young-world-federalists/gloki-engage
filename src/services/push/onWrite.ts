// What the app does after a member's act, for push notifications: the one line
// the issue's adapter and the "raise an issue" page call. This front stays tiny
// (it is in the first download) and returns at once: nothing here can slow or
// fail the act it follows. The rules are in send.ts, loaded only when needed.
//
// Only three methods ever send. Backing, approving and every vote send nothing:
// a message at that moment would tell the relay when a member voted.
import { pushOffered } from './config.ts';

export const SENDING_METHODS: readonly string[] = ['add_proposal', 'set_stage', 'set_property'];
/** Of the issue's properties, the two that say something about a vote's time. */
const SENDING_PROPERTIES: readonly string[] = ['vote_plan', 'secret_ballot'];

/** Acts after which the issue page may show its card: writing and moving on, never backing or voting. */
const ASKING_METHODS: readonly string[] = ['add_comment', 'add_proposal', 'set_stage'];
/** The page's own event for that; it leaves this tab for nowhere. */
export const ACTED = 'gloki-push-acted';

export interface IssueRef {
  issueId: string;
  /** Where the issue is: its creator's node and agent. */
  host: { server: string; agent: string };
  communityId?: string;
}

export interface IssueWrite extends IssueRef {
  method: string;
  values?: Record<string, unknown>;
  result?: unknown;
}

// A pilot round is an ordinary issue, written only from its own pages, and rounds
// send nothing. The address tells them apart with no read of the issue.
const onRoundPage = (): boolean => /\/(round|create-round)\//.test(globalThis.location?.pathname ?? '');

export function afterIssueWrite(write: IssueWrite): void {
  try {
    if (!pushOffered() || !write.communityId) return;
    // The issue page may now ask whether this person wants notices themselves. Never after a vote.
    if (ASKING_METHODS.includes(write.method)) globalThis.dispatchEvent?.(new Event(ACTED));
    if (!SENDING_METHODS.includes(write.method)) return;
    if (write.method === 'set_property' && !SENDING_PROPERTIES.includes(String(write.values?.key))) return;
    if (onRoundPage()) return;
    void import('./send.ts').then((send) => send.rules.write(write)).catch(() => {});
  } catch {
    // A notification is never worth an error on the act itself.
  }
}

/** After a person raised an issue (not a pilot round, which this is never called for). */
export function afterIssueCreated(issue: IssueRef): void {
  try {
    if (!pushOffered() || !issue.communityId) return;
    void import('./send.ts').then((send) => send.rules.created(issue)).catch(() => {});
  } catch {
    // As above.
  }
}
