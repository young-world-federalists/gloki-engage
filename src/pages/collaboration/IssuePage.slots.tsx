// The issue page's slots (PLAN.md 5.2 W1-A; WAVE1.md "The issue page's slots").
// Wave 2 (W2-1) fills them here, with the wave 1 components, and nowhere else:
//
//   box      W1-B NowNextBox (with its live notice, catch-up line and author row)
//   facts    W1-F IssueFacts
//   stage    the step's own section: Problem W1-F, Causes W1-C (CausesSection, with
//            the section id "causes", so `/discussion` lands on its heading), Solutions
//            W1-D, Vote W1-E, Mandate W1-G
//   context  the earlier steps' rows ("Causes (4) · Show"), IssueSection with `contextRow`
//   counts   what the five steps' list says of the steps behind (IssueStepCounts)
//
// A slot left empty renders nothing. The page renders the frame, the h1, the
// byline, the problem text, the steps, the status region and "About this issue".
import type { ReactNode } from 'react';
import type { IssueStepCounts } from '../../components/initiative/IssueSteps';
import type { LiveIssueSnapshot } from '../../hooks/useIssueSnapshot';
import type { Step } from '../../types/pathway';

/** What the page hands its slots. Read `stage` and the snapshot's stages only here: the page renders slots once it is ready. */
export interface IssueSlotContext {
  issueId: string;
  communityId: string;
  /** Where the issue is kept: the node and agent its reads go to (from the community's list when it has one). */
  host: string;
  agent: string;
  /** The step the page shows: the snapshot's `shownStage`, held until the person chooses to see a new one. */
  stage: Step;
  /** The page's own snapshot (`useIssueSnapshot(issueId, { page: true })`); pass it on, do not ask for another. */
  snapshot: LiveIssueSnapshot;
  /** The reader is on the community's member list; null while that list is read (and for a reader who does not hold the community: false). */
  isMember: boolean | null;
  /** The community is for its members only. */
  membersOnly: boolean;
  /** Opened as `/discussion?add=1`: open the cause composer once, then call `composerOpened`. */
  openComposer: boolean;
  composerOpened: () => void;
}

export interface IssueSlots {
  box?: ReactNode;
  facts?: ReactNode;
  stage?: ReactNode;
  context?: ReactNode;
  counts?: IssueStepCounts;
}

/** The slots' contents. A hook, so a slot may read what it needs (a count, a list) through its own hooks. */
export function useIssueSlots(context: IssueSlotContext): IssueSlots {
  void context;
  return {};
}
