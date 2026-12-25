// Eston's answers to the two product questions of the issue pathway redesign
// (22 Dec 2026, both "A"). Changing a letter is the whole change; a vote records
// the rules in force when it starts (`vote_plan.rules`), so a later change never
// alters a running vote.
//
// VOTE_ENDING, how a vote ends:
//   A  a solution reaches the ballot once a member other than its writer backs it;
//      voting closes at a time set when it starts (5 days unless the starter picks
//      another, never under 24 hours), which can move later, never earlier; it ends
//      early only once everyone who can vote has voted; each person sees the
//      results after they vote, or when it ends.
//   B  closing time and results-after-voting as in A; every solution is on the ballot.
//   C  today's rules: the starter ends it when they choose; every solution is on it.
//
// CO_AUTHORS, may the starter name others who can move the issue on:
//   A  yes: only the starter adds, only members, a passkey each time, after a warning
//      that it cannot be undone; everyone sees who can move it on. `add_co_author`
//      and `mark_merged_into` are on the passkey list (INITIATIVE.exclude in
//      services/contractSources.ts) for this reason.
//   B  no, only the starter, as before.  C  later, with a contract that can remove one.

const VOTE_ENDING: 'A' | 'B' | 'C' = 'A';
export const CO_AUTHORS: 'A' | 'B' | 'C' = 'A';

export interface VoteRules {
  /** A solution needs one backer besides its writer to be on the ballot. */
  needsBacker: boolean;
  /** 'fixed': the vote closes at its time (later only). 'advisory': a planned date the mover may ignore. */
  close: 'fixed' | 'advisory';
  /** Results are shown to a person only after they voted, or once the vote ends. */
  resultsAfterVoting: boolean;
}

/** The rules a vote started now gets. */
export function voteRules(letter: 'A' | 'B' | 'C' = VOTE_ENDING): VoteRules {
  switch (letter) {
    case 'A':
      return { needsBacker: true, close: 'fixed', resultsAfterVoting: true };
    case 'B':
      return { needsBacker: false, close: 'fixed', resultsAfterVoting: true };
    default:
      return { needsBacker: false, close: 'advisory', resultsAfterVoting: false };
  }
}

/** The starter may name co-authors who can move the issue on. */
export function coAuthorsOn(letter: 'A' | 'B' | 'C' = CO_AUTHORS): boolean {
  return letter === 'A';
}

/** Default and shortest time a vote stays open under a fixed close. */
export const VOTE_DEFAULT_DAYS = 5;
export const VOTE_MIN_HOURS = 24;

/**
 * An issue created at or after this time in a members-only community is voted on
 * by every member on the list when the vote starts. Issues from before keep
 * verified members only. A full UTC hour, later than the moment staging and main both
 * serve the build that brings the rule (docs/STAGING_AND_MAIN.md, rule 7).
 */
export const MEMBERS_VOTE_FROM = '2099-01-01T00:00:00Z';
