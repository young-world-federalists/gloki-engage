// The places on the result page that links lead to (and RESPOND_ID, respondId.ts). Each can take the focus.

/** The heading of "What we will count". */
export const COUNT_ID = 'result-count';
/** The heading of the review day. */
export const REVIEW_ID = 'result-review';
/** "Who needs to do what", with the pledges: home's "your next update" links here. */
export const PLEDGES_ID = 'pledges';
/** One pledge's row. */
export const pledgeRowId = (pledgeId: string): string => `pledge-${pledgeId}`;
