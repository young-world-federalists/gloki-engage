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

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/**
 * The record a `/result/...` route names; null when a part is missing. Reads
 * the three named parts, or everything after `/result/` as a splat (`*`): a
 * mail tool that decodes the address (`/result/https://node/…`), or encodes it
 * once more, still leads to the result.
 */
export function recordRefFromParams(params: { host?: string; agent?: string; recordId?: string; '*'?: string }): RecordRef | null {
  const whole = params['*'] ?? [params.host, params.agent, params.recordId].map((part) => part ?? '').join('/');
  let path = whole;
  for (let i = 0; i < 2 && /%[0-9a-f]{2}/i.test(path); i++) path = decoded(path);
  // Some tools and servers also fold the two slashes after the scheme into one.
  const found = /^(https?):\/+([^/]+(?:\/[^/]+)*?)\/+([^/]+)\/([^/]+)\/*$/i.exec(path);
  if (!found) return null;
  const [, scheme, host, agent, record] = found;
  return { server: `${scheme.toLowerCase()}://${host}`, agent, record };
}

/**
 * Whether the publisher a record's address names is on a site's list
 * (`<server origin>|<agent id>` pairs, comma separated). `unknown` when the
 * list is empty: then nothing can be said about any publisher.
 */
export function publisherStanding(list: string | undefined, ref: RecordRef): 'listed' | 'other' | 'unknown' {
  const pairs = (list ?? '').split(',').map((pair) => pair.trim()).filter(Boolean);
  if (pairs.length === 0) return 'unknown';
  const server = originOf(ref.server);
  const listed = server !== null && pairs.some((pair) => {
    const [at, agent] = pair.split('|').map((part) => part.trim());
    return !!agent && originOf(at) === server && agent.toLowerCase() === ref.agent.toLowerCase();
  });
  return listed ? 'listed' : 'other';
}

/** A server's origin; null for anything that is more than one (a path or a name could lead elsewhere). */
function originOf(server: string): string | null {
  try {
    const url = new URL(server);
    return url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

/** `/create-round/<community>`: the organizer's form. */
export const createRoundPath = (community: string): string => `/create-round/${community}`;

/** An in-app path as a full link to share, honouring the site's base path. */
export function absoluteLink(path: string, origin: string, basePath = '/'): string {
  return `${origin}${basePath.replace(/\/$/, '')}${path}`;
}
