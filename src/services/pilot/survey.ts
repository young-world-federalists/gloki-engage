// The pilot's survey items as content (W6; docs/PILOT.md, decision 13).
// DRAFT: the wording is not approved by the researchers. Items are swapped by
// version; the consent text names the version it goes with (consentText.ts).
// Never change a version that a round has used: add a new one, so that answers
// always belong to one wording. (`draft-1` was never used outside the sample
// and is gone.)
//
// Each wording stands as `textKey: '…', text: '…'` on one line, which is the
// form tools/pilot-i18n-check.mjs reads. French and Swahili are in
// src/i18n/pilot/fr.reflect.ts and sw.reflect.ts.
import type { ScaleId, SurveyItem } from './types.ts';

/** A text with its i18n key: `t(phrase.textKey, phrase.text, phrase.vars)`. */
export interface Phrase {
  textKey: string;
  /** English wording. */
  text: string;
  vars?: Record<string, string | number>;
}

/** The version this build carries. */
export const SURVEY_VERSION = 'draft-2';

/** Whether a version's wording is still a draft (shown on the page). */
export function surveyIsDraft(version: string): boolean {
  return version.startsWith('draft');
}

const DISAGREE_STRONGLY: Phrase = { textKey: 'pilot.reflect.scale.1', text: 'Strongly disagree' };
const DISAGREE: Phrase = { textKey: 'pilot.reflect.scale.2', text: 'Disagree' };
const NEITHER: Phrase = { textKey: 'pilot.reflect.scale.3', text: 'Neither agree nor disagree' };
const AGREE: Phrase = { textKey: 'pilot.reflect.scale.4', text: 'Agree' };
const AGREE_STRONGLY: Phrase = { textKey: 'pilot.reflect.scale.5', text: 'Strongly agree' };

/** The words of every scale's points, in order: the answer 1 is the entry at 0. The ends of both agreement scales are the same words. */
export const SCALES: Record<ScaleId, Phrase[]> = {
  agree5: [DISAGREE_STRONGLY, DISAGREE, NEITHER, AGREE, AGREE_STRONGLY],
  agree7: [
    DISAGREE_STRONGLY, DISAGREE,
    { textKey: 'pilot.reflect.scale.somewhatDisagree', text: 'Somewhat disagree' },
    NEITHER,
    { textKey: 'pilot.reflect.scale.somewhatAgree', text: 'Somewhat agree' },
    AGREE, AGREE_STRONGLY,
  ],
  effort9: [
    { textKey: 'pilot.reflect.effort.1', text: 'Very, very low effort' },
    { textKey: 'pilot.reflect.effort.2', text: 'Very low effort' },
    { textKey: 'pilot.reflect.effort.3', text: 'Low effort' },
    { textKey: 'pilot.reflect.effort.4', text: 'Rather low effort' },
    { textKey: 'pilot.reflect.effort.5', text: 'Neither low nor high effort' },
    { textKey: 'pilot.reflect.effort.6', text: 'Rather high effort' },
    { textKey: 'pilot.reflect.effort.7', text: 'High effort' },
    { textKey: 'pilot.reflect.effort.8', text: 'Very high effort' },
    { textKey: 'pilot.reflect.effort.9', text: 'Very, very high effort' },
  ],
};

const OWN = 'Own item, untested.';
const PAAS = 'Adapted from the nine-point mental effort rating of Paas (1992, Journal of Educational Psychology). The question names the ballot in place of the original’s learning task. The French and Swahili are own translations, untested.';
const UMUX = 'The UMUX-Lite (Lewis, Utesch and Maher, 2013), both items on the original seven points, with “this app” for “this system”. Its score is (needs + ease − 2) × 100 / 12 with app_needs and app_easy. The middle points’ words are ours; the original names only the ends. The French and Swahili are own translations, untested.';
const COLQUITT = 'Adapted from the procedural justice items of Colquitt (2001, Journal of Applied Psychology), here a statement on five points of agreement where the original asks a question about extent, so values cannot be compared with published ones. The French and Swahili are own translations, untested.';

const METHODS = [
  { value: 'approval', textKey: 'pilot.reflect.survey.prefer.approval', text: 'Approval voting' },
  { value: 'quadratic', textKey: 'pilot.reflect.survey.prefer.quadratic', text: 'Quadratic voting' },
  { value: 'none', textKey: 'pilot.reflect.survey.prefer.none', text: 'No preference' },
];
const NOT_SURE = { value: 'not_sure', textKey: 'pilot.reflect.survey.notSure', text: 'I am not sure' };

const DRAFT_2: SurveyItem[] = [
  // After sending: once per method. The page shows which ballot an item is about (`about`).
  { id: 'knows_approval', moment: 'after-sending', type: 'choice', about: 'approval', source: OWN, correct: 'one',
    textKey: 'pilot.reflect.survey.knowsApproval', text: 'You approve three drafts. What does each of them get from you?',
    options: [
      { value: 'third', textKey: 'pilot.reflect.survey.knowsApproval.third', text: 'A third of an approval' },
      { value: 'one', textKey: 'pilot.reflect.survey.knowsApproval.one', text: 'One full approval' },
      { value: 'three', textKey: 'pilot.reflect.survey.knowsApproval.three', text: 'Three approvals' },
      NOT_SURE,
    ] },
  { id: 'express_approval', moment: 'after-sending', type: 'scale', scale: 'agree5', about: 'approval', source: OWN,
    textKey: 'pilot.reflect.survey.express', text: 'This ballot let me express what I really think.' },
  { id: 'effort_approval', moment: 'after-sending', type: 'scale', scale: 'effort9', about: 'approval', source: PAAS,
    textKey: 'pilot.reflect.survey.effort', text: 'How much mental effort did it take you to fill in this ballot?' },
  { id: 'knows_quadratic', moment: 'after-sending', type: 'choice', about: 'quadratic', source: `${OWN} The ballot’s own page states the answer.`, correct: 'nine',
    textKey: 'pilot.reflect.survey.knowsQuadratic', text: 'What do 3 votes for one draft cost?',
    options: [
      { value: 'three', textKey: 'pilot.reflect.survey.knowsQuadratic.three', text: '3 credits' },
      { value: 'six', textKey: 'pilot.reflect.survey.knowsQuadratic.six', text: '6 credits' },
      { value: 'nine', textKey: 'pilot.reflect.survey.knowsQuadratic.nine', text: '9 credits' },
      NOT_SURE,
    ] },
  { id: 'express_quadratic', moment: 'after-sending', type: 'scale', scale: 'agree5', about: 'quadratic', source: OWN,
    textKey: 'pilot.reflect.survey.express', text: 'This ballot let me express what I really think.' },
  { id: 'effort_quadratic', moment: 'after-sending', type: 'scale', scale: 'effort9', about: 'quadratic', source: PAAS,
    textKey: 'pilot.reflect.survey.effort', text: 'How much mental effort did it take you to fill in this ballot?' },
  // After sending: once.
  { id: 'prefer_method', moment: 'after-sending', type: 'choice', source: OWN, options: METHODS,
    textKey: 'pilot.reflect.survey.prefer', text: 'For the next decision like this, which way of voting would you want?' },
  { id: 'most_wanted', moment: 'after-sending', type: 'draft', source: `${OWN} Asked before the result is known, as a benchmark for both rankings.`,
    textKey: 'pilot.reflect.survey.mostWanted', text: 'Which draft did you most want to win?',
    options: [{ value: 'none', textKey: 'pilot.reflect.survey.mostWanted.none', text: 'No one draft more than the others' }] },
  { id: 'app_needs', moment: 'after-sending', type: 'scale', scale: 'agree7', source: UMUX,
    textKey: 'pilot.reflect.survey.appNeeds', text: 'This app’s capabilities meet my requirements.' },
  { id: 'app_easy', moment: 'after-sending', type: 'scale', scale: 'agree7', source: UMUX,
    textKey: 'pilot.reflect.survey.appEasy', text: 'This app is easy to use.' },
  { id: 'trust_unseen', moment: 'after-sending', type: 'scale', scale: 'agree5', source: OWN,
    textKey: 'pilot.reflect.survey.trust', text: 'Nobody else can find out how I voted.' },
  { id: 'trust_count', moment: 'after-sending', type: 'scale', scale: 'agree5', source: OWN,
    textKey: 'pilot.reflect.survey.trustCount', text: 'The ballots will be counted correctly.' },
  // After the result.
  { id: 'accept_outcome', moment: 'after-result', type: 'scale', scale: 'agree5', source: OWN,
    textKey: 'pilot.reflect.survey.accept', text: 'I accept the outcome as the group’s decision.' },
  { id: 'support_outcome', moment: 'after-result', type: 'scale', scale: 'agree5', source: `${OWN} Read it together with most_wanted.`,
    textKey: 'pilot.reflect.survey.support', text: 'I am willing to support the chosen text, even if my own preferred draft lost.' },
  { id: 'fair_voice', moment: 'after-result', type: 'scale', scale: 'agree5', source: COLQUITT,
    textKey: 'pilot.reflect.survey.fairVoice', text: 'I was able to express my views during this round.' },
  { id: 'fair_equal', moment: 'after-result', type: 'scale', scale: 'agree5', source: COLQUITT,
    textKey: 'pilot.reflect.survey.fairEqual', text: 'The rules of this round were applied to everyone in the same way.' },
  { id: 'prefer_method_after', moment: 'after-result', type: 'choice', source: `${OWN} The question of prefer_method, asked again.`, options: METHODS,
    textKey: 'pilot.reflect.survey.prefer', text: 'For the next decision like this, which way of voting would you want?' },
];

const ITEMS: Record<string, SurveyItem[]> = { [SURVEY_VERSION]: DRAFT_2 };

/** The items of a version for one moment, in order. An unknown version has none. */
export function surveyItems(version: string, moment: SurveyItem['moment']): SurveyItem[] {
  return (Object.hasOwn(ITEMS, version) ? ITEMS[version] : []).filter((item) => item.moment === moment);
}
