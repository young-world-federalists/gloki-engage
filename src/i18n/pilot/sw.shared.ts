// Pilot round, Swahili: keys `pilot.shared.*`. Owner: the chair (skeleton strings; ask before adding).
// English is the inline default at each `t('pilot.shared.…', '…')` call. One entry
// per line, as in src/i18n/sw.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pilot.shared.steps': "Hatua za raundi hii",
  'pilot.shared.step.write': "Andika",
  'pilot.shared.step.vote': "Piga kura",
  'pilot.shared.step.result': "Matokeo",
  'pilot.shared.roundMissing.title': "Raundi hii haiwezi kufunguliwa",
  'pilot.shared.roundMissing.body': "Huenda kiungo si sahihi, huenda raundi ni ya jumuiya ambayo hujajiunga nayo, au huenda seva yake haipo mtandaoni.",
  'pilot.shared.tryAgain': "Jaribu tena",
  'pilot.shared.home': "Nenda mwanzo",
  'pilot.shared.loadingRound': "Inafungua raundi…",
  'pilot.shared.resultMissing.title': "Kiungo hiki cha matokeo hakijakamilika",
  'pilot.shared.resultMissing.body': "Mwombe aliyekutumia kiungo kamili.",
  'pilot.shared.inviteBroken.title': "Kiungo hiki cha mwaliko hakijakamilika",
  'pilot.shared.inviteBroken.body': "Mwombe aliyekualika akutumie kiungo tena.",
  'pilot.shared.inviteContinue': "Endelea",
  'pilot.shared.rounds.title': "Raundi zako",
  'pilot.shared.rounds.loading': "Inatafuta raundi yako…",
  'pilot.shared.rounds.none.title': "Bado hauko katika raundi yoyote",
  'pilot.shared.rounds.none.body': "Fungua kiungo cha mwaliko ulichotumiwa. Kinakupeleka kwenye raundi yako.",
  'pilot.shared.rounds.open': "Fungua",
  'pilot.shared.menu.round': "Raundi yako",
};

export default sw;
