// What a solution of a short-pathway issue says besides its text, carried in the
// fields the contract already has (`add_proposal`: metrics, cause_id), so no
// contract change and older apps still read it (docs/SHORT_PATHWAY.md):
//
// - the cause it answers: `cause_id` is the cause's comment id, as before; or
//   `other:<reason>` when its writer chose "Something else";
// - what we will count: `metrics[0]`, as before (the first "sign");
// - where it is now: a metrics entry that starts with `now: `.
//
// A solution from before has a plain cause id or none, and signs without a
// `now: ` entry: `solutionAnswer` and `solutionCount` say what is there and
// never invent the rest.
//
// Pure: no network, no storage, nothing from the app's i18n (npm run test:pathway).

const OTHER = 'other:';
const NOW = 'now: ';
/** The longest reason for "Something else", in characters. */
export const OTHER_REASON_MAX = 140;

export type SolutionAnswer =
  | { kind: 'cause'; causeId: string }
  | { kind: 'other'; reason: string }
  | { kind: 'none' };

/** What the solution answers, from its `causeId`. */
export function solutionAnswer(causeId: string | null | undefined): SolutionAnswer {
  const id = (causeId ?? '').trim();
  if (!id) return { kind: 'none' };
  if (id.startsWith(OTHER)) {
    const reason = id.slice(OTHER.length).trim().slice(0, OTHER_REASON_MAX);
    return reason ? { kind: 'other', reason } : { kind: 'none' };
  }
  return { kind: 'cause', causeId: id };
}

/** The `cause_id` to store for "Something else". */
export function otherCauseId(reason: string): string {
  return `${OTHER}${reason.trim().slice(0, OTHER_REASON_MAX)}`;
}

export interface SolutionCount {
  /** What we will count to know it worked; '' when the solution names none. */
  count: string;
  /** Where it was when the solution was written; '' when not said. */
  now: string;
  /** Any further signs its writer listed (older solutions). */
  more: string[];
}

/** What the solution counts, from its `metrics`. */
export function solutionCount(metrics: readonly string[] | null | undefined): SolutionCount {
  const all = (metrics ?? []).map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean);
  const nowEntry = all.find((m) => m.startsWith(NOW));
  const signs = all.filter((m) => !m.startsWith(NOW));
  return { count: signs[0] ?? '', now: nowEntry ? nowEntry.slice(NOW.length).trim() : '', more: signs.slice(1) };
}

/** The `metrics` to store for a count and its starting figure. */
export function countMetrics(count: string, now: string): string[] {
  const c = count.trim();
  const n = now.trim();
  return [...(c ? [c] : []), ...(n ? [`${NOW}${n}`] : [])];
}

/** The signs to show as a plain list (older screens): everything but the `now: ` entry. */
export function plainSigns(metrics: readonly string[] | null | undefined): string[] {
  const c = solutionCount(metrics);
  return [...(c.count ? [c.count] : []), ...c.more];
}
