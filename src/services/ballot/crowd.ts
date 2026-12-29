// A vote's roll held against a community's ballot papers. The ballot's
// contract takes its organizer's word for the roll; a voter's device checks
// it here before it makes a ballot. Pure: no node, no storage.

/** A ballot paper as a roll sees it: whose it is, and the commitment a roll holds for it. */
export interface PaperEntry {
  agent: string;
  commitment: bigint;
}

const lower = (agent: string): string => agent.toLowerCase();

/** Each member's ballot paper: the last one they registered, by their id in lower case. */
export function currentPapers<P extends PaperEntry>(papers: readonly P[]): Map<string, P> {
  const last = new Map<string, P>();
  for (const p of papers) last.set(lower(p.agent), p);
  return last;
}

/** The papers a vote set up now goes by: each voter's current paper, in the order of `voters`. Voters without one are left out. */
export function rollFrom<P extends PaperEntry>(papers: readonly P[], voters: readonly string[]): P[] {
  const last = currentPapers(papers);
  const seen = new Set<string>();
  const roll: P[] = [];
  for (const v of voters) {
    const paper = last.get(lower(v));
    if (!paper || seen.has(lower(v))) continue;
    seen.add(lower(v));
    roll.push(paper);
  }
  return roll;
}

/** Whether a roll lists a commitment more than once. The ballot's contract never does: such a list was made up on the way. */
export const repeats = (roll: readonly bigint[]): boolean => new Set(roll).size !== roll.length;

export interface Crowd {
  /**
   * Members who may vote and whose current ballot paper is on the roll. A
   * paper its member has since replaced does not count: they replaced it
   * because they no longer hold it, so nobody may be voting with it.
   */
  peers: number;
  /**
   * Roll entries that should not be there: papers of people who may not
   * vote, of nobody the community lists, or an earlier paper of a member
   * whose current one is on the roll too (one person, two ballots), or an
   * entry that is on the roll already.
   */
  strangers: number;
  /** Members who may vote and have a ballot paper, none of whose papers is on the roll. */
  absent: number;
  /** Members who may vote and have a ballot paper: the roll an honest set-up made now would hold. */
  electorate: number;
}

/**
 * How a roll compares with the community's ballot papers, for `members` (the
 * people this device counts as able to vote). A short roll, or one padded
 * with papers nobody votes with, leaves a voter standing nearly alone: this
 * is what tells them.
 */
export function crowd(roll: readonly bigint[], papers: readonly PaperEntry[], members: readonly string[]): Crowd {
  const eligible = new Set(members.map(lower));
  const current = currentPapers(papers);
  const owner = new Map(papers.map((p) => [p.commitment, lower(p.agent)]));
  const onRoll = new Set(roll);
  const present = new Set<string>();
  let peers = 0;
  let strangers = 0;
  const seen = new Set<bigint>();
  for (const c of roll) {
    if (seen.has(c)) {
      strangers += 1;
      continue;
    }
    seen.add(c);
    const who = owner.get(c);
    if (who === undefined || !eligible.has(who)) {
      strangers += 1;
      continue;
    }
    present.add(who);
    const theirs = current.get(who)?.commitment;
    if (theirs === c) peers += 1;
    else if (theirs !== undefined && onRoll.has(theirs)) strangers += 1;
  }
  let absent = 0;
  let electorate = 0;
  for (const who of eligible) {
    if (!current.has(who)) continue;
    electorate += 1;
    if (!present.has(who)) absent += 1;
  }
  return { peers, strangers, absent, electorate };
}
