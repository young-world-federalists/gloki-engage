// Whether a cause or a reply someone was writing stands in the list already: it was sent, and the
// page closed or the answer was lost before the form could forget it (29 Dec 2026).
//
// Pure: no network, no storage, nothing from the app's i18n (npm run test:pathway).
import { checkSources, type SourceLink } from '../../utils/sources.ts';

const links = (rows: readonly SourceLink[] | undefined): string => JSON.stringify((rows ?? []).map((s) => [s.url, s.label ?? '']));

/** Whether `posted` answers the same (`parentId`: null for a cause) and holds every word and link of the draft. */
export function isPostedCause(
  draft: { text: string; sources?: readonly SourceLink[] },
  parentId: string | null,
  posted: { text: string; parentId?: string | null; sources?: readonly SourceLink[] },
): boolean {
  const text = draft.text.trim();
  if (!text || text !== posted.text.trim() || (posted.parentId ?? null) !== parentId) return false;
  const typed = checkSources(draft.sources ?? []);
  return typed.bad.length === 0 && links(typed.sources) === links(posted.sources);
}
