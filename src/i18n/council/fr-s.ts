// Council plan, December 2026, French: keys `council.s.*` (the solution form, solution cards
// and the ballot's option lists of a short-pathway issue). Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'council.s.answersOther': "Répond à autre chose : {reason}",
  'council.s.countHeading': "Ce que nous allons compter",
  'council.s.whenAdded': "Au moment de l'ajout : {now}",
  'council.s.noCauses': "Aucune cause n'a encore été nommée.",
  'council.s.other': "Autre chose",
  'council.s.otherLabel': "Dites à quoi elle répond à la place",
  'council.s.otherLabelNoCause': "À quoi répond-elle ?",
  'council.s.stepsHint': "Par exemple : notre réseau forme les comités.",
  'council.s.needCause': "Choisissez à quoi elle répond.",
  'council.s.needText': "Écrivez votre solution.",
  'council.s.needSteps': "Écrivez au moins une étape.",
  'council.s.needReason': "Dites à quoi elle répond.",
  'council.s.needCount': "Dites ce que l'on comptera.",
  'council.s.needNow': "Dites où l'on en est. Si personne ne le sait, écrivez-le.",
  'council.s.yoursNeedsBacker': "C'est la vôtre. Il lui faut encore un soutien.",
  'council.s.countLabel': "Que compterons-nous pour savoir si ça a marché ?",
  'council.s.countHint': "Par exemple : les écoles qui ont de l'eau potable.",
  'council.s.nowLabel': "Où en est-on aujourd'hui ?",
  'council.s.nowHint': "Par exemple : 3 sur 14. Si personne ne le sait encore, écrivez-le.",
  'council.s.final': "Une fois ajoutée, une solution ne peut être ni modifiée ni supprimée. Si elle gagne, votre nom s'affiche avec le résultat.",
  'council.s.missing': "Il manque encore : {fields}. Ce que vous avez écrit est conservé.",
  'council.s.missingReason': "ce à quoi elle répond",
  'council.s.missingCount': "ce que nous allons compter",
  'council.s.missingNow': "où on en est aujourd'hui",
  'council.s.causesFailed': "Les causes ne se sont pas chargées : vous ne pouvez pas encore ajouter de solution.",
  'council.s.causesFailedAgain': "Les causes ne se chargent toujours pas. Vous pouvez attendre et réessayer, ou ajouter une solution en disant vous-même à quoi elle répond.",
  'council.s.causesUnread': "Les causes ne se sont pas chargées : vous ne pouvez pas en choisir une. Dites ci-dessous à quoi votre solution répond. Cela ne pourra jamais être changé : vous pouvez aussi fermer cette page, attendre et réessayer. Ce que vous avez écrit est conservé.",
  'council.s.issueFailed': "Une partie de ce sujet ne s'est pas chargée : vous ne pouvez pas encore ajouter de solution.",
};

export default fr;
