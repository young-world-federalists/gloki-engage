import type { Comment, CommentVote } from '../components/collaboration/flows/discussion/discussionApi';
import { withoutPledges } from '../services/pathway/pledges.ts';

/**
 * Causes of an issue (S35, rulings D4/D5; pathway redesign W1-C). A cause is a
 * ROOT comment of the issue's discussion; a reply is conversation, and the
 * contract refuses agreeing or disagreeing with a reply. A pledge on the result
 * is kept as a root comment too, and is never a cause. Pure; no I/O.
 */

/** How many causes the Solutions step shows as "Main causes", and lists first to someone writing a solution. */
export const TOP_CAUSES_ALIGN = 5;
/** The older threads (write-together drafts, the collab discussion) still mark the top 15 with "#n". */
export const TOP_CAUSES_CARRIED = 15;

export interface VoteTally { up: number; down: number }
export interface CauseRank { comment: Comment; up: number; down: number; score: number; rank: number }

export function tallyVotes(votes: CommentVote[]): Record<string, VoteTally> {
  const out: Record<string, VoteTally> = {};
  for (const v of votes) {
    const t = (out[v.commentId] ||= { up: 0, down: 0 });
    if (v.direction === 'up') t.up += 1; else t.down += 1;
  }
  return out;
}

export function myVote(votes: CommentVote[], publicKey: string, commentId: string): 'up' | 'down' | null {
  const v = votes.find((x) => x.voter === publicKey && x.commentId === commentId);
  return v ? v.direction : null;
}

/** score = up − down; ties → older first; deleted roots excluded. rank is 1-based. */
export function rankCauses(comments: Comment[], votes: CommentVote[]): CauseRank[] {
  const tally = tallyVotes(votes);
  return withoutPledges(comments)
    .filter((c) => !c.parentId && !c.deleted)
    .map((c) => { const t = tally[c.id] ?? { up: 0, down: 0 }; return { comment: c, up: t.up, down: t.down, score: t.up - t.down, rank: 0 }; })
    .sort((a, b) => b.score - a.score || a.comment.timestamp - b.comment.timestamp)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** The root an item belongs to: itself for a cause, the top of its chain for a reply (any depth). */
function rootOf(comment: Comment, byId: Map<string, Comment>): Comment {
  let at = comment;
  const seen = new Set<string>([at.id]);
  while (at.parentId) {
    const up = byId.get(at.parentId);
    if (!up || seen.has(up.id)) break; // a parent that is gone, or a loop: stop where we are
    seen.add(up.id);
    at = up;
  }
  return at;
}

/**
 * Every cause's replies, one level: a reply to a reply (written before replies
 * were one level) is listed flat under the cause its chain starts from. Oldest
 * first; deleted replies are left out (deleting takes a reply off the page).
 * A reply whose chain does not reach a cause is left out too.
 */
export function repliesByCause(all: Comment[]): Map<string, Comment[]> {
  const comments = withoutPledges(all);
  const byId = new Map(comments.map((c) => [c.id, c] as const));
  const out = new Map<string, Comment[]>();
  for (const c of comments) {
    if (!c.parentId || c.deleted) continue;
    const root = rootOf(c, byId);
    if (root.parentId) continue;
    const list = out.get(root.id);
    if (list) list.push(c);
    else out.set(root.id, [c]);
  }
  for (const list of out.values()) list.sort((a, b) => a.timestamp - b.timestamp || (a.id < b.id ? -1 : 1));
  return out;
}

export type CauseSort = 'top' | 'newest';

/**
 * The causes a list shows, in its order. A deleted cause stays (as "Deleted by
 * its writer") only while it still has replies, so they keep their context;
 * with none it goes. 'top' ("Most agreed"): agrees minus disagrees, then older
 * first, the order of {@link rankCauses}; 'newest': newest first.
 */
export function orderCauses(all: Comment[], votes: CommentVote[], sort: CauseSort): Comment[] {
  const comments = withoutPledges(all);
  const replies = repliesByCause(comments);
  const roots = comments.filter((c) => !c.parentId && (!c.deleted || (replies.get(c.id)?.length ?? 0) > 0));
  if (sort === 'newest') return roots.sort((a, b) => b.timestamp - a.timestamp || (a.id < b.id ? -1 : 1));
  const tally = tallyVotes(votes);
  const score = (c: Comment) => (tally[c.id]?.up ?? 0) - (tally[c.id]?.down ?? 0);
  return roots.sort((a, b) => score(b) - score(a) || a.timestamp - b.timestamp || (a.id < b.id ? -1 : 1));
}

/** "4 causes · 6 replies": the causes and replies on the page (not deleted). */
export function causeCounts(all: Comment[]): { causes: number; replies: number } {
  const comments = withoutPledges(all);
  let causes = 0;
  const replies = [...repliesByCause(comments).values()].reduce((n, list) => n + list.length, 0);
  for (const c of comments) if (!c.parentId && !c.deleted) causes += 1;
  return { causes, replies };
}
