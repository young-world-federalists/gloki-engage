// Issue pathway, French: keys `pathway.verify.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.verify.needToVote.one': "Pour voter sur ce sujet, il vous faut 1 garant vérifié. Vous en avez {n}.",
  'pathway.verify.needToVote.other': "Pour voter sur ce sujet, il vous faut {r} garants vérifiés. Vous en avez {n}.",
  'pathway.verify.needToVoteNoCount': "Pour voter sur ce sujet, vous devez être vérifié.",
  'pathway.verify.secretList': "La liste électorale d'un vote secret est arrêtée au moment où il est préparé : faites-vous vérifier avant.",
  'pathway.verify.openLate': "Si vous êtes vérifié avant la fin du vote, vous pourrez quand même voter.",
  'pathway.verify.gateBody.one': "Ici, seuls les membres vérifiés participent. Il vous faut 1 garant vérifié ; vous en avez {n}. Demandez à des personnes qui vous connaissent.",
  'pathway.verify.gateBody.other': "Ici, seuls les membres vérifiés participent. Il vous faut {r} garants vérifiés ; vous en avez {n}. Demandez à des personnes qui vous connaissent.",
  'pathway.verify.gateBodyNoCount': "Ici, seuls les membres vérifiés participent. Demandez à des personnes qui vous connaissent de se porter garantes pour vous.",
};

export default fr;
