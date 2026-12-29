// A result that shows by itself, and how many voters are verified (27 Dec 2026), French: keys `council.v.*`.
// Drafts, for native review. One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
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
  // The close and what could not be read or counted (29 Dec 2026).
  'council.v.unread': "Les bulletins de ce vote n'ont pas pu être lus pour l'instant. Cela ne dit rien du résultat. La page réessaie toute seule.",
  'council.v.resultUnread': "Le résultat ne s'est pas chargé. La page réessaie toute seule.",
  'council.v.unusable': "C'était un vote secret que cette application ne peut pas ouvrir : elle ne peut donc pas en montrer le résultat ici.",
  'council.v.endedKept': "Le vote s'est terminé le {date}, à l'heure prévue.",
  'council.v.countedSome': 'Bulletins comptés : {counted} sur {cast}. Le résultat ne repose que sur ceux-là.',
  'council.v.countedUnopened': 'Bulletins non ouverts à temps : {n}.',
  'council.v.countedSpoiled': "Bulletins illisibles, qui ne comptent donc pas : {n}.",
  'council.v.quoteCounted': '{counted} bulletins comptés sur {cast}',
  'council.v.shareCounted': 'Bulletins comptés : {counted} sur {cast}.',
  'council.v.homeClosed': 'Le vote sur « {title} » est terminé.',
  'council.v.setUpWaits': "Un vote secret a été choisi, et un auteur n'a pas encore fini de le préparer. Personne ne peut voter avant.",
  'council.v.neverSetUp': "Le vote secret n'a jamais été préparé, donc aucun vote n'a eu lieu.",
  'council.v.setUpAgain': 'Un auteur peut encore le préparer, avec une nouvelle heure de fin.',
  'council.v.setUpHere': 'Finissez de préparer le vote secret, sur la carte ci-dessous.',
};

export default fr;
