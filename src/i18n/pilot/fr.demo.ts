// Pilot round, French: keys `pilot.demo.*` (the sample round's phase switch). Owner: W3.
// English is the inline default at each `t('pilot.demo.…', '…')` call. One entry
// per line, as in src/i18n/fr.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pilot.demo.title': "Tour d’exemple : aller à",
  'pilot.demo.phase.writing': "Écriture",
  'pilot.demo.phase.voting': "Vote",
  'pilot.demo.phase.voted': "Vote envoyé",
  'pilot.demo.phase.counting': "Dépouillement",
  'pilot.demo.phase.result': "Résultat",
  'pilot.demo.phase.published': "Publié",
  'pilot.demo.reset': "Recommencer",
};

export default fr;
