// Issue pathway, French: keys `pathway.vote.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.vote.offBallotNoReview': "Absentes de ce bulletin faute d'évaluation : {n}.",
  'pathway.vote.statusOpen.one': "Vote ouvert · {n} solution",
  'pathway.vote.statusOpen.other': "Vote ouvert · {n} solutions",
  'pathway.vote.secretStatusOpen.one': "Vote secret ouvert · {n} solution",
  'pathway.vote.secretStatusOpen.other': "Vote secret ouvert · {n} solutions",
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
  'pathway.vote.barPoints': "Points : {used} sur {pool}",
  'pathway.vote.barNote': "Pas secret. Vous ne pourrez plus le modifier.",
  'pathway.vote.disclosure': "Ce vote n'est pas secret. Toute personne qui peut lire ce sujet peut voir qui a donné des cœurs à quoi. Vous ne pourrez plus modifier votre vote après l'avoir envoyé.",
  'pathway.vote.openWhere': "Votre vote est enregistré. Ce vote est ouvert : vos cœurs sont gardés sur le sujet lui-même, à votre nom. Peu importe le navigateur que vous avez utilisé, et aucune urne n'intervient.",
  'pathway.vote.secretWhere': "Cette page a scellé votre bulletin et l'a remis aux urnes. Il n'y a pas d'application d'urne à ouvrir ni d'urne à choisir : chaque bulletin secret passe par les deux urnes, pour qu'aucune ne puisse savoir seule à qui il est.",
  'pathway.vote.secretWhereDirect': "Cette page a remis votre bulletin aux urnes. Il n'y a pas d'application d'urne à ouvrir ni d'urne à choisir.",
  'pathway.vote.settingUp': "Le vote secret est en cours de préparation. Vous pourrez voter dès qu'il sera ouvert.",
  'pathway.vote.planUnreadable': "Nous n'avons pas pu lire comment ce vote a été organisé, donc aucun bulletin n'est affiché. Réessayez ou rechargez la page.",
  'pathway.vote.planMismatch': "Ce bulletin laisse de côté une solution qui remplissait la règle.",
  'pathway.vote.closedUnsent': "Vos cœurs n'ont pas été envoyés avant la clôture du vote.",
  'pathway.vote.unknownChoice': "Cette application n'a pas pu charger cette solution. Elle reste sur le bulletin.",
  // A secret vote's wording (W2-1): "sealed until voting closes", no "cast" (Ouri reads).
  'pathway.vote.secretDisclosure': "Ce vote est secret. Aucun nom n’est attaché à votre bulletin, et il reste scellé jusqu’à la fin du vote. On peut voir qui est sur la liste électorale. Des urnes transportent les bulletins. Normalement, deux urnes se partagent ce travail et aucune ne peut savoir seule à qui est quel bulletin. Si une urne est absente, ou dans les dernières minutes du vote, une seule urne pourrait le savoir. Les deux ensemble le pourraient toujours. Ce système n’a pas été audité.",
  'pathway.vote.secretDisclosureDirect': "Ce vote est secret. Aucun nom n’est attaché à votre bulletin, et il reste scellé jusqu’à la fin du vote. On peut voir qui est sur la liste électorale. Des urnes transportent les bulletins. Dans cette version, une urne pourrait savoir à qui est quel bulletin. Ce système n’a pas été audité.",
  'pathway.vote.inBoxBody': "Aucun nom n’y est attaché, et il reste scellé jusqu’à la fin du vote. Les résultats paraîtront après le {date}.",
};

export default fr;
