// Pilot round, French: keys `pilot.join.*`. Owner: W4.
// English is the inline default at each `t('pilot.join.…', '…')` call. One entry
// per line, as in src/i18n/fr.ts; `npm run check:pilot-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pilot.join.step.write': "Écrivez un projet de résolution, ou cosignez-en un",
  'pilot.join.step.writeBy': "Rejoignez et écrivez avant le {when}",
  'pilot.join.step.vote': "Votez sur les projets",
  'pilot.join.step.voteBy': "Fin du vote : le {when}",
  'pilot.join.step.result': "Découvrez le résultat ensemble",
  'pilot.join.step.resultAt': "Il est dévoilé à la fin du vote",
  'pilot.join.inApp.title': "Ouvrez cette page dans Chrome ou Safari",
  'pilot.join.inApp.body': "Vous êtes dans le navigateur d’une application de messagerie, où la connexion avec une clé d’accès (passkey) échoue souvent. Copiez le lien, puis collez-le dans Chrome ou Safari.",
  'pilot.join.inApp.link': "Votre lien d’invitation",
  'pilot.join.title': "{name} vous invite",
  'pilot.join.titleUnnamed': "Vous avez reçu une invitation",
  'pilot.join.lead': "à décider ceci avec {community} :",
  'pilot.join.leadUnnamed': "à décider ceci ensemble :",
  'pilot.join.leadNoQuestion': "à écrire et choisir une résolution ensemble.",
  'pilot.join.ended.title': "Le vote de ce tour est terminé",
  'pilot.join.ended.body': "Demandez le lien vers le résultat à la personne qui vous a envoyé l’invitation.",
  'pilot.join.late.title': "Le délai pour rejoindre est passé",
  'pilot.join.late.body': "Les personnes qui arrivent maintenant ne peuvent pas voter dans ce tour. Parlez-en à la personne qui vous a envoyé l’invitation avant de continuer.",
  'pilot.join.device': "Vous voterez depuis cet appareil et ce navigateur. Rejoignez donc le tour avec ceux que vous utiliserez pour voter.",
  'pilot.join.goAnyway': "Rejoindre ici quand même",
  'pilot.join.go': "Rejoindre le tour",
  'pilot.join.failed.title': "Vous n’êtes pas encore dans le tour",
  'pilot.join.leave': "Quitter cette invitation",
  'pilot.join.joining.title': "Nous vous faisons entrer",
  'pilot.join.joining.slow': "C’est toujours en cours. Cela peut prendre une minute, merci de garder cette page ouverte.",
  'pilot.join.joining.body': "Inscription et préparation de votre bulletin de vote…",
  'pilot.join.waiting.title': "Encore une étape : un membre doit vous faire entrer",
  'pilot.join.waiting.send': "Envoyez ce lien à {name}, ou à votre groupe de discussion. Tout membre peut l’ouvrir et vous faire entrer.",
  'pilot.join.waiting.sendUnnamed': "Envoyez ce lien à la personne qui vous a envoyé l’invitation, ou à votre groupe de discussion. Tout membre peut l’ouvrir et vous faire entrer.",
  'pilot.join.waiting.link': "Votre lien de demande",
  'pilot.join.waiting.missed': "La dernière vérification est restée sans réponse. Cette page réessaiera d’elle-même.",
  'pilot.join.waiting.checking': "Cette page continue de vérifier. Vous pouvez la laisser ouverte et y revenir.",
  'pilot.join.waiting.now': "On m’a fait entrer, vérifier maintenant",
  'pilot.join.arrived.title': "Vous y êtes",
  'pilot.join.arrived.body': "Voici avec qui vous allez décider.",
  'pilot.join.arrived.go': "Aller au tour",
  'pilot.join.broken.body': "Il en manque une partie, ce qui arrive quand un lien est copié ou transféré. Demandez un nouveau lien à la personne qui vous a envoyé l’invitation, puis touchez-le.",
  'pilot.join.profile': "Recherche de votre profil…",
};

export default fr;
