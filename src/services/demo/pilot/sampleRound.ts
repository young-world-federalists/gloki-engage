// The sample round as data, for the dataset tool (tools/pilot-research) and
// the tests: the same members, drafts and ballots the demo shows. Pure and
// deterministic; no names, no ids of people, no browser APIs.
//
// The viewer (member 0) has no ballot here: theirs exists only once somebody
// votes in the demo, and is then counted on top of these.
import { ballotList, linkRevisions } from '../../pilot/rules.ts';
import type { BallotKind, Draft } from '../../pilot/types.ts';
import { PROPOSALS, type SampleProposal } from './content.ts';
import { SEED, approvalBallot, quadraticBallot, type ModelDraft, type PersonBallots } from './model.ts';
import { PEOPLE, keyOf } from './people.ts';

export const SAMPLE_DECIDES: BallotKind = 'approval';
export const SAMPLE_CREDITS = 100;
export const SAMPLE_MIN_COSIGNERS = 1;

/** Who votes, in the order their ballots arrive. Members 0 (the viewer) and 12 are not in it. */
export const ARRIVALS: readonly number[] = [6, 2, 9, 1, 15, 11, 3, 17, 13, 5, 8, 4, 7, 10, 14, 16, 18, 19, 20];
/** Ballots in while the demo's vote is open. */
export const EARLY_BALLOTS = 11;
/** The member who sends only the deciding ballot. */
const DECIDING_ONLY = 18;

/** A person's ballots over any ballot list, the viewer's draft of the day included. */
export function ballotsOf(person: number, drafts: ModelDraft[], decides: BallotKind, credits: number, seed = SEED): PersonBallots {
  const both = person !== DECIDING_ONLY;
  return {
    approval: both || decides === 'approval' ? approvalBallot(seed, person, drafts) : null,
    quadratic: both || decides === 'quadratic' ? quadraticBallot(seed, person, drafts, credits) : null,
  };
}

/** The seeded proposals as linked drafts, people as demo ids and without names. */
export function sampleDrafts(proposals: readonly SampleProposal[] = PROPOSALS): Draft[] {
  return linkRevisions(proposals.map((p) => ({
    id: p.id, title: p.title, body: p.body, author: keyOf(p.author), authorName: '', country: PEOPLE[p.author].country,
    at: p.day, replaces: p.replaces,
    cosigners: p.cosigners.map((i) => ({ agent: keyOf(i), name: '', country: PEOPLE[i].country })),
  })));
}

export interface SampleRound {
  seed: number;
  decides: BallotKind;
  credits: number;
  /** People on the roll. */
  eligible: number;
  members: { index: number; country: string }[];
  /** The drafts on the ballot, in ballot order. */
  drafts: { id: number; title: string; cosigners: number }[];
  /** One entry per person who voted, in order of arrival. */
  voters: (PersonBallots & { member: number; sentBoth: boolean })[];
}

export function sampleRound(seed = SEED): SampleRound {
  const list = ballotList(sampleDrafts(), { minCosigners: SAMPLE_MIN_COSIGNERS });
  return {
    seed,
    decides: SAMPLE_DECIDES,
    credits: SAMPLE_CREDITS,
    eligible: PEOPLE.length,
    members: PEOPLE.map((p, index) => ({ index, country: p.country })),
    drafts: list.map((d) => ({ id: d.id, title: d.title, cosigners: d.cosigners.length })),
    voters: ARRIVALS.map((member) => {
      const ballots = ballotsOf(member, list, SAMPLE_DECIDES, SAMPLE_CREDITS, seed);
      return { member, ...ballots, sentBoth: ballots.approval !== null && ballots.quadratic !== null };
    }),
  };
}
