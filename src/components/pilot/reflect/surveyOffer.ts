import { useRound } from '../../../pages/pilot/RoundContext';
import { paths, research, surveyItems, type RoundRef, type SurveyItem } from '../../../services/pilot';
import { useKept } from './kept';

export type Moment = SurveyItem['moment'];

const PART = 'questions';

/** The survey's own screen, a part of the thank-you page. */
export const surveyPath = (ref: RoundRef, moment: Moment): string => `${paths.roundPath(ref, 'thanks')}?${PART}=${moment}`;

/** The part of the survey an address asks for. */
export function momentIn(search: string): Moment | null {
  const part = new URLSearchParams(search).get(PART);
  return part === 'after-sending' || part === 'after-result' ? part : null;
}

/**
 * The questions of one part, or null when they are not for this person now:
 * research is off, they did not agree to share survey answers, or handed over
 * already. The questions after sending end when the result is known, because
 * the result would colour them; the others begin there.
 */
export function useSurveyOffer(moment: Moment): { version: string; items: SurveyItem[] } | null {
  const { ref, round, phase } = useRound();
  const consent = useKept(() => research.getConsent(ref));
  const handedOver = useKept(() => research.handedOver(ref) !== null);
  if (!research.researchEnabled(round) || !consent.survey || handedOver) return null;
  if (consent.version !== research.consentVersionOf(round)) return null;
  if (moment === 'after-result' ? phase !== 'result' : phase !== 'voting' && phase !== 'counting') return null;
  const version = research.surveyVersionOf(round);
  const items = surveyItems(version, moment);
  return items.length > 0 ? { version, items } : null;
}
