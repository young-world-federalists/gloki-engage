// Issue pathway, French: keys `pathway.solutions.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.solutions.allOnBallot': "Soutenez les solutions qui vous conviennent. Toutes les solutions vont sur le bulletin de vote.",
  'pathway.solutions.reviewedOnBallot': "Certaines solutions ont une évaluation : seules celles-ci vont sur le bulletin de vote ({k} sur {n}).",
  'pathway.solutions.help': "Écrivez une solution et dites qui doit faire quoi. Soutenez les solutions qui vous conviennent. Une fois ajoutée, une solution ne peut être ni modifiée ni supprimée.",
  'pathway.solutions.authorNothing': "Rien n'attend votre réponse pour l'instant.",
  'pathway.solutions.needsAnswer.one': "{n} attend votre réponse",
  'pathway.solutions.needsAnswer.other': "{n} attendent votre réponse",
  'pathway.solutions.reviewAsked.one': "1 personne a demandé l'avis d'un expert sur votre solution",
  'pathway.solutions.reviewAsked.other': "{n} personnes ont demandé l'avis d'un expert sur votre solution",
  'pathway.solutions.reviewBy': "Évaluation de {name}",
  'pathway.solutions.hasReview': "a une évaluation",
  'pathway.solutions.metricsHint': "Comment mesureriez-vous la réussite ?",
};

export default fr;
