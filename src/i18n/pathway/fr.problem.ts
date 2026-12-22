// Issue pathway, French: keys `pathway.problem.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const fr: Dictionary = {
  'pathway.problem.moreNeeded.one': "Il faut encore {k} membre qui l'appuie.",
  'pathway.problem.moreNeeded.other': "Il faut encore {k} membres qui l'appuient.",
  'pathway.problem.metHint': "Assez de membres l'ont appuyé.",
  'pathway.problem.rule': "Il peut passer à l'étape suivante quand au moins la moitié des membres l'ont appuyé, y compris la personne qui l'a lancé.",
  'pathway.problem.met': "Assez de membres l'ont appuyé",
  'pathway.problem.secondedCount.one': "{n} appui",
  'pathway.problem.secondedCount.other': "{n} appuis",
  'pathway.problem.teaserCount.one': "{n} membre l'a appuyé",
  'pathway.problem.teaserCount.other': "{n} membres l'ont appuyé",
  'pathway.problem.undo': "Touchez de nouveau pour annuler.",
};

export default fr;
