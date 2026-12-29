// Gloki on the home screen and passkeys at sign-in (26 Dec 2026), French: keys `council.i.*`.
// Drafts, for native review. The names of buttons on the phone are iOS's and Android's own French.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'council.i.title': "D'abord, mettez Gloki sur votre écran d'accueil",
  'council.i.why': "Sur un iPhone ou un iPad, Gloki sur l'écran d'accueil garde sa propre connexion et son propre bulletin, séparés de {browser}. Commencez dans l'icône, puis ouvrez Gloki uniquement depuis elle.",
  'council.i.thisBrowser': "ce navigateur",
  'council.i.copy': "Copiez votre invitation.",
  'council.i.copyButton': "Copier l'invitation",
  'council.i.copied': "Copiée.",
  'council.i.copyRefused': "Votre navigateur ne nous a pas laissés la copier. Sélectionnez le lien et copiez-le vous-même.",
  'council.i.add.safari': "Touchez Partager, puis « Sur l'écran d'accueil ». Si vous ne voyez pas Partager, touchez d'abord •••. « Sur l'écran d'accueil » peut se trouver sous Plus.",
  'council.i.add.chrome': "Touchez Partager à droite de la barre d'adresse, puis « Sur l'écran d'accueil ».",
  'council.i.add.other': "Dans le menu Partager de ce navigateur, touchez « Sur l'écran d'accueil ».",
  'council.i.open.invite': "Ouvrez Gloki depuis la nouvelle icône et touchez Coller l'invitation.",
  'council.i.open.signIn': "Ouvrez Gloki depuis la nouvelle icône et connectez-vous là.",
  'council.i.link.copy': "Copiez le lien que vous avez ouvert.",
  'council.i.link.copied': "Copié.",
  'council.i.link.refused': "Votre navigateur ne nous a pas laissés le copier. Sélectionnez le lien et copiez-le vous-même.",
  'council.i.link.open': "Ouvrez Gloki depuis la nouvelle icône et touchez Coller l'invitation. Cela ouvre aussi ce lien.",
  'council.i.stay': "Rester dans {browser}",
  'council.i.paste.title': "Vous avez une invitation ?",
  'council.i.paste.body': "Copiez le lien de l'invitation depuis votre message, ou depuis Safari, puis touchez Coller l'invitation.",
  'council.i.paste.button': "Coller l'invitation",
  'council.i.paste.notGloki': "Ce n'est pas un lien vers Gloki. Copiez le lien en entier et réessayez.",
  'council.i.paste.empty': "Rien n'a encore été copié. Copiez d'abord le lien.",
  'council.i.paste.field': "Ou collez le lien ici",
  'council.i.paste.open': "Ouvrir",
  'council.i.android.title': "Mettez Gloki sur votre écran d'accueil",
  'council.i.android.button': "Ajouter à l'écran d'accueil",
  'council.i.android.added': "Ajouté. Ouvrez désormais Gloki depuis son icône.",
  'council.i.android.menu': "Dans le menu de votre navigateur (⋮), touchez « Ajouter à l'écran d'accueil » ou « Installer l'application ».",
  'council.i.noPasskey.title': "Cet appareil ne peut pas encore créer de clé d'accès",
  'council.i.noPasskey.body': "Activez un verrouillage de l'écran (un code, une empreinte ou le visage) dans ses réglages, puis revenez. Ou utilisez un autre téléphone.",
  'council.i.steps.phone1': "Une page de votre nœud s'ouvre par-dessus Gloki. Votre nœud est le petit serveur qui garde votre compte.",
  'council.i.waiting.phone': "Approuvez sur la page de votre nœud avec votre clé d'accès. Elle se ferme d'elle-même et vous ramène ici. Il peut falloir jusqu'à une demi-minute avant de pouvoir approuver.",
  'council.i.keeper.apple': "Votre clé d'accès est gardée dans Mots de passe d'Apple. Avec le trousseau iCloud activé, elle est aussi sur vos autres appareils Apple et revient sur un nouvel iPhone.",
  'council.i.keeper.google': "Votre clé d'accès est gardée dans le Gestionnaire de mots de passe de Google. Un nouveau téléphone Android connecté au même compte Google la retrouve.",
};

export default fr;
