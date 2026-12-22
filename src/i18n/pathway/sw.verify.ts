// Issue pathway, Swahili: keys `pathway.verify.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.verify.needToVote.one': "Ili upige kura kwenye suala hili unahitaji mdhamini 1 aliyethibitishwa. Unao {n}.",
  'pathway.verify.needToVote.other': "Ili upige kura kwenye suala hili unahitaji wadhamini {r} waliothibitishwa. Unao {n}.",
  'pathway.verify.needToVoteNoCount': "Ili upige kura kwenye suala hili unahitaji kuthibitishwa.",
  'pathway.verify.secretList': "Orodha ya wapiga kura ya kura ya siri huwekwa inapoandaliwa, kwa hiyo thibitishwa kabla ya hapo.",
  'pathway.verify.openLate': "Ukithibitishwa kabla kura haijaisha, bado unaweza kupiga kura.",
  'pathway.verify.gateBody.one': "Wanachama waliothibitishwa tu ndio wanaoweza kushiriki hapa. Unahitaji mdhamini 1 aliyethibitishwa; unao {n}. Waombe watu wanaokujua.",
  'pathway.verify.gateBody.other': "Wanachama waliothibitishwa tu ndio wanaoweza kushiriki hapa. Unahitaji wadhamini {r} waliothibitishwa; unao {n}. Waombe watu wanaokujua.",
  'pathway.verify.gateBodyNoCount': "Wanachama waliothibitishwa tu ndio wanaoweza kushiriki hapa. Waombe watu wanaokujua wakudhamini.",
};

export default sw;
