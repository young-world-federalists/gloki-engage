// Issue pathway, Swahili: keys `pathway.vote.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.vote.offBallotNoReview': "Hayako kwenye kura hii kwa sababu hayana tathmini: {n}.",
  'pathway.vote.statusOpen.one': "Kura iko wazi · suluhisho {n}",
  'pathway.vote.statusOpen.other': "Kura iko wazi · suluhisho {n}",
  'pathway.vote.secretStatusOpen.one': "Kura ya siri iko wazi · suluhisho {n}",
  'pathway.vote.secretStatusOpen.other': "Kura ya siri iko wazi · suluhisho {n}",
  'pathway.vote.turnoutMembers.one': "Mwanachama {n} kati ya {m} amepiga kura ({pct}%)",
  'pathway.vote.turnoutMembers.other': "Wanachama {n} kati ya {m} wamepiga kura ({pct}%)",
  'pathway.vote.turnoutList.one': "Mtu {n} kati ya {m} walio kwenye orodha ya wapiga kura amepiga kura ({pct}%)",
  'pathway.vote.turnoutList.other': "Watu {n} kati ya {m} walio kwenye orodha ya wapiga kura wamepiga kura ({pct}%)",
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
};

export default sw;
