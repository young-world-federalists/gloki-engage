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
  'pathway.vote.noClose': "Ni {mover} pekee anayeweza kufunga kura. Hakuna muda wa kufunga uliowekwa.",
  'pathway.vote.noCloseYou': "Ni wewe pekee unayeweza kufunga kura. Hakuna muda wa kufunga uliowekwa.",
  'pathway.vote.noCloseYouAndOthers': "Ni wewe na {names} pekee mnaoweza kufunga kura. Hakuna muda wa kufunga uliowekwa.",
  'pathway.vote.madeSecret': "Mioyo yako haikutumwa: kura hii imefanywa ya siri sasa hivi. Iweke tena kwenye karatasi ya kura ya siri.",
  'pathway.vote.addHeartTo': "Ongeza moyo kwa: {start}",
  'pathway.vote.takeHeartFrom': "Ondoa moyo kutoka: {start}",
  'pathway.vote.previewHead': "Hii ndiyo karatasi ya kura, ya kusoma tu.",
  'pathway.vote.teaser': "Tuma kura yako",
  'pathway.vote.barPoints': "Pointi: {used} kati ya {pool}",
  'pathway.vote.barNote': "Si ya siri. Huwezi kuibadilisha baadaye.",
  'pathway.vote.disclosure': "Kura hii si ya siri. Yeyote anayeweza kusoma suala hili anaweza kuona nani alitoa mioyo kwa nini. Huwezi kubadilisha kura yako baada ya kuituma.",
  'pathway.vote.settingUp': "Kura ya siri inaandaliwa. Utaweza kupiga kura itakapofunguliwa.",
  'pathway.vote.planUnreadable': "Hatukuweza kusoma jinsi kura hii ilivyoandaliwa, kwa hiyo hakuna karatasi ya kura inayoonyeshwa. Jaribu tena, au pakia upya ukurasa.",
  'pathway.vote.planMismatch': "Karatasi hii ya kura inaacha nje suluhisho lililotimiza kanuni.",
  'pathway.vote.closedUnsent': "Mioyo yako haikutumwa kabla kura kufungwa.",
  'pathway.vote.unknownChoice': "Programu hii haikuweza kupakia suluhisho hili. Bado liko kwenye karatasi ya kura.",
};

export default sw;
