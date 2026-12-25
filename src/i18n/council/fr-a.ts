// Council plan, December 2026, French: keys `council.a.*` (who can vote, and how far a
// result reaches). Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  // Who can vote in a community.
  'council.a.ruleMembers': "Qui peut voter ici : chaque membre qui est dans la communauté quand un vote commence.",
  'council.a.ruleOpen': "Qui peut voter ici : les membres vérifiés. Tout le monde peut rejoindre cette communauté, donc un vote demande des personnes dont d'autres se sont portés garants.",
  'council.a.ruleEarlier': "Les sujets lancés avant le {date} gardent l'ancienne règle : les membres vérifiés seulement.",
  'council.a.membersToday.one': "{n} membre aujourd'hui.",
  'council.a.membersToday.other': "{n} membres aujourd'hui.",
  'council.a.verifiedToday.one': "{k} membre sur {n} est vérifié.",
  'council.a.verifiedToday.other': "Membres vérifiés : {k} sur {n}.",
  // Starting a vote.
  'council.a.startWho.one': "Qui peut voter : la {v} personne qui est membre de {community} maintenant. Les personnes qui rejoignent plus tard pourront voter au prochain vote.",
  'council.a.startWho.other': "Qui peut voter : les {v} personnes qui sont membres de {community} maintenant. Les personnes qui rejoignent plus tard pourront voter au prochain vote.",
  'council.a.startRecent.one': "{k} d'entre elles a rejoint la communauté dans les 7 derniers jours.",
  'council.a.startRecent.other': "{k} d'entre elles ont rejoint la communauté dans les 7 derniers jours.",
  'council.a.notChecked': "Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.startUnread': "Nous n'avons pas pu lire si {community} est réservée aux membres, donc le vote ne peut pas encore commencer. Réessayez.",
  'council.a.noPaper.one': "{p} des {v} personnes qui peuvent voter n'a pas encore de bulletin de vote, donc elle ne pourrait pas voter dans un vote secret. Demandez-lui d'ouvrir {community} une fois avant de commencer.",
  'council.a.noPaper.other': "{p} des {v} personnes qui peuvent voter n'ont pas encore de bulletin de vote, donc elles ne pourraient pas voter dans un vote secret. Demandez-leur d'ouvrir {community} une fois avant de commencer.",
  // On the ballot.
  'council.a.ballotMembers.one': "Qui peut voter : la {v} personne qui était membre de {community} quand ce vote a commencé. Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.ballotMembers.other': "Qui peut voter : les {v} personnes qui étaient membres de {community} quand ce vote a commencé. Un membre a fait entrer chacune d'elles. Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.ballotPapers': "Qui peut voter : {r} des {v} personnes qui étaient membres de {community} quand ce vote a commencé, celles qui ont un bulletin de vote. Un membre a fait entrer chacune d'elles. Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.ballotVerified': "Qui peut voter : les membres vérifiés de {community}.",
  'council.a.joinedLate': "Vous avez rejoint la communauté après le début de ce vote, donc vous ne pouvez pas y voter. Vous pourrez voter au prochain.",
  'council.a.votersUnread': "Cet appareil n'a pas pu lire la liste électorale, donc il n'affiche ni bulletin ni résultat. Réessayez.",
  'council.a.notOnList.one': "{n} bulletin vient d'une personne qui ne pouvait pas voter. Il n'est pas compté.",
  'council.a.notOnList.other': "{n} bulletins viennent de personnes qui ne pouvaient pas voter. Ils ne sont pas comptés.",
  // The result.
  'council.a.resultHeading': "Le résultat",
  'council.a.boxMandateHeading': "Les votants ont choisi une solution",
  'council.a.chosenHeading': "Ce que les votants ont choisi",
  'council.a.howHeading': "Comment le vote s'est passé",
  'council.a.readRecord': "Lire comment le vote s'est passé",
  'council.a.earlyNote': "Gloki est l'application. La Global Democracy Initiative est l'équipe de bénévoles qui la fait, un projet des Young World Federalists. C'est une version précoce. Le logiciel n'a pas été audité.",
  'council.a.votedMembers.one': "Votants dans {community} : {n} sur {v} membre qui pouvait voter.",
  'council.a.votedMembers.other': "Votants dans {community} : {n} sur les {v} membres qui pouvaient voter.",
  'council.a.votedVerified.one': "Votants dans {community} : {n} sur {v} membre vérifié qui pouvait voter.",
  'council.a.votedVerified.other': "Votants dans {community} : {n} sur les {v} membres vérifiés qui pouvaient voter.",
  'council.a.votedUnrecorded.one': "{n} personne a voté dans {community}.",
  'council.a.votedUnrecorded.other': "{n} personnes ont voté dans {community}.",
  'council.a.auditMembers.one': "Le seul bulletin compté venait d'une personne de la liste électorale.",
  'council.a.auditMembers.other': "Les {n} bulletins comptés venaient tous de personnes de la liste électorale.",
  // How far the result reaches.
  'council.a.reachHeading': "Jusqu'où va ce résultat",
  'council.a.reachWhoVerified.one': "Qui pouvait voter : {v} membre vérifié de {community}.",
  'council.a.reachWhoVerified.other': "Qui pouvait voter : {v} membres vérifiés de {community}.",
  'council.a.reachWhoMembers.one': "Qui pouvait voter : la {v} personne qui était membre de {community} quand le vote a commencé. Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.reachWhoMembers.other': "Qui pouvait voter : les {v} personnes qui étaient membres de {community} quand le vote a commencé. Un membre a fait entrer chacune d'elles. Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.reachWhoPapers': "Qui pouvait voter : {v} des {m} personnes qui étaient membres de {community} quand le vote a commencé, celles qui avaient un bulletin de vote. Un membre a fait entrer chacune d'elles. Gloki n'a pas vérifié que chaque compte est une personne différente.",
  'council.a.reachWhoUnknown': "Qui pouvait voter : non enregistré.",
  'council.a.reachVoted': "Qui a voté : {n}.",
  'council.a.reachOpen': "Vote ouvert : toute personne qui peut lire ce sujet peut voir qui a voté pour quoi.",
  'council.a.reachSecret': "Vote secret : les bulletins ne portent aucun nom.",
  'council.a.reachRecent.one': "{k} des personnes qui pouvaient voter a rejoint la communauté dans les 7 jours avant le début du vote.",
  'council.a.reachRecent.other': "{k} des personnes qui pouvaient voter ont rejoint la communauté dans les 7 jours avant le début du vote.",
  'council.a.reachRecentListed.one': "{k} des {m} personnes qui étaient membres au début du vote avait rejoint la communauté dans les 7 jours précédents.",
  'council.a.reachRecentListed.other': "{k} des {m} personnes qui étaient membres au début du vote avaient rejoint la communauté dans les 7 jours précédents.",
  'council.a.reachAudit': "Non audité : personne hors du projet n'a contrôlé ce logiciel.",
  'council.a.reachBinding': "Non contraignant : il parle pour les personnes qui ont voté.",
  // How to quote it.
  'council.a.quoteOpen': "Pour citer ce résultat : {community}, {title}, {date}, vote ouvert, votants : {n} sur {v}, non audité, non contraignant. {link}",
  'council.a.quoteSecret': "Pour citer ce résultat : {community}, {title}, {date}, vote secret, votants : {n} sur {v}, non audité, non contraignant. {link}",
  'council.a.quoteOpenNoTotal': "Pour citer ce résultat : {community}, {title}, {date}, vote ouvert, votants : {n}, non audité, non contraignant. {link}",
  'council.a.quoteSecretNoTotal': "Pour citer ce résultat : {community}, {title}, {date}, vote secret, votants : {n}, non audité, non contraignant. {link}",
  'council.a.quoteOpenNoDate': "Pour citer ce résultat : {community}, {title}, vote ouvert, votants : {n}, non audité, non contraignant. {link}",
  'council.a.quoteSecretNoDate': "Pour citer ce résultat : {community}, {title}, vote secret, votants : {n}, non audité, non contraignant. {link}",
  'council.a.joinedOlder': "Vous pouvez maintenant lire et écrire ici. Pour voter sur les sujets soulevés ici avant cette date : {date}, vous devez aussi être vérifié·e : des personnes qui vous connaissent se portent garantes pour vous.",
};

export default fr;
