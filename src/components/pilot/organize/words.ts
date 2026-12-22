// The names and hints of a round's settings, and what is said about a wrong field.
import type { TFunction } from '../../../i18n';
import { rules } from '../../../services/pilot';
import { errorCode, errorText } from '../shared';
import type { FormProblem, LiveMoment, NumberRule } from './settingsForm';

export function problemText(t: TFunction, problem: FormProblem | undefined): string | null {
  switch (problem) {
    case undefined: return null;
    case 'missing': return t('pilot.organize.problem.missing', 'Choose a date and a time.');
    case 'past': return t('pilot.organize.problem.past', 'This time has passed. Choose a later one.');
    case 'before-writing-ends': return t('pilot.organize.problem.beforeWritingEnds', 'This has to be after writing ends.');
    case 'after-close': return t('pilot.organize.problem.afterClose', 'This has to be before voting closes.');
    case 'before-close': return t('pilot.organize.problem.beforeClose', 'The result opens when voting closes. Choose that time or a later one.');
    case 'link': return t('pilot.organize.problem.link', 'The link has to start with https://.');
    case 'link-alone': return t('pilot.organize.problem.linkAlone', 'There is a link but no date. Choose a date, or remove the link.');
    case 'number': return t('pilot.organize.problem.number', 'Give a whole number in the range shown.');
  }
}

/** As `errorText`, for the organizer, whom nobody can tell to ask the organizer. */
export function organizerErrorText(t: TFunction, error: unknown): string {
  switch (errorCode(error) ?? 'failed') {
    case 'failed': return t('pilot.organize.error.failed', 'Something went wrong. Check your connection and try again. If it happens again, tell the people who run the app.');
    case 'no-ballot': return t('pilot.organize.error.no-ballot', 'This round has no ballot that can be read. Try again later. If it happens again, tell the people who run the app.');
    case 'bad-ballot-link': return t('pilot.organize.error.bad-ballot-link', 'This device cannot use the ballot of this round. Ask people not to vote for now, and tell the people who run the app.');
    case 'older-version': return t('pilot.organize.error.older-version', 'This community was made with an earlier version of the app and cannot take new members. Tell the people who run the app.');
    default: return errorText(t, error);
  }
}

export function methodName(t: TFunction, kind: 'approval' | 'quadratic'): string {
  return kind === 'approval' ? t('pilot.organize.method.approval', 'Approval') : t('pilot.organize.method.quadratic', 'Quadratic');
}

export function momentName(t: TFunction, key: LiveMoment): string {
  switch (key) {
    case 'kickoff': return t('pilot.organize.moment.kickoff', 'Kickoff call');
    case 'clinic': return t('pilot.organize.moment.clinic', 'Draft clinic');
    case 'voteOpens': return t('pilot.organize.moment.voteOpens', 'Voting opens');
    case 'reveal': return t('pilot.organize.moment.reveal', 'The result opens');
  }
}

export function momentHint(t: TFunction, key: LiveMoment): string {
  switch (key) {
    case 'kickoff': return t('pilot.organize.moment.kickoffHint', 'Everyone meets, joins and hears the rules.');
    case 'clinic': return t('pilot.organize.moment.clinicHint', 'People improve drafts together, before writing ends.');
    case 'voteOpens': return t('pilot.organize.moment.voteOpensHint', 'You open voting by hand on this day, on the organize page.');
    case 'reveal': return t('pilot.organize.moment.revealHint', 'You look at the result together, after voting closes.');
  }
}

export function ruleName(t: TFunction, rule: NumberRule): string {
  switch (rule) {
    case 'minCosigners': return t('pilot.organize.rule.minCosigners', 'Co-signers a draft needs');
    case 'maxDraftsPerPerson': return t('pilot.organize.rule.maxDrafts', 'Drafts each person may have');
    case 'textLimit': return t('pilot.organize.rule.textLimit', 'Longest draft, in characters');
    case 'credits': return t('pilot.organize.rule.credits', 'Credits on the quadratic ballot');
  }
}

export function ruleHint(t: TFunction, rule: NumberRule): string {
  const [least, most] = rules.SETTING_LIMITS[rule];
  switch (rule) {
    case 'minCosigners': return t('pilot.organize.rule.minCosignersHint', 'Besides its author. Every draft with this many goes on the ballot. From {least} to {most}.', { least, most });
    case 'maxDraftsPerPerson': return t('pilot.organize.rule.maxDraftsHint', 'Revising a draft does not use up another. From {least} to {most}.', { least, most });
    case 'textLimit': return t('pilot.organize.rule.textLimitHint', 'Title and text together. From {least} to {most}.', { least, most });
    case 'credits': return t('pilot.organize.rule.creditsHint', 'What each person spreads over the drafts. From {least} to {most}.', { least, most });
  }
}
