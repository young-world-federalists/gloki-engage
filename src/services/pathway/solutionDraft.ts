// A solution someone was writing and never got to post, or posted without the page
// hearing so: what of it to show once Solutions has closed, and whether it stands
// on the board already (29 Dec 2026).
//
// Pure: no network, no storage, nothing from the app's i18n (npm run test:pathway).
import { checkSources, type SourceLink } from '../../utils/sources.ts';
import { countMetrics, otherCauseId, signMetrics, OTHER_CHOICE } from './solutionFields.ts';

/** The add form's draft (`SolutionDraft`). One kept by an older build may lack any part but the text. */
export interface KeptSolution {
  causeId?: string;
  text: string;
  steps?: readonly string[];
  signs?: readonly string[];
  sources?: readonly SourceLink[];
  otherReason?: string;
  count?: string;
  now?: string;
}

const lines = (rows: readonly (string | undefined)[] | undefined): string[] =>
  (rows ?? []).map((r) => (typeof r === 'string' ? r.trim() : '')).filter(Boolean);

/** Every word the person typed, one box per line, in the form's order: to read and copy. */
export function keptWords(draft: KeptSolution): string {
  return lines([
    draft.text,
    draft.otherReason,
    ...(draft.steps ?? []),
    draft.count,
    draft.now,
    ...(draft.signs ?? []),
    ...(draft.sources ?? []).flatMap((s) => [s?.url, s?.label]),
  ]).join('\n');
}

/** A solution as the board reads it. */
export interface PostedSolution {
  text: string;
  causeId?: string;
  commitments?: readonly string[];
  metrics?: readonly string[];
  sources?: readonly SourceLink[];
}

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const links = (rows: readonly SourceLink[] | undefined): string[] => (rows ?? []).map((s) => `${s.url} ${s.label ?? ''}`);

/**
 * Whether `posted` holds everything in the draft, so that forgetting the draft
 * loses no word. One box that differs, and it does not.
 */
export function isPosted(draft: KeptSolution, posted: PostedSolution): boolean {
  const text = draft.text.trim();
  if (!text || text !== posted.text.trim()) return false;
  const reason = (draft.otherReason ?? '').trim();
  const chosen = draft.causeId ?? '';
  const cause = chosen && chosen !== OTHER_CHOICE ? chosen : reason ? otherCauseId(reason) : '';
  if (cause !== (posted.causeId ?? '')) return false;
  if (!sameList(lines(draft.steps), posted.commitments ?? [])) return false;
  const [count = ''] = signMetrics([draft.count ?? '']);
  if (!sameList([...signMetrics(draft.signs ?? []), ...countMetrics(count, draft.now ?? '')], posted.metrics ?? [])) return false;
  const typed = checkSources(draft.sources ?? []);
  return typed.bad.length === 0 && sameList(links(typed.sources), links(posted.sources));
}
