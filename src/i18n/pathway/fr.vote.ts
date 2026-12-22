// Issue pathway, French: keys `pathway.vote.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.vote.offBallotNoReview': "Absentes de ce bulletin faute d'évaluation : {n}.",
  'pathway.vote.statusOpen.one': "Vote ouvert · {n} solution",
  'pathway.vote.statusOpen.other': "Vote ouvert · {n} solutions",
  'pathway.vote.secretStatusOpen.one': "Vote secret ouvert · {n} solution",
  'pathway.vote.secretStatusOpen.other': "Vote secret ouvert · {n} solutions",
  'pathway.vote.turnoutMembers.one': "{n} membre sur {m} a voté ({pct} %)",
  'pathway.vote.turnoutMembers.other': "{n} membres sur {m} ont voté ({pct} %)",
  'pathway.vote.turnoutList.one': "{n} personne sur les {m} de la liste électorale a voté ({pct} %)",
  'pathway.vote.turnoutList.other': "{n} personnes sur les {m} de la liste électorale ont voté ({pct} %)",
  'pathway.vote.youGaveHearts': "Solutions auxquelles vous avez donné des cœurs : {n} sur {total}.",
  'pathway.vote.send': "Envoyer mon vote",
  'pathway.vote.final': "Vous ne pourrez plus modifier votre vote après l'avoir envoyé.",
  'pathway.vote.noClose': "Le vote ne peut être clos que par {mover}. Aucune heure de fin n'a été fixée.",
  'pathway.vote.noCloseYou': "Le vote ne peut être clos que par vous. Aucune heure de fin n'a été fixée.",
  'pathway.vote.noCloseYouAndOthers': "Le vote ne peut être clos que par vous et {names}. Aucune heure de fin n'a été fixée.",
  'pathway.vote.madeSecret': "Vos cœurs n'ont pas été envoyés : ce vote vient de devenir secret. Placez-les de nouveau sur le bulletin secret.",
  'pathway.vote.addHeartTo': "Ajouter un cœur à : {start}",
  'pathway.vote.takeHeartFrom': "Retirer un cœur à : {start}",
  'pathway.vote.previewHead': "Voici le bulletin de vote, en lecture seule.",
  'pathway.vote.teaser': "Envoyez votre vote",
};

export default fr;
