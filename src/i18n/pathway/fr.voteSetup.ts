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
  'pathway.voteSetup.counting': "Décompte des personnes qui seraient sur la liste électorale…",
  'pathway.voteSetup.line2Start': "La liste électorale est faite quand un auteur met en place le vote secret, à partir des membres qui peuvent y figurer à ce moment-là.",
  'pathway.voteSetup.plannedTitle': "Terminer la préparation du vote secret",
  'pathway.voteSetup.plannedBody': "Ce vote a été lancé comme vote secret. Les membres ne peuvent pas voter tant qu'un auteur ne l'a pas préparé ici.",
  'pathway.voteSetup.openedFirst': "Quelqu'un a voté ouvertement avant que le vote secret soit prêt : ce vote ne peut donc plus être qu'ouvert.",
  'pathway.voteSetup.makeOpenFailed': "Le vote n'a pas pu être changé en vote ouvert pour l'instant.",
  'pathway.voteSetup.closeUntilSetUp': "Vous pouvez changer l'heure de clôture tant que le vote n'est pas mis en place.",
  'pathway.voteSetup.closeSaveFailed': "La nouvelle heure de clôture n'a pas pu être enregistrée. Rien n'a changé pour ce sujet. Réessayez.",
  'pathway.voteSetup.waitNote': "Gardez cette page ouverte et votre téléphone allumé jusqu'à ce que chaque étape soit faite. Cela peut prendre quelques minutes.",
  'pathway.voteSetup.cutOff': "La dernière mise en place sur cet appareil ne s'est pas terminée, sans doute parce que la page a été fermée ou que le téléphone s'est mis en veille. Rien n'a changé pour ce sujet. Mettez-le en place à nouveau.",
};

export default fr;
