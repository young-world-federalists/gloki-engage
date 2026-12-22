// Pilot round, Swahili: keys `pilot.demo.*` (the sample round's phase switch). Owner: W3.
// English is the inline default at each `t('pilot.demo.…', '…')` call. One entry
// per line, as in src/i18n/sw.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pilot.demo.now': "Raundi ya mfano: {phase}",
  'pilot.demo.jump': "Nenda kwenye hatua nyingine",
  'pilot.demo.who': "Unaiona kama {name}, mwanachama wa kubuni ambaye pia ni mwandaaji wa raundi. Nenda kwenye hatua nyingine:",
  'pilot.demo.phase.writing': "Kuandika",
  'pilot.demo.phase.voting': "Kupiga kura",
  'pilot.demo.phase.voted': "Kura imetumwa",
  'pilot.demo.phase.counting': "Kuhesabu",
  'pilot.demo.phase.result': "Matokeo",
  'pilot.demo.phase.published': "Yamechapishwa",
  'pilot.demo.reset': "Anza upya",
  'pilot.demo.pdf': "Mfano: raundi hii, watu wake na kura zake ni za kubuni.",
};

export default sw;
