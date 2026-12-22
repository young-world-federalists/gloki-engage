// Issue pathway, French: keys `pathway.verify.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.verify.gateBody.one': "Ici, seuls les membres vérifiés participent. Il vous faut 1 garant vérifié ; vous en avez {n}. Demandez à des personnes qui vous connaissent.",
  'pathway.verify.gateBody.other': "Ici, seuls les membres vérifiés participent. Il vous faut {r} garants vérifiés ; vous en avez {n}. Demandez à des personnes qui vous connaissent.",
  'pathway.verify.gateBodyNoCount': "Ici, seuls les membres vérifiés participent. Demandez à des personnes qui vous connaissent de se porter garantes pour vous.",
};

export default fr;
