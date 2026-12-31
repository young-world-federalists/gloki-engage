// Issue pathway, Swahili: keys `pathway.feed.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.feed.proposalsInfo': 'Ongeza masuluhisho na uunge mkono unayoyapenda. Aliyeanzisha suala ndiye anayeanzisha kura.',
  'pathway.feed.stripLabel': 'Hatua tano',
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
  'pathway.feed.backers.one': "Mtu {n} anakubaliana na matokeo",
  'pathway.feed.backers.other': "Watu {n} wanakubaliana na matokeo",
};

export default sw;
