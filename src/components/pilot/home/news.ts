import { rules, type Draft, type RoundComment } from '../../../services/pilot';

// What brings a writer back, worked out from the round's own lists: who
// co-signed their drafts, who answered them, and which draft they co-signed
// has a new text. Pure.

const cosigned = (draft: Draft, agent: string) => draft.cosigners.some((s) => rules.sameAgent(s.agent, agent));

/** Each co-signature on this person's current drafts, as `<draft>:<agent>`. */
export function signaturesFor(drafts: Draft[], me: string): string[] {
  return rules.draftsOf(drafts, me).flatMap((d) => d.cosigners
    .filter((s) => !rules.sameAgent(s.agent, me))
    .map((s) => `${d.id}:${s.agent.toLowerCase()}`));
}

/** Comments by others on a draft of this person, or below a comment of theirs. */
export function answersTo(comments: RoundComment[], drafts: Draft[], me: string): RoundComment[] {
  const mine = new Set(drafts.filter((d) => rules.sameAgent(d.author, me)).map((d) => d.id));
  const byId = new Map(comments.map((c) => [c.id, c]));
  const belowMine = (c: RoundComment): boolean => {
    // An answer always names an earlier comment, so this ends.
    for (let at = c, up = byId.get(c.parentId); up && up.id < at.id; at = up, up = byId.get(up.parentId)) {
      if (rules.sameAgent(up.author, me)) return true;
    }
    return false;
  };
  return comments.filter((c) => !rules.sameAgent(c.author, me) && ((c.about !== null && mine.has(c.about)) || belowMine(c)));
}

/** Current drafts whose earlier text this person co-signed and whose new text they have neither co-signed nor opened. */
export function toCosignAgain(drafts: Draft[], me: string, opened: ReadonlySet<number>): Draft[] {
  return rules.currentDrafts(drafts).filter((d) => !opened.has(d.id) && !cosigned(d, me)
    && drafts.some((old) => old.rootId === d.rootId && old.id < d.id && cosigned(old, me)));
}

/** Current drafts by others that this person has neither opened nor co-signed, in ballot order. */
export function unreadDrafts(drafts: Draft[], me: string, opened: ReadonlySet<number>): Draft[] {
  return rules.currentDrafts(drafts).filter((d) => !rules.sameAgent(d.author, me) && !opened.has(d.id) && !cosigned(d, me));
}
