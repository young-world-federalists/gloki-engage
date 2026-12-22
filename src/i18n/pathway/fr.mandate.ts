// Issue pathway, French: keys `pathway.mandate.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.mandate.recapWinner': "Publié comme mandat de la communauté.",
  'pathway.mandate.recapTied': "Le vote est à égalité : il n'y a pas de mandat.",
  'pathway.mandate.recapEmpty': "Personne n'a voté : il n'y a pas de mandat.",
};

export default fr;
