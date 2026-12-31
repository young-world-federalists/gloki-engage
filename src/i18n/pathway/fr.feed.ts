// Issue pathway, French: keys `pathway.feed.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.feed.proposalsInfo': 'Ajoutez des solutions et soutenez celles qui vous conviennent. La personne qui a lancé le sujet lance le vote.',
  'pathway.feed.stripLabel': 'Les cinq étapes',
  'pathway.feed.step': '{stage} · étape {n} sur 5',
  'pathway.feed.seconded.one': 'Soutenu par {n} membre',
  'pathway.feed.seconded.other': 'Soutenu par {n} membres',
  'pathway.feed.causes.one': '{n} cause',
  'pathway.feed.causes.other': '{n} causes',
  'pathway.feed.solutions.one': '{n} solution',
  'pathway.feed.solutions.other': '{n} solutions',
  'pathway.feed.votedOf.one': '{n} sur {v} a voté',
  'pathway.feed.votedOf.other': '{n} sur {v} ont voté',
  'pathway.feed.voted.one': '{n} personne a voté',
  'pathway.feed.voted.other': '{n} personnes ont voté',
  'pathway.feed.backers.one': "{n} personne est d'accord avec le résultat",
  'pathway.feed.backers.other': "{n} personnes sont d'accord avec le résultat",
};

export default fr;
