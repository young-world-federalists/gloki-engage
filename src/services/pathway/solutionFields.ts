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

/** A count or sign typed as "now: …" would be read back as the starting figure; the capital keeps it what it is. */
const asSign = (typed: string): string => (typed.startsWith(NOW) ? `N${typed.slice(1)}` : typed);

/** The `metrics` to store for the signs of a five-step issue's form, which asks for no starting figure. */
export function signMetrics(signs: readonly string[]): string[] {
  return signs.map((s) => asSign(s.trim())).filter(Boolean);
}

/** The signs to show as a plain list (older screens): everything but the `now: ` entry. */
export function plainSigns(metrics: readonly string[] | null | undefined): string[] {
  const c = solutionCount(metrics);
  return [...(c.count ? [c.count] : []), ...c.more];
}

// What the short form asks, and what it stores (components/initiative/AddSolutionForm.tsx).

/** The form's value for the choice "Something else", before its reason is added. */
export const OTHER_CHOICE = OTHER;
/** The longest count, in characters. */
export const COUNT_MAX = 280;
/** The longest starting figure: with `now: ` in front it must stay under the 280 a stored sign may have. */
export const NOW_MAX = 140;

/**
 * Whether two solutions answer the same cause. Two that both answer "something
 * else" do not, even with the same words: nobody checked that they mean the same.
 */
export function sameCause(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = solutionAnswer(a);
  const y = solutionAnswer(b);
  return x.kind === 'cause' && y.kind === 'cause' && x.causeId === y.causeId;
}

/** Something the short form still needs. */
export type ShortGap = 'text' | 'cause' | 'reason' | 'steps' | 'count' | 'now';

export interface ShortSolutionInput {
  text: string;
  /** Whether the issue has causes to choose from; without them the form asks for a reason alone. */
  hasCauses: boolean;
  /** The chosen cause's id, `OTHER_CHOICE` for "Something else", '' for no choice yet. */
  causeId: string;
  otherReason: string;
  steps: readonly string[];
  count: string;
  now: string;
}

const blank = (s: string): boolean => !s.trim();

/** What is still missing, in the order the form asks for it. */
export function shortSolutionGaps(input: ShortSolutionInput): ShortGap[] {
  const gaps: ShortGap[] = [];
  if (blank(input.text)) gaps.push('text');
  if (input.hasCauses && blank(input.causeId)) gaps.push('cause');
  if ((!input.hasCauses || input.causeId === OTHER_CHOICE) && blank(input.otherReason)) gaps.push('reason');
  if (input.steps.every(blank)) gaps.push('steps');
  if (blank(input.count)) gaps.push('count');
  if (blank(input.now)) gaps.push('now');
  return gaps;
}

/** The fields to store for a filled-in short form (one with no gaps). */
export function shortSolutionFields(input: ShortSolutionInput): { text: string; commitments: string[]; metrics: string[]; causeId: string } {
  return {
    text: input.text.trim(),
    commitments: input.steps.map((s) => s.trim()).filter(Boolean),
    metrics: countMetrics(asSign(input.count.trim()), input.now),
    causeId: !input.hasCauses || input.causeId === OTHER_CHOICE ? otherCauseId(input.otherReason) : input.causeId.trim(),
  };
}
