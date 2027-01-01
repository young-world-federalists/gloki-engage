// Council plan, December 2026, French: keys `council.d.*`. Drafts, for native review.
// One entry per line; `npm run check:council-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'council.d.invite.open': "Rejoignez {name} sur Gloki. Ouvrez ce lien et appuyez sur Rejoindre :",
  'council.d.invite.openUnnamed': "Rejoignez ma communauté sur Gloki. Ouvrez ce lien et appuyez sur Rejoindre :",
  'council.d.invite.aCommunity': "une communauté",
  'council.d.invite.key': "{by} vous invite à rejoindre {name} sur Gloki. Ouvrez le lien et appuyez sur Rejoindre. Ce lien est pour vous seul et fonctionne pendant {n} heures.",
  'council.d.invite.keyNoName': "On vous invite à rejoindre {name} sur Gloki. Ouvrez le lien et appuyez sur Rejoindre. Ce lien est pour vous seul et fonctionne pendant {n} heures.",
  'council.d.vouch.message': "Mon identité est vérifiée sur Gloki. Si nous nous connaissons et que vous voulez que je confirme que vous êtes une personne réelle, ouvrez ce lien et demandez-le-moi :",
  'council.d.issue.share': "« {title} » est un sujet dans {community} sur Gloki. Lisez-le ici :",
  'council.d.issue.shareMo': "Il y a un sujet dans {community} sur Gloki. Les membres peuvent le lire ici :",
  'council.d.issue.copied': "Le message avec le lien est copié.",
  'council.d.result.copied': "Le message avec le lien est copié.",
  'council.d.result.aCommunity': "Une communauté",
  'council.d.result.votedOn': "Vote dans {community} sur « {title} ».",
  'council.d.result.winner': "Le plus de cœurs : « {winner} ».",
  'council.d.result.noWinner': "Aucune solution n'a gagné.",
  'council.d.result.turnout.one': "{n} personne a voté, sur {v} qui pouvaient voter.",
  'council.d.result.turnout.other': "{n} personnes ont voté, sur {v} qui pouvaient voter.",
  'council.d.result.people.one': "{n} personne a voté.",
  'council.d.result.people.other': "{n} personnes ont voté.",
  'council.d.result.noteOpen': "Vote ouvert, non audité, non contraignant.",
  'council.d.result.noteSecret': "Vote secret, non audité, non contraignant.",
  'council.d.result.note': "Non audité, non contraignant.",
  'council.d.result.finished': "{community} a terminé un vote sur Gloki.",
  'council.d.result.membersRead': "Les membres peuvent lire le résultat ici :",
};

export default fr;
