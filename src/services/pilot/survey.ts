// The pilot's survey items as content (W6; docs/PILOT.md, decision 13).
// DRAFT: the wording is not approved by the researchers. Items are swapped by
// version; a round names the version it uses (`settings.research.surveyVersion`).
import type { SurveyItem } from './types.ts';

/** The version this build carries. */
export const SURVEY_VERSION = 'draft-1';

/** Whether a version's wording is still a draft (shown on the page). */
export function surveyIsDraft(version: string): boolean {
  return version.startsWith('draft');
}

const ITEMS: Record<string, SurveyItem[]> = {
  // W6 fills this: eight items after sending, two after the result.
  [SURVEY_VERSION]: [],
};

/** The items of a version for one moment, in order. An unknown version has none. */
export function surveyItems(version: string, moment: SurveyItem['moment']): SurveyItem[] {
  return (ITEMS[version] ?? []).filter((item) => item.moment === moment);
}
