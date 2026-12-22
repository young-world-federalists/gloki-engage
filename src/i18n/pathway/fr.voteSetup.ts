// Issue pathway, French: keys `pathway.voteSetup.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.voteSetup.offerTitle': "Ce vote n'est pas secret : tout le monde peut voir qui a donné des cœurs à quoi",
  'pathway.voteSetup.line1': "Aucun nom n'est attaché à un bulletin. Avec peu de votants, ou des votants qui ont tous choisi la même chose, le résultat peut quand même montrer comment les gens ont voté.",
  'pathway.voteSetup.line2': "La liste électorale est faite maintenant, à partir des membres comptés ci-dessous. Personne ne pourra être ajouté ensuite.",
  'pathway.voteSetup.line3': "Les résultats s'affichent après l'heure de clôture. Vous ne pourrez ni clore le vote plus tôt, ni changer l'heure de clôture, ni annuler.",
  'pathway.voteSetup.roll.one': "{r} membre sur {m} sera sur la liste électorale.",
  'pathway.voteSetup.roll.other': "{r} membres sur {m} seront sur la liste électorale.",
  'pathway.voteSetup.unverified.one': "{u} membre n'est pas encore vérifié et ne peut donc pas y figurer.",
  'pathway.voteSetup.unverified.other': "{u} membres ne sont pas encore vérifiés et ne peuvent donc pas y figurer.",
  'pathway.voteSetup.noPaper.one': "{p} autre membre ne peut pas y figurer : il n'a pas ouvert la communauté depuis l'arrivée des votes secrets.",
  'pathway.voteSetup.noPaper.other': "{p} autres membres ne peuvent pas y figurer : ils n'ont pas ouvert la communauté depuis l'arrivée des votes secrets.",
};

export default fr;
