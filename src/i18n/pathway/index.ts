// The issue pathway's French and Swahili strings (keys `pathway.<area>.*`), kept
// out of src/i18n/fr.ts and sw.ts. One pair of files per area, each pair with one
// owner; src/i18n/index.ts merges them into the dictionaries.
import type { Dictionary } from '../types';
import frShared from './fr.shared';
import frIssue from './fr.issue';
import frFeed from './fr.feed';
import frMoving from './fr.moving';
import frProblem from './fr.problem';
import frCauses from './fr.causes';
import frSolutions from './fr.solutions';
import frVote from './fr.vote';
import frVoteSetup from './fr.voteSetup';
import frVerify from './fr.verify';
import frMandate from './fr.mandate';
import frBox from './fr.box';
import frShare from './fr.share';
import frLive from './fr.live';
import frNowNext from './fr.nowNext';
import swShared from './sw.shared';
import swIssue from './sw.issue';
import swFeed from './sw.feed';
import swMoving from './sw.moving';
import swProblem from './sw.problem';
import swCauses from './sw.causes';
import swSolutions from './sw.solutions';
import swVote from './sw.vote';
import swVoteSetup from './sw.voteSetup';
import swVerify from './sw.verify';
import swMandate from './sw.mandate';
import swBox from './sw.box';
import swShare from './sw.share';
import swLive from './sw.live';
import swNowNext from './sw.nowNext';

export const pathwayFr: Dictionary = {
  ...frShared,
  ...frIssue,
  ...frFeed,
  ...frMoving,
  ...frProblem,
  ...frCauses,
  ...frSolutions,
  ...frVote,
  ...frVoteSetup,
  ...frVerify,
  ...frMandate,
  ...frBox,
  ...frShare,
  ...frLive,
  ...frNowNext,
};

export const pathwaySw: Dictionary = {
  ...swShared,
  ...swIssue,
  ...swFeed,
  ...swMoving,
  ...swProblem,
  ...swCauses,
  ...swSolutions,
  ...swVote,
  ...swVoteSetup,
  ...swVerify,
  ...swMandate,
  ...swBox,
  ...swShare,
  ...swLive,
  ...swNowNext,
};
