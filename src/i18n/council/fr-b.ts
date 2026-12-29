// Council plan, December 2026, French: keys `council.b.*`. Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'council.b.busy.title': "Quelqu'un d'autre est en cours de vérification",
  'council.b.busy.body': "Tant que moins de quatre personnes sont vérifiées, une seule personne peut être vérifiée à la fois. Vous pouvez faire tout le reste en attendant. Seuls les votes réservés aux membres vérifiés attendent.",
  'council.b.steward.since': "{name} occupe la place depuis le {date}.",
  'council.b.steward.reset': "Réinitialiser libère la place et supprime les demandes de cette personne. Elle pourra demander de nouveau.",
  'council.b.steward.openMenu': "Ouvrir le menu. Une personne occupe la place de vérification depuis plus d'un jour.",
  'council.b.vouch.meaning': "Portez-vous garant·e seulement d'une personne que vous connaissez : vous l'avez rencontrée, ou vous avez travaillé avec elle sur la durée. Un seul appel vidéo avec une personne inconnue ne suffit pas. Vous ne pourrez pas revenir sur ce choix.",
  'council.b.membersOnlyNote': "Seuls les membres peuvent lire cette communauté : ses problèmes, solutions et commentaires, et cette liste. Les personnes qui gèrent les serveurs des membres peuvent aussi la lire.",
  'council.b.members.count.one': "{n} membre.",
  'council.b.members.count.other': "{n} membres.",
  'council.b.menu.more.one': "{n} autre personne attend",
  'council.b.menu.more.other': "{n} autres personnes attendent",
  'council.b.group.title': "Un lien pour votre groupe",
  'council.b.group.body': "Toute personne qui a ce lien peut demander à rejoindre. Vous décidez qui entre. Ne le publiez pas : une porte accepte 500 demandes en tout.",
  'council.b.group.make': "Créer mon lien de groupe",
  'council.b.group.copy': "Copier le message",
  'council.b.group.message': "{by} vous invite dans {community} sur Gloki. Ouvrez le lien et appuyez sur Rejoindre. Je vous laisse entrer ensuite.",
  'council.b.group.messageUnnamed': "Vous êtes invité·e dans {community} sur Gloki. Ouvrez le lien et appuyez sur Rejoindre. Je vous laisse entrer ensuite.",
  'council.b.group.failed': "Votre lien de groupe n'a pas été créé. {error}",
  'council.b.group.copyFailed': "Le message n'a pas été copié. Réessayez.",
  'council.b.group.shareFailed': "Le message n'a pas été partagé. Copiez-le plutôt.",
  'council.b.waiting.title': "En attente ({w})",
  'council.b.waiting.body': "Ces personnes ont appuyé sur Rejoindre dans votre lien. Laissez entrer seulement les personnes que vous connaissez.",
  'council.b.waiting.noName': "Aucun nom donné",
  'council.b.waiting.max': "{max} au plus à la fois.",
  'council.b.waiting.warning': "Chaque personne peut tout lire ici. Personne ne peut être retiré. Les noms sont ceux que les personnes ont écrits.",
  'council.b.waiting.cta.zero': "Laisser entrer les personnes cochées",
  'council.b.waiting.cta.one': "Laisser entrer les personnes cochées ({n})",
  'council.b.waiting.cta.other': "Laisser entrer les personnes cochées ({n})",
  'council.b.waiting.done.one': "{n} personne peut entrer. Si sa page est ouverte, elle rejoint toute seule. Sinon, elle rouvre votre lien.",
  'council.b.waiting.done.other': "{n} personnes peuvent entrer. Si leur page est ouverte, elles rejoignent toutes seules. Sinon, elles rouvrent votre lien.",
  'council.b.waiting.failed': "Personne n'a pu entrer. {error}",
  'council.b.waiting.unknown': "Nous ne savons pas si ces personnes peuvent entrer. {error}",
};

export default fr;
