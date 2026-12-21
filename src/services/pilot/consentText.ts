// The pilot's research consent text as content (W6; docs/PILOT.md, decisions
// 11 and 12). DRAFT: the researchers' data policy and ethics text do not exist
// yet. A version whose name starts with `draft` is shown marked as a draft and
// is never enough to switch research on in the real layer.
export interface ConsentSection {
  /** Stable id. */
  id: string;
  /** i18n key (`pilot.reflect.…`). */
  textKey: string;
  /** English wording. */
  text: string;
}

export interface ConsentText {
  version: string;
  /** Not approved by the researchers' ethics commission. */
  draft: boolean;
  /** What is asked and what happens to it, in order. */
  sections: ConsentSection[];
  /** Who is responsible for the data, how long it is kept, whom to write to. Empty in a draft. */
  controller: string;
  contact: string;
  retention: string;
  /** Until when a person can withdraw their record by its code. ISO or empty. */
  withdrawBy: string;
}

/** The version this build shows when a round names none (the demo, and a draft preview). */
export const DRAFT_CONSENT_VERSION = 'draft-1';

/** The consent text of a version. An unknown version answers the draft. */
export function consentText(version: string): ConsentText {
  // W6 fills the sections.
  return {
    version: version || DRAFT_CONSENT_VERSION,
    draft: !version || version.startsWith('draft'),
    sections: [],
    controller: '',
    contact: '',
    retention: '',
    withdrawBy: '',
  };
}
