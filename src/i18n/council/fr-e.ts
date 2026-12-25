// Council plan, December 2026, French: keys `council.e.*`. Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'council.e.addToCalendar': "Ajouter au calendrier",
  'council.e.calendarNote': "Si l'heure de fin est déplacée, cette entrée ne change pas. Ajoutez-la de nouveau.",
  'council.e.cal.summaryOpen': "Fin du vote : {title}",
  'council.e.cal.summaryClosed': "Gloki : fin du vote",
  'council.e.cal.descriptionOpen': "Le vote sur ce sujet se termine à cette heure. Votez avant.",
  'council.e.cal.descriptionClosed': "Un vote dans une de vos communautés se termine à cette heure. Ouvrez Gloki pour voter.",
  'council.e.turnVoteBefore': "À vous : votez avant le {date}.",
  'council.e.turnVotePlanned': "À vous : votez. Fin prévue le {date}.",
  'council.e.secretOpenUntil': "Vote secret, ouvert jusqu’à cette date : {date}.",
};

export default fr;
