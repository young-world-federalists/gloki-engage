// Council plan, December 2026, Swahili: keys `council.s.*` (the solution form, solution cards
// and the ballot's option lists of a short-pathway issue). Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'council.s.answersOther': "Inajibu jambo lingine: {reason}",
  'council.s.countHeading': "Tutakachohesabu",
  'council.s.whenAdded': "Lilipoongezwa: {now}",
  'council.s.noCauses': "Bado hakuna sababu iliyotajwa.",
  'council.s.other': "Jambo lingine",
  'council.s.otherLabel': "Sema linajibu nini badala yake",
  'council.s.otherLabelNoCause': "Linajibu nini?",
  'council.s.stepsHint': "Kwa mfano: kikundi chetu kinatoa mafunzo kwa kamati.",
  'council.s.needCause': "Chagua linajibu nini.",
  'council.s.needText': "Andika suluhisho lako.",
  'council.s.needSteps': "Andika angalau hatua moja.",
  'council.s.needReason': "Sema linajibu nini.",
  'council.s.needCount': "Sema tutahesabu nini.",
  'council.s.needNow': "Sema hali ikoje sasa. Kama hakuna anayejua, andika hivyo.",
  'council.s.yoursNeedsBacker': "Ni lako. Linahitaji mtu mmoja zaidi wa kuliunga mkono.",
  'council.s.countLabel': "Tutahesabu nini ili kujua kama limefanikiwa?",
  'council.s.countHint': "Kwa mfano: shule zenye maji salama yanayotoka.",
  'council.s.nowLabel': "Hali ikoje sasa?",
  'council.s.nowHint': "Kwa mfano: 3 kati ya 14. Kama hakuna anayejua bado, andika hivyo.",
  'council.s.final': "Likishaongezwa, suluhisho haliwezi kubadilishwa wala kufutwa. Likishinda, jina lako litaonyeshwa pamoja na matokeo.",
  'council.s.missing': "Bado kinahitajika: {fields}. Ulichoandika kimehifadhiwa.",
  'council.s.missingReason': "linachojibu",
  'council.s.missingCount': "tutakachohesabu",
  'council.s.missingNow': "hali ilivyo sasa",
  'council.s.causesFailed': "Sababu hazikupakia, kwa hiyo bado huwezi kuongeza suluhisho.",
  'council.s.causesFailedAgain': "Sababu bado hazijapakia. Unaweza kusubiri na kujaribu tena, au kuongeza suluhisho ukisema mwenyewe linajibu nini.",
  'council.s.causesUnread': "Sababu hazikupakia, kwa hiyo huwezi kuchagua moja. Sema hapa chini suluhisho lako linajibu nini. Hili haliwezi kubadilishwa kamwe, kwa hiyo unaweza pia kufunga ukurasa huu, kusubiri na kujaribu tena. Ulichoandika kimehifadhiwa.",
  'council.s.issueFailed': "Sehemu ya suala hili haikupakia, kwa hiyo bado huwezi kuongeza suluhisho.",
};

export default sw;
