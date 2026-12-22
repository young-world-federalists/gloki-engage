// Issue pathway, Swahili: keys `pathway.solutions.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.solutions.allOnBallot': "Unga mkono masuluhisho unayoyapenda. Kila suluhisho linaingia kwenye karatasi ya kura.",
  'pathway.solutions.reviewedOnBallot': "Baadhi ya masuluhisho yana tathmini, kwa hiyo hayo tu ndiyo yanaingia kwenye karatasi ya kura: {k} kati ya {n}.",
  'pathway.solutions.help': "Andika suluhisho na useme nani afanye nini. Unga mkono masuluhisho unayoyapenda. Likishaongezwa, suluhisho haliwezi kubadilishwa wala kufutwa.",
  'pathway.solutions.authorNothing': "Hakuna kinachosubiri jibu lako kwa sasa.",
  'pathway.solutions.needsAnswer.one': "{n} linasubiri jibu lako",
  'pathway.solutions.needsAnswer.other': "{n} yanasubiri jibu lako",
  'pathway.solutions.reviewAsked.one': "Mtu 1 ameomba mtaalamu apitie suluhisho lako",
  'pathway.solutions.reviewAsked.other': "Watu {n} wameomba mtaalamu apitie suluhisho lako",
  'pathway.solutions.reviewBy': "Tathmini ya {name}",
  'pathway.solutions.hasReview': "lina tathmini",
  'pathway.solutions.metricsHint': "Ungepimaje mafanikio?",
};

export default sw;
