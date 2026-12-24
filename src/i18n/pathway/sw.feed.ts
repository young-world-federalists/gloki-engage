// Issue pathway, Swahili: keys `pathway.feed.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.feed.fiveSteps': 'Kila suala linapitia hatua tano: tatizo, sababu, suluhisho, kura na agizo. Aliyelianzisha ndiye analipeleka kutoka hatua moja hadi inayofuata.',
  'pathway.feed.createFiveSteps': 'Kila jumuiya inafuata hatua tano zilezile: tatizo, sababu, suluhisho, kura na agizo.',
  'pathway.feed.createMovesOn': 'Hakuna anayeweza kununua kura zaidi. Tatizo linaweza kusonga mbele angalau nusu ya wanachama wakishaliunga mkono.',
  'pathway.feed.problemInfo': 'Tatizo linaweza kusonga mbele angalau nusu ya wanachama wa jumuiya yake wakishaliunga mkono.',
  'pathway.feed.proposalsInfo': 'Ongeza masuluhisho na uunge mkono unayoyapenda. Aliyeanzisha suala ndiye anayeanzisha kura.',
  'pathway.feed.stripLabel': 'Hatua tano',
  'pathway.feed.featureName': 'Hatua tano zilizo wazi',
  'pathway.feed.featureDesc': 'Tatizo, sababu, suluhisho, kura, agizo.',
  'pathway.feed.step': '{stage} · hatua {n} kati ya 5',
  'pathway.feed.seconded.one': 'Limeungwa mkono na mwanachama {n}',
  'pathway.feed.seconded.other': 'Limeungwa mkono na wanachama {n}',
  'pathway.feed.causes.one': 'sababu {n}',
  'pathway.feed.causes.other': 'sababu {n}',
  'pathway.feed.solutions.one': 'suluhisho {n}',
  'pathway.feed.solutions.other': 'masuluhisho {n}',
  'pathway.feed.votedOf.one': '{n} kati ya {v} amepiga kura',
  'pathway.feed.votedOf.other': '{n} kati ya {v} wamepiga kura',
  'pathway.feed.voted.one': 'mtu {n} amepiga kura',
  'pathway.feed.voted.other': 'watu {n} wamepiga kura',
  'pathway.feed.backers.one': 'Linaungwa mkono na mtu {n}',
  'pathway.feed.backers.other': 'Linaungwa mkono na watu {n}',
};

export default sw;
