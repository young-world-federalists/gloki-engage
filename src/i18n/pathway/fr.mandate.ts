// Issue pathway, French: keys `pathway.mandate.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.mandate.recapWinner': "Publié comme mandat de la communauté.",
  'pathway.mandate.recapTied': "Le vote est à égalité : il n'y a pas de mandat.",
  'pathway.mandate.recapEmpty': "Personne n'a voté : il n'y a pas de mandat.",
  'pathway.mandate.recapNoWinner': "Aucune solution ne l'a emporté : il n'y a pas de mandat.",
  'pathway.mandate.recapPeople.one': '{n} personne a participé.',
  'pathway.mandate.recapPeople.other': '{n} personnes ont participé.',
  'pathway.mandate.recapCauses.one': '{n} cause ou réponse a été écrite.',
  'pathway.mandate.recapCauses.other': '{n} causes et réponses ont été écrites.',
  'pathway.mandate.teaserNoWinner': 'Le vote s’est terminé sans gagnant.',
  'pathway.mandate.noWinnerTitle': 'Le vote s’est terminé sans gagnant',
};

export default fr;
