// Issue pathway, French: keys `pathway.causes.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.causes.rule': "Une cause monte quand quelqu'un est d'accord et descend quand quelqu'un n'est pas d'accord. Chaque nouvelle solution doit répondre à l'une des 5 premières.",
  'pathway.causes.agreeCount': "D'accord · {n}",
  'pathway.causes.disagreeCount': "Pas d'accord · {n}",
  'pathway.causes.group': "Dites si vous êtes d'accord avec cette cause",
  'pathway.causes.hint': "Choisissez « D'accord » si vous pensez que c'est vraiment une cause du problème, « Pas d'accord » sinon.",
  'pathway.causes.voteFailed': "Cela n'a pas marché. Réessayez.",
  'pathway.causes.lockedMembers': "Seuls les membres de cette communauté peuvent ajouter des causes et dire s'ils sont d'accord.",
  'pathway.causes.lockedVerified': "Seuls les membres vérifiés de cette communauté peuvent ajouter des causes et dire s'ils sont d'accord.",
  'pathway.causes.placeholder': "Qu'est-ce qui cause ce problème ? Une cause par message.",
  'pathway.causes.add': 'Ajouter la cause',
  'pathway.causes.adding': 'Ajout…',
  'pathway.causes.disclosure': "Toute personne qui peut lire ce sujet voit votre cause et votre nom. La supprimer la retire de la page ; l'historique du sujet la garde.",
  'pathway.causes.replyDisclosure': "Toute personne qui peut lire ce sujet voit votre réponse et votre nom. La supprimer la retire de la page ; l'historique du sujet la garde.",
  'pathway.causes.added': 'Votre cause est ajoutée.',
  'pathway.causes.count.one': '{n} cause',
  'pathway.causes.count.other': '{n} causes',
  'pathway.causes.emptyTitle': "Aucune cause pour l'instant",
  'pathway.causes.emptyBody': "Qu'est-ce qui cause ce problème ? Ajoutez la première cause.",
  'pathway.causes.sortTop': "Plus d'accords",
  'pathway.causes.sortLabel': 'Trier les causes',
  'pathway.causes.back': 'Retour à toutes les causes',
  'pathway.causes.loadFailed': 'Les causes ne se sont pas chargées. {detail}',
  'pathway.causes.deleted': 'Supprimée par son auteur',
  'pathway.causes.deleteTitle': 'Supprimer cette cause ?',
  'pathway.causes.deleteReplyTitle': 'Supprimer cette réponse ?',
  'pathway.causes.deleteBody': "Elle disparaît de la page pour tout le monde. L'historique du sujet la garde. Impossible d'annuler.",
  'pathway.causes.deleteFailed': "Rien n'a été supprimé. Réessayez.",
  'pathway.causes.aMember': 'Un membre',
};

export default fr;
