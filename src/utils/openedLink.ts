// What a signed-out person's address points at, for one line on the sign-in
// page ("You opened a link to an issue"). Only the kind is read from the
// address: never a title, and nothing is asked of any node. Pure.

export type OpenedLinkKind = 'issue' | 'community' | 'result';

const KINDS: Record<string, OpenedLinkKind> = { initiative: 'issue', community: 'community', mandate: 'result' };

/** The kind of thing `pathname` opens inside the app, or null. `base`: the app's base path (`import.meta.env.BASE_URL`). */
export function openedLinkKind(pathname: string, base: string): OpenedLinkKind | null {
  const root = base.replace(/\/$/, '');
  if (!pathname.startsWith(`${root}/`)) return null;
  const part = /^\/(community|initiative|mandate)\/[^/]/.exec(pathname.slice(root.length))?.[1];
  return part ? KINDS[part] : null;
}
