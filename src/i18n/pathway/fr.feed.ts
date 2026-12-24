// Issue pathway, French: keys `pathway.feed.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.feed.fiveSteps': "Chaque sujet passe par cinq étapes : problème, causes, solutions, vote et mandat. La personne qui l'a lancé le fait passer d'une étape à la suivante.",
  'pathway.feed.createFiveSteps': 'Chaque communauté suit les cinq mêmes étapes : problème, causes, solutions, vote et mandat.',
  'pathway.feed.createMovesOn': "Personne ne peut acheter plus de voix. Un problème peut avancer dès qu'au moins la moitié des membres l'ont appuyé.",
  'pathway.feed.problemInfo': "Un problème peut avancer dès qu'au moins la moitié des membres de sa communauté l'ont appuyé.",
  'pathway.feed.proposalsInfo': 'Ajoutez des solutions et soutenez celles qui vous conviennent. La personne qui a lancé le sujet lance le vote.',
  'pathway.feed.stripLabel': 'Les cinq étapes',
  'pathway.feed.featureName': 'Cinq étapes claires',
  'pathway.feed.featureDesc': 'Problème, causes, solutions, vote, mandat.',
  'pathway.feed.step': '{stage} · étape {n} sur 5',
  'pathway.feed.seconded.one': 'Appuyé par {n} membre',
  'pathway.feed.seconded.other': 'Appuyé par {n} membres',
  'pathway.feed.causes.one': '{n} cause',
  'pathway.feed.causes.other': '{n} causes',
  'pathway.feed.solutions.one': '{n} solution',
  'pathway.feed.solutions.other': '{n} solutions',
  'pathway.feed.votedOf.one': '{n} sur {v} a voté',
  'pathway.feed.votedOf.other': '{n} sur {v} ont voté',
  'pathway.feed.voted.one': '{n} personne a voté',
  'pathway.feed.voted.other': '{n} personnes ont voté',
  'pathway.feed.backers.one': 'Soutenu par {n} personne',
  'pathway.feed.backers.other': 'Soutenu par {n} personnes',
};

export default fr;
