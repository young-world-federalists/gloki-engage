// A result that shows by itself, and how many voters are verified (27 Dec 2026), French: keys `council.v.*`.
// Drafts, for native review. One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'council.v.countNone': "Cet appareil n'a pu ouvrir aucun des bulletins restants.",
  'council.v.countNoKey': "La clé qui ouvre les bulletins vient des urnes, et cet appareil n'a pas pu l'obtenir. Réessayez plus tard.",
  'council.v.recountRunning': "Cet appareil recompte les bulletins…",
  'council.v.recountFailed': "Cet appareil n'a pas pu recompter les bulletins : il ne peut donc pas confirmer ce résultat.",
  'council.v.recountLeft.one': "{n} bulletin que cet appareil peut ouvrir n'a pas été ouvert à temps. Il n'est pas dans ce résultat. Les totaux correspondent aux bulletins qui ont été ouverts.",
  'council.v.recountLeft.other': "{n} bulletins que cet appareil peut ouvrir n'ont pas été ouverts à temps. Ils ne sont pas dans ce résultat. Les totaux correspondent aux bulletins qui ont été ouverts.",
  'council.v.recountByHand.one': "Recompté sur cet appareil. {n} bulletin ne pouvait être ouvert que par la personne qui l'a envoyé : cet appareil ne peut donc pas voir ce qu'il contient. Les totaux correspondent à tous les autres.",
  'council.v.recountByHand.other': "Recompté sur cet appareil. {n} bulletins ne pouvaient être ouverts que par les personnes qui les ont envoyés : cet appareil ne peut donc pas voir ce qu'ils contiennent. Les totaux correspondent à tous les autres.",
  'council.v.reachWhoMembers.one': "Qui pouvait voter : la {v} personne qui était membre de {community} quand le vote a commencé.",
  'council.v.reachWhoMembers.other': "Qui pouvait voter : les {v} personnes qui étaient membres de {community} quand le vote a commencé. Un membre a fait entrer chacune d'elles.",
  'council.v.reachWhoPapers': "Qui pouvait voter : {v} des {m} personnes qui étaient membres de {community} quand le vote a commencé, celles qui avaient un bulletin de vote. Un membre a fait entrer chacune d'elles.",
  'council.v.ballotMembers.one': "Qui peut voter : la {v} personne qui était membre de {community} quand ce vote a commencé.",
  'council.v.ballotMembers.other': "Qui peut voter : les {v} personnes qui étaient membres de {community} quand ce vote a commencé. Un membre a fait entrer chacune d'elles.",
  'council.v.ballotPapers': "Qui peut voter : {r} des {v} personnes qui étaient membres de {community} quand ce vote a commencé, celles qui ont un bulletin de vote. Un membre a fait entrer chacune d'elles.",
  'council.v.membersVerifiedOrNot': "Les membres votent, qu'ils soient vérifiés ou non.",
  'council.v.verifiedMeans': "Vérifié veut dire que des personnes qui les connaissent se sont portées garantes qu'ils sont réels.",
  'council.v.verifiedAll.one': "Vérifiée : la seule personne qui pouvait voter. Des personnes qui la connaissent se sont portées garantes qu'elle est réelle.",
  'council.v.verifiedAll.other': "Vérifiées : les {m} personnes qui pouvaient voter. Des personnes qui les connaissent se sont portées garantes qu'elles sont réelles.",
  'council.v.verifiedNone.one': "Vérifiée : pas encore. La seule personne qui pouvait voter est entrée sur la parole d'un membre.",
  'council.v.verifiedNone.other': "Vérifiées : aucune des {m} personnes qui pouvaient voter, pour l'instant. Chacune est entrée sur la parole d'un membre.",
  'council.v.verifiedSome.one': "Vérifiées : {k} sur {m} personne qui pouvait voter. Des personnes qui les connaissent se sont portées garantes qu'elles sont réelles. Les autres sont entrées sur la parole d'un membre.",
  'council.v.verifiedSome.other': "Vérifiées : {k} sur les {m} personnes qui pouvaient voter. Des personnes qui les connaissent se sont portées garantes qu'elles sont réelles. Les autres sont entrées sur la parole d'un membre.",
  'council.v.verifiedOfMembers.one': "Vérifiés : {k} sur {m} membre au début du vote. Des personnes qui les connaissent se sont portées garantes qu'ils sont réels.",
  'council.v.verifiedOfMembers.other': "Vérifiés : {k} sur les {m} membres au début du vote. Des personnes qui les connaissent se sont portées garantes qu'ils sont réels.",
  'council.v.binds': "Ce résultat n'oblige personne. Les engagements non plus.",
  'council.v.voteFixed': "Le vote se termine le {date}. Ensuite, le résultat s'affiche ici tout seul.",
  'council.v.voteFixedPast': "Le vote s'est terminé le {date}. Le résultat s'affiche ici tout seul.",
  'council.v.voteAfterCount': "Une fois les bulletins comptés, le résultat s'affiche ici tout seul.",
  'council.v.resultByItself': "Rien à faire : le résultat s'affiche tout seul quand les bulletins sont comptés.",
  'council.v.closedHere': "Le vote est terminé. Le résultat s'affiche ici.",
  'council.v.countingTitle': 'Le vote est terminé',
  'council.v.counting': "Les urnes ouvrent les bulletins. Le résultat s'affichera ici tout seul, personne n'a besoin de le publier.",
  'council.v.createByHand': "Vous ou un coauteur ouvrez les solutions et lancez le vote. À la fin du vote, le résultat s'affiche tout seul.",
  'council.v.uncounted': "Les urnes n'ont pas ouvert les bulletins à temps : ce vote n'a pas de résultat.",
};

export default fr;
