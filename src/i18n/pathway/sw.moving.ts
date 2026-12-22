// Issue pathway, Swahili: keys `pathway.moving.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.moving.youMove': "Ni wewe pekee unayeweza kulipeleka suala hili hatua inayofuata.",
  'pathway.moving.youAndOthersMove': "Ni wewe na {names} pekee mnaoweza kulipeleka suala hili hatua inayofuata.",
  'pathway.moving.nextWaiting': "Inayofuata: {stage}. Ni {mover} pekee anayeweza kuianzisha.",
  'pathway.moving.nextReady': "Inayofuata: {stage}. Ni {mover} pekee anayeweza kuianzisha, na anaweza kufanya hivyo sasa.",
  'pathway.moving.publishAfterCount': "Kura zikishahesabiwa, ni {mover} pekee anayeweza kuchapisha matokeo.",
  'pathway.moving.toCauses': "Hamia Sababu",
  'pathway.moving.toSolutions': "Hamia Suluhisho",
  'pathway.moving.startVote': "Anzisha kura",
  'pathway.moving.endVote': "Funga kura na uchapishe",
  'pathway.moving.publish': "Chapisha matokeo",
  'pathway.moving.confirmTitle': "{action}?",
  'pathway.moving.effectCauses': "Kuunga mkono kunafungwa, na maandishi ya tatizo hayawezi kubadilishwa tena. Wanachama wanataja kinachosababisha tatizo.",
  'pathway.moving.effectSolutions': "Wanachama wanaweza kuongeza suluhisho na kuyaunga mkono. Sababu zinabaki wazi.",
  'pathway.moving.effectVote': "Upigaji kura unaanza mara moja. Hakuna atakayeweza kuongeza au kuunga mkono suluhisho baada ya hapo. Yeyote anayeweza kusoma suala hili ataona nani alitoa mioyo kwa nini.",
  'pathway.moving.effectVoteSecretOffer': "Ili iwe ya siri, iandae mara tu baada ya kuanza, kabla mtu yeyote hajapiga kura.",
  'pathway.moving.effectEndOpen': "Upigaji kura unaisha sasa. Suluhisho lenye mioyo mingi zaidi linakuwa agizo. Hakuna atakayeweza kupiga kura baada ya hapo.",
  'pathway.moving.effectEndOpenNoWinner': "Upigaji kura unaisha sasa. Hakuna atakayeweza kupiga kura baada ya hapo.",
  'pathway.moving.effectEndSecret': "Hii ni kura ya siri. Utaweza kuchapisha matokeo baada tu ya kura kufungwa na kuhesabiwa.",
  'pathway.moving.noReturn': "Haliwezi kurudi hatua iliyopita.",
  'pathway.moving.nowAt': "Suala hili sasa liko katika hatua ya {stage}.",
  'pathway.moving.warnNoCauses': "Hakuna sababu bado. Masuluhisho hayatajibu sababu yoyote.",
  'pathway.moving.refuseNoSolutions': "Bado hakuna suluhisho. Kura inahitaji angalau moja, na hakuna linaloweza kuongezwa ikishaanza.",
  'pathway.moving.warnOneSolution': "Kuna suluhisho moja tu. Wapiga kura hawatakuwa na cha kuchagua.",
  'pathway.moving.warnUnverified.one': "Mwanachama {u} kati ya {m} bado hajathibitishwa. Wanachama waliothibitishwa tu ndio wanaoweza kupiga kura.",
  'pathway.moving.warnUnverified.other': "Wanachama {u} kati ya {m} bado hawajathibitishwa. Wanachama waliothibitishwa tu ndio wanaoweza kupiga kura.",
  'pathway.moving.warnVoted.one': "Mwanachama {n} amepiga kura hadi sasa. Kufunga sasa kunawaacha nje wote ambao hawajapiga kura.",
  'pathway.moving.warnVoted.other': "Wanachama {n} wamepiga kura hadi sasa. Kufunga sasa kunawaacha nje wote ambao hawajapiga kura.",
};

export default sw;
