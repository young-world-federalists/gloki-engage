// Issue pathway, French: keys `pathway.moving.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.moving.youMove': "C'est vous qui faites passer ce sujet à l'étape suivante. Personne d'autre ne le peut.",
  'pathway.moving.youAndOthersMove': "C'est vous et {names} qui faites passer ce sujet à l'étape suivante. Personne d'autre ne le peut.",
  'pathway.moving.nextWaiting': "Ensuite : {stage}. C'est {mover} qui l'ouvre.",
  'pathway.moving.nextReady': "Ensuite : {stage}. C'est {mover} qui l'ouvre, et c'est possible dès maintenant.",
  'pathway.moving.publishAfterCount': "Une fois les votes comptés, c'est {mover} qui publie le résultat.",
  'pathway.moving.toCauses': "Passer aux causes",
  'pathway.moving.toSolutions': "Passer aux solutions",
  'pathway.moving.startVote': "Lancer le vote",
  'pathway.moving.endVote': "Clore le vote et publier",
  'pathway.moving.publish': "Publier le résultat",
  'pathway.moving.confirmTitle': "{action} ?",
  'pathway.moving.effectCauses': "L'appui se ferme et le texte du problème ne peut plus être modifié. Les membres nomment les causes du problème.",
  'pathway.moving.effectSolutions': "Les membres peuvent ajouter des solutions et les soutenir. Les causes restent ouvertes.",
  'pathway.moving.effectVote': "Le vote commence aussitôt. Plus personne ne pourra ajouter ni soutenir de solution. Toute personne qui peut lire ce sujet verra qui a donné des cœurs à quoi.",
  'pathway.moving.effectVoteSecretOffer': "Pour le rendre secret, préparez-le juste après son lancement, avant que quelqu'un vote.",
  'pathway.moving.effectEndOpen': "Le vote se termine maintenant. La solution qui a le plus de cœurs devient le mandat. Plus personne ne pourra voter.",
  'pathway.moving.effectEndOpenNoWinner': "Le vote se termine maintenant. Plus personne ne pourra voter.",
  'pathway.moving.effectEndSecret': "C'est un vote secret. Vous ne pourrez publier le résultat qu'après la clôture du vote et le décompte des voix.",
  'pathway.moving.noReturn': "Il ne pourra pas revenir à l'étape précédente.",
  'pathway.moving.nowAt': "Ce sujet est maintenant à l'étape {stage}.",
  'pathway.moving.warnNoCauses': "Aucune cause pour l'instant. Les solutions ne répondront à aucune cause.",
  'pathway.moving.refuseNoSolutions': "Il n'y a pas encore de solution. Un vote en demande au moins une, et on ne peut plus en ajouter une fois qu'il a commencé.",
  'pathway.moving.warnOneSolution': "Il n'y a qu'une seule solution. Les votants n'auront pas de choix.",
  'pathway.moving.warnUnverified.one': "{u} membre sur {m} n'est pas encore vérifié. Seuls les membres vérifiés peuvent voter.",
  'pathway.moving.warnUnverified.other': "{u} membres sur {m} ne sont pas encore vérifiés. Seuls les membres vérifiés peuvent voter.",
  'pathway.moving.warnVoted.one': "{n} membre a voté jusqu'ici. Clore maintenant écarte toutes les personnes qui n'ont pas encore voté.",
  'pathway.moving.warnVoted.other': "{n} membres ont voté jusqu'ici. Clore maintenant écarte toutes les personnes qui n'ont pas encore voté.",
};

export default fr;
