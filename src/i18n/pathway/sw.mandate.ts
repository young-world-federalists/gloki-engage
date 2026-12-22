// Issue pathway, Swahili: keys `pathway.mandate.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.mandate.recapWinner': "Imechapishwa kama agizo la jumuiya.",
  'pathway.mandate.recapTied': "Kura zililingana, kwa hiyo hakuna agizo.",
  'pathway.mandate.recapEmpty': "Hakuna aliyepiga kura, kwa hiyo hakuna agizo.",
  'pathway.mandate.recapNoWinner': 'Hakuna suluhisho lililoshinda, kwa hiyo hakuna agizo.',
  'pathway.mandate.recapPeople.one': 'Mtu {n} alishiriki.',
  'pathway.mandate.recapPeople.other': 'Watu {n} walishiriki.',
  'pathway.mandate.recapCauses.one': 'Sababu au jibu {n} liliandikwa.',
  'pathway.mandate.recapCauses.other': 'Sababu na majibu {n} yaliandikwa.',
  'pathway.mandate.teaserNoWinner': 'Kura iliisha bila mshindi.',
  'pathway.mandate.noWinnerTitle': 'Kura iliisha bila mshindi',
};

export default sw;
