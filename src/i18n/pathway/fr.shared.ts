// Issue pathway, French: keys `pathway.shared.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.shared.starterFallback': "la personne qui l'a lancé",
  'pathway.shared.coAuthorFallback': "un coauteur",
  'pathway.shared.andOthers.one': "{names} et 1 autre",
  'pathway.shared.andOthers.other': "{names} et {n} autres",
};

export default fr;
