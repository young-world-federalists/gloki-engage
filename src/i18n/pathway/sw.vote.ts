// Issue pathway, Swahili: keys `pathway.vote.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.vote.offBallotNoReview': "Hayako kwenye kura hii kwa sababu hayana tathmini: {n}.",
  'pathway.vote.statusOpen.one': "Kura iko wazi · suluhisho {n}",
  'pathway.vote.statusOpen.other': "Kura iko wazi · suluhisho {n}",
  'pathway.vote.secretStatusOpen.one': "Kura ya siri iko wazi · suluhisho {n}",
  'pathway.vote.secretStatusOpen.other': "Kura ya siri iko wazi · suluhisho {n}",
  'pathway.vote.youGaveHearts': "Masuluhisho uliyoyapa mioyo: {n} kati ya {total}.",
  'pathway.vote.send': "Tuma kura yangu",
  'pathway.vote.final': "Huwezi kubadilisha kura yako baada ya kuituma.",
  'pathway.vote.noClose': "Kura inaweza kufungwa na {mover} pekee. Hakuna muda wa kufunga uliowekwa.",
  'pathway.vote.noCloseYou': "Ni wewe pekee unayeweza kufunga kura. Hakuna muda wa kufunga uliowekwa.",
  'pathway.vote.noCloseYouAndOthers': "Ni wewe na {names} pekee mnaoweza kufunga kura. Hakuna muda wa kufunga uliowekwa.",
  'pathway.vote.madeSecret': "Mioyo yako haikutumwa: kura hii imefanywa ya siri sasa hivi. Iweke tena kwenye karatasi ya kura ya siri.",
  'pathway.vote.addHeartTo': "Ongeza moyo kwa: {start}",
  'pathway.vote.takeHeartFrom': "Ondoa moyo kutoka: {start}",
  'pathway.vote.previewHead': "Hii ndiyo karatasi ya kura, ya kusoma tu.",
  'pathway.vote.barPoints': "Pointi: {used} kati ya {pool}",
  'pathway.vote.barNote': "Si ya siri. Huwezi kuibadilisha baadaye.",
  'pathway.vote.disclosure': "Kura hii si ya siri. Yeyote anayeweza kusoma suala hili anaweza kuona nani alitoa mioyo kwa nini. Huwezi kubadilisha kura yako baada ya kuituma.",
  'pathway.vote.openWhere': "Kura yako imepokelewa. Kura hii ni ya wazi, kwa hiyo mioyo yako inahifadhiwa kwenye suala lenyewe, kwa jina lako. Haijalishi ulitumia kivinjari gani, na hakuna sanduku la kura linalohusika.",
  'pathway.vote.secretWhere': "Ukurasa huu ulifunga kura yako na kuikabidhi kwa masanduku ya kura. Hakuna programu ya sanduku ya kufungua wala sanduku la kuchagua: kila kura ya siri hupita kwenye masanduku yote mawili, ili hakuna moja peke yake linaloweza kujua ni ya nani.",
  'pathway.vote.secretWhereDirect': "Ukurasa huu ulikabidhi kura yako kwa masanduku ya kura. Hakuna programu ya sanduku ya kufungua wala sanduku la kuchagua.",
  'pathway.vote.settingUp': "Kura ya siri inaandaliwa. Utaweza kupiga kura itakapofunguliwa.",
  'pathway.vote.planUnreadable': "Hatukuweza kusoma jinsi kura hii ilivyoandaliwa, kwa hiyo hakuna karatasi ya kura inayoonyeshwa. Jaribu tena, au pakia upya ukurasa.",
  'pathway.vote.planMismatch': "Karatasi hii ya kura inaacha nje suluhisho lililotimiza kanuni.",
  'pathway.vote.closedUnsent': "Mioyo yako haikutumwa kabla kura kufungwa.",
  'pathway.vote.unknownChoice': "Programu hii haikuweza kupakia suluhisho hili. Bado liko kwenye karatasi ya kura.",
  // A secret vote's wording (W2-1): "sealed until voting closes", no "cast" (Ouri reads).
  'pathway.vote.secretDisclosure': "Kura hii ni ya siri. Hakuna jina linaloambatanishwa na kura yako, na inabaki imefungwa hadi upigaji kura uishe. Walio kwenye orodha ya wapiga kura wanaweza kuonekana. Masanduku ya kura hubeba kura. Kwa kawaida masanduku mawili hugawana kazi, na hakuna moja linaloweza peke yake kujua kura ipi ni ya nani. Sanduku moja lisipopatikana, au katika dakika za mwisho za kura, sanduku moja linaweza kujua. Yote mawili kwa pamoja yangeweza wakati wowote. Mfumo huu haujakaguliwa.",
  'pathway.vote.secretDisclosureDirect': "Kura hii ni ya siri. Hakuna jina linaloambatanishwa na kura yako, na inabaki imefungwa hadi upigaji kura uishe. Walio kwenye orodha ya wapiga kura wanaweza kuonekana. Masanduku ya kura hubeba kura. Katika toleo hili, sanduku linaweza kujua kura ipi ni ya nani. Mfumo huu haujakaguliwa.",
  'pathway.vote.inBoxBody': "Hakuna jina linaloambatanishwa nayo, na inabaki imefungwa hadi upigaji kura uishe. Matokeo yataonekana baada ya {date}.",
};

export default sw;
