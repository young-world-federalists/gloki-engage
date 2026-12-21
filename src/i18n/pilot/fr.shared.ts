// Pilot round, French: keys `pilot.shared.*`. Owner: the chair (skeleton strings; ask before adding).
// English is the inline default at each `t('pilot.shared.…', '…')` call. One entry
// per line, as in src/i18n/fr.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pilot.shared.steps': "Étapes de ce tour",
  'pilot.shared.step.write': "Écrire",
  'pilot.shared.step.vote': "Voter",
  'pilot.shared.step.result': "Résultat",
  'pilot.shared.roundMissing.title': "Ce tour ne peut pas être ouvert",
  'pilot.shared.roundMissing.body': "Le lien est peut-être incorrect, le tour appartient peut-être à une communauté que vous n’avez pas rejointe, ou son serveur est peut-être hors ligne.",
  'pilot.shared.tryAgain': "Réessayer",
  'pilot.shared.home': "Aller au début",
  'pilot.shared.loadingRound': "Ouverture du tour…",
  'pilot.shared.resultMissing.title': "Ce lien vers le résultat est incomplet",
  'pilot.shared.resultMissing.body': "Demandez le lien complet à la personne qui vous l’a envoyé.",
  'pilot.shared.inviteBroken.title': "Ce lien d’invitation est incomplet",
  'pilot.shared.inviteBroken.body': "Demandez à la personne qui vous a invité de renvoyer le lien.",
  'pilot.shared.inviteContinue': "Continuer",
  'pilot.shared.rounds.title': "Vos tours",
  'pilot.shared.rounds.loading': "Recherche de votre tour…",
  'pilot.shared.rounds.none.title': "Vous ne participez encore à aucun tour",
  'pilot.shared.rounds.none.body': "Ouvrez le lien d’invitation que vous avez reçu. Il vous mène à votre tour.",
  'pilot.shared.rounds.open': "Ouvrir",
  'pilot.shared.menu.round': "Votre tour",
};

export default fr;
