// The pilot's in-app paths, in one place, so no screen builds one by hand.
// Pure. The node address is one path segment, encoded.
import type { RecordRef, RoundRef } from './types.ts';

/** A round's sub-pages (src/pages/pilot/RoundPage.tsx). */
export type RoundSection = '' | 'write' | 'draft/new' | `draft/${number}` | 'talk' | 'vote' | 'result' | 'thanks' | 'organize';

/** `/round/<node>/<organizer>/<community>/<round>[/<section>]`. */
export function roundPath(ref: RoundRef, section: RoundSection = ''): string {
  const base = `/round/${encodeURIComponent(ref.server)}/${ref.agent}/${ref.community}/${ref.round}`;
  return section ? `${base}/${section}` : base;
}

/** The round a `/round/...` route names; null when a part is missing. React Router has already decoded the parts. */
export function roundRefFromParams(params: { host?: string; agent?: string; communityId?: string; roundId?: string }): RoundRef | null {
  const { host, agent, communityId, roundId } = params;
  if (!host || !agent || !communityId || !roundId) return null;
  return { server: host, agent, community: communityId, round: roundId };
}

/** `/result/<node>/<publisher>/<record>`: the public result page, no sign-in. */
export function publicResultPath(ref: RecordRef): string {
  return `/result/${encodeURIComponent(ref.server)}/${ref.agent}/${ref.record}`;
}

/** The record a `/result/...` route names; null when a part is missing. */
export function recordRefFromParams(params: { host?: string; agent?: string; recordId?: string }): RecordRef | null {
  const { host, agent, recordId } = params;
  if (!host || !agent || !recordId) return null;
  return { server: host, agent, record: recordId };
}

/** `/create-round/<community>`: the organizer's form. */
export const createRoundPath = (community: string): string => `/create-round/${community}`;

/** An in-app path as a full link to share, honouring the site's base path. */
export function absoluteLink(path: string, origin: string, basePath = '/'): string {
  return `${origin}${basePath.replace(/\/$/, '')}${path}`;
}
