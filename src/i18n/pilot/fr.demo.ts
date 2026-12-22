// Pilot round, French: keys `pilot.demo.*` (the sample round's phase switch). Owner: W3.
// English is the inline default at each `t('pilot.demo.…', '…')` call. One entry
// per line, as in src/i18n/fr.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pilot.demo.now': "Tour d’exemple : {phase}",
  'pilot.demo.jump': "Aller à une autre étape",
  'pilot.demo.who': "Vous le voyez comme {name}, une personne inventée qui en est membre et l’organise aussi. Aller à une autre étape :",
  'pilot.demo.phase.writing': "Écriture",
  'pilot.demo.phase.voting': "Vote",
  'pilot.demo.phase.voted': "Vote envoyé",
  'pilot.demo.phase.counting': "Dépouillement",
  'pilot.demo.phase.result': "Résultat",
  'pilot.demo.phase.published': "Publié",
  'pilot.demo.reset': "Recommencer",
  'pilot.demo.pdf': "Exemple : ce tour, ses participants et leurs votes sont inventés.",
};

export default fr;
