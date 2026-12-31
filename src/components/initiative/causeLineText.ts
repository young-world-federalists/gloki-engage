// The words of the line that says what a solution answers (CauseLine.tsx), apart
// from the component so that plain text (a copied or printed result) says the same.
// Pure: no React, no reads (npm run test:council).
import type { TFunction } from '../../i18n';
import { solutionAnswer } from '../../services/pathway/solutionFields.ts';

export interface CauseLineFacts {
  /** What the solution stores: a cause's id, `other:` and a reason, or nothing. */
  causeId?: string;
  /** The cause's text, when the caller's list of causes still holds it. */
  causeText?: string;
  /** Whether that list has loaded. Default true. */
  causesLoaded?: boolean;
}

/** The line, or null while it is not known yet: then show nothing. */
export function causeLineText(t: TFunction, { causeId, causeText, causesLoaded = true }: CauseLineFacts): string | null {
  const answer = solutionAnswer(causeId);
  if (answer.kind === 'none') return t('causes.beforeRank', 'No cause named');
  // The solution carries the reason itself, so there is no list to wait for.
  if (answer.kind === 'other') return t('council.s.answersOther', 'Answers something else: {reason}', { reason: answer.reason });
  if (causeText) return t('pathway.causes.answers', 'Answers: {cause}', { cause: causeText });
  // "Not loaded yet" is not "deleted".
  if (!causesLoaded) return null;
  return t('pathway.causes.answersDeleted', 'Answers a cause its writer deleted.');
}
