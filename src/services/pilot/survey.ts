// The pilot's survey items as content (W6; docs/PILOT.md, decision 13).
// DRAFT: the wording is not approved by the researchers. Items are swapped by
// version; a round names the version it uses (`settings.research.surveyVersion`).
// Never change a version that a round has used: add a new one, so that answers
// always belong to one wording.
//
// Each wording stands as `textKey: '…', text: '…'` on one line, which is the
// form tools/pilot-i18n-check.mjs reads. French and Swahili are in
// src/i18n/pilot/fr.reflect.ts and sw.reflect.ts.
import type { SurveyItem } from './types.ts';

/** A text with its i18n key: `t(phrase.textKey, phrase.text, phrase.vars)`. */
export interface Phrase {
  textKey: string;
  /** English wording. */
  text: string;
  vars?: Record<string, string | number>;
}

/** The version this build carries. */
export const SURVEY_VERSION = 'draft-1';

/** Whether a version's wording is still a draft (shown on the page). */
export function surveyIsDraft(version: string): boolean {
  return version.startsWith('draft');
}

/** The five answers of a `scale5` item, in order. */
export const SCALE5: (Phrase & { value: 1 | 2 | 3 | 4 | 5 })[] = [
  { value: 1, textKey: 'pilot.reflect.scale.1', text: 'Strongly disagree' },
  { value: 2, textKey: 'pilot.reflect.scale.2', text: 'Disagree' },
  { value: 3, textKey: 'pilot.reflect.scale.3', text: 'Neither agree nor disagree' },
  { value: 4, textKey: 'pilot.reflect.scale.4', text: 'Agree' },
  { value: 5, textKey: 'pilot.reflect.scale.5', text: 'Strongly agree' },
];

const OWN = 'Written for this pilot. Not a published scale.';

const DRAFT_1: SurveyItem[] = [
  // After sending: once per method. The page shows which ballot an item is about (`about`).
  { id: 'understood_approval', moment: 'after-sending', type: 'scale5', about: 'approval', source: OWN,
    textKey: 'pilot.reflect.survey.understood', text: 'I understood how to use this ballot.' },
  { id: 'express_approval', moment: 'after-sending', type: 'scale5', about: 'approval', source: OWN,
    textKey: 'pilot.reflect.survey.express', text: 'This ballot let me express what I really think.' },
  { id: 'understood_quadratic', moment: 'after-sending', type: 'scale5', about: 'quadratic', source: OWN,
    textKey: 'pilot.reflect.survey.understood', text: 'I understood how to use this ballot.' },
  { id: 'express_quadratic', moment: 'after-sending', type: 'scale5', about: 'quadratic', source: OWN,
    textKey: 'pilot.reflect.survey.express', text: 'This ballot let me express what I really think.' },
  // After sending: once.
  { id: 'prefer_method', moment: 'after-sending', type: 'choice', source: OWN,
    textKey: 'pilot.reflect.survey.prefer', text: 'Which ballot would you want for a real decision?',
    options: [
      { value: 'approval', textKey: 'pilot.reflect.survey.prefer.approval', text: 'Approval voting' },
      { value: 'quadratic', textKey: 'pilot.reflect.survey.prefer.quadratic', text: 'Quadratic voting' },
      { value: 'none', textKey: 'pilot.reflect.survey.prefer.none', text: 'No preference' },
    ] },
  { id: 'ease_overall', moment: 'after-sending', type: 'scale5',
    source: 'Adapted from the Single Ease Question (Sauro and Dumas, 2009). The original asks how difficult or easy a task was, on seven points from very difficult to very easy. Here it is a statement on the five-point agreement scale of the other items, so its values cannot be compared with published scores.',
    textKey: 'pilot.reflect.survey.ease', text: 'Overall, filling in my ballots was easy.' },
  { id: 'app_easy', moment: 'after-sending', type: 'scale5',
    source: 'The ease-of-use item of the UMUX-Lite (Lewis, Utesch and Maher, 2013), here on five points where the original uses seven. The other UMUX-Lite item is not asked, so no UMUX-Lite score can be computed.',
    textKey: 'pilot.reflect.survey.appEasy', text: 'This app is easy to use.' },
  { id: 'trust_unseen', moment: 'after-sending', type: 'scale5', source: OWN,
    textKey: 'pilot.reflect.survey.trust', text: 'I trust that nobody can see how I voted.' },
  // After the result.
  { id: 'accept_outcome', moment: 'after-result', type: 'scale5', source: OWN,
    textKey: 'pilot.reflect.survey.accept', text: 'I accept the outcome as the group’s decision.' },
  { id: 'process_fair', moment: 'after-result', type: 'scale5', source: OWN,
    textKey: 'pilot.reflect.survey.fair', text: 'The process was fair.' },
];

const ITEMS: Record<string, SurveyItem[]> = { [SURVEY_VERSION]: DRAFT_1 };

/** The items of a version for one moment, in order. An unknown version has none. */
export function surveyItems(version: string, moment: SurveyItem['moment']): SurveyItem[] {
  return (Object.hasOwn(ITEMS, version) ? ITEMS[version] : []).filter((item) => item.moment === moment);
}
