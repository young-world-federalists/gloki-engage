// Issue pathway, Swahili: keys `pathway.problem.*`. Drafts, for native review.
// One entry per line; `npm run check:pathway-i18n` checks it.
import type { Dictionary } from '../types';

const sw: Dictionary = {
  'pathway.problem.moreNeeded.one': "Mwanachama {k} zaidi anahitajika kuliunga mkono.",
  'pathway.problem.moreNeeded.other': "Wanachama {k} zaidi wanahitajika kuliunga mkono.",
  'pathway.problem.metHint': "Wanachama wa kutosha wameliunga mkono.",
  'pathway.problem.rule': "Linaweza kusonga mbele angalau nusu ya wanachama wakishaliunga mkono, akiwemo aliyelianzisha.",
  'pathway.problem.met': "Wanachama wa kutosha wameunga mkono",
  'pathway.problem.secondedCount.one': "Aliyeunga mkono: {n}",
  'pathway.problem.secondedCount.other': "Waliounga mkono: {n}",
  'pathway.problem.teaserCount.one': "Mwanachama {n} ameliunga mkono",
  'pathway.problem.teaserCount.other': "Wanachama {n} wameliunga mkono",
  'pathway.problem.undo': "Gusa tena kutendua.",
};

export default sw;
