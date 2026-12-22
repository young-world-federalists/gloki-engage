// Who can move an issue to its next step (its author and co-authors), as words
// for a sentence such as "Only {mover} can …".
//
// The issue's roles are read once and shared. A card asks for them in its move
// bar, in the Problem step's next line and in the ballot's foot; a stage feed
// shows twenty cards; and each read is two calls against the node's read limit.
//
// They stay fresh without a read of their own: the issue's snapshot
// (useIssueSnapshot.ts) reads them with each of its reads, on the issue's
// events and catch-ups (on a real issue the same `get_overview` call), and
// hands the answer here (`takeIssueRoles`). A co-author added by someone else
// then shows on every page left open.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useI18n, type TnFunction } from '../i18n';
import { getInitiativeRoles, isAuthorOrCoAuthor, type InitiativeRoles } from '../services/initiativeRoles';
import { isDemoDataMode } from '../services/dataMode';
import { useAppSelector } from '../store/hooks';
import { publicNameFor } from '../utils/displayName';

const NAMED = 2;
// How long one answer serves the screens that open after it. Roles change
// rarely (a co-author added); a screen opened later than this reads again.
const FRESH_MS = 60_000;

export interface IssueMovers {
  /** Ready to put in a sentence, in the reader's language. Never an id. */
  names: string;
  /** The reader is the author or a co-author. False until `loaded`. */
  isMover: boolean;
  /** The issue's roles have been read. */
  loaded: boolean;
}

interface RolesRead {
  roles?: InitiativeRoles;
  /** When `roles` was read (its answer arrived); 0: read again when asked. */
  at: number;
  /** When the read that gave `roles` started: an answer from a read that started earlier is older. */
  from: number;
  pending?: Promise<InitiativeRoles>;
}

// One entry per data layer, reader and issue, for the page's life.
const rolesRead = new Map<string, RolesRead>();

const keyOf = (demo: boolean, serverUrl: string, publicKey: string, issueId: string): string =>
  [demo ? 'demo' : 'real', serverUrl, publicKey, issueId].join(' ');
const rolesKey = (serverUrl: string, publicKey: string, issueId: string): string =>
  keyOf(isDemoDataMode(), serverUrl, publicKey, issueId);

// Bumped per issue when its roles changed (a newer answer taken, or read again on
// purpose): the screens showing that issue take the new answer, no other screen.
const rolesVersions = new Map<string, number>();
const rolesListeners = new Set<() => void>();

function subscribeRoles(listener: () => void): () => void {
  rolesListeners.add(listener);
  return () => {
    rolesListeners.delete(listener);
  };
}

function bumpRoles(issueId: string): void {
  rolesVersions.set(issueId, (rolesVersions.get(issueId) ?? 0) + 1);
  for (const listener of [...rolesListeners]) listener();
}

const sameRoles = (a: InitiativeRoles | undefined, b: InitiativeRoles): boolean =>
  !!a && JSON.stringify(a) === JSON.stringify(b);

/**
 * Keeps an answer read at `startedAt`. A failed read answers empty roles: an
 * earlier answer is kept, and the next screen asks again (`at` is not renewed).
 * True when the shown roles changed.
 */
function keep(entry: RolesRead, roles: InitiativeRoles, startedAt: number): boolean {
  if (!roles.author) {
    if (entry.roles) return false;
    entry.roles = roles;
    return true;
  }
  if (entry.roles?.author && startedAt < entry.from) return false;
  const changed = !sameRoles(entry.roles, roles);
  // The same answer keeps its object, so nothing re-renders for it.
  if (changed) entry.roles = roles;
  entry.at = Date.now();
  entry.from = startedAt;
  return changed;
}

/** Every screen that asks while a read is on its way gets that read's answer. */
function readRoles(key: string, serverUrl: string, publicKey: string, issueId: string): Promise<InitiativeRoles> {
  const entry = rolesRead.get(key) ?? { at: 0, from: 0 };
  rolesRead.set(key, entry);
  if (entry.pending) return entry.pending;
  if (entry.roles && Date.now() - entry.at < FRESH_MS) return Promise.resolve(entry.roles);
  const startedAt = Date.now();
  const pending = getInitiativeRoles(serverUrl, publicKey, issueId).then((roles) => {
    entry.pending = undefined;
    keep(entry, roles, startedAt);
    return entry.roles ?? roles;
  });
  entry.pending = pending;
  return pending;
}

/**
 * The issue's roles as the snapshot just read them (with its own read, on the
 * issue's events and catch-ups): every screen showing them takes the answer if
 * it is newer and differs. `startedAt` is when that read started.
 */
export function takeIssueRoles(
  where: { demo: boolean; serverUrl: string; publicKey: string; issueId: string },
  roles: InitiativeRoles,
  startedAt: number,
): void {
  const key = keyOf(where.demo, where.serverUrl, where.publicKey, where.issueId);
  const entry = rolesRead.get(key) ?? { at: 0, from: 0 };
  rolesRead.set(key, entry);
  if (keep(entry, roles, startedAt)) bumpRoles(where.issueId);
}

/**
 * Reads an issue's roles again now, for every screen that shows them (a
 * co-author was just added, so their name shows at once). Resolves once the
 * screens have the new answer. A read already on its way is let finish
 * first: it may have left before the change.
 */
export async function refreshIssueRoles(issueId: string): Promise<void> {
  const reads: Promise<unknown>[] = [];
  for (const [key, entry] of rolesRead) {
    if (!key.endsWith(` ${issueId}`)) continue;
    // The key is "layer serverUrl publicKey issueId"; none of the parts holds a space.
    const [, serverUrl, publicKey] = key.split(' ');
    reads.push(
      Promise.resolve(entry.pending)
        .catch(() => undefined)
        .then(() => {
          entry.at = 0;
          return readRoles(key, serverUrl, publicKey, issueId);
        }),
    );
  }
  await Promise.all(reads);
  bumpRoles(issueId);
}

/** The issue's roles, shared with every other screen that asks. Null until read. */
function useIssueRoles(issueId: string): InitiativeRoles | null {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const key = serverUrl && publicKey && issueId ? rolesKey(serverUrl, publicKey, issueId) : '';
  const [read, setRead] = useState<{ key: string; roles: InitiativeRoles } | null>(null);
  // A newer answer (the snapshot's, or one read on purpose) is taken from the shared entry.
  const versionNow = useCallback(() => rolesVersions.get(issueId) ?? 0, [issueId]);
  const version = useSyncExternalStore(subscribeRoles, versionNow);

  useEffect(() => {
    if (!key || !serverUrl || !publicKey) return;
    let cancelled = false;
    void readRoles(key, serverUrl, publicKey, issueId).then((roles) => {
      if (!cancelled) setRead((was) => (was?.key === key && was.roles === roles ? was : { key, roles }));
    });
    return () => { cancelled = true; };
  }, [key, serverUrl, publicKey, issueId, version]);

  // Roles read for another issue are not this one's. An answer an earlier
  // screen already has shows at once, so the line does not arrive late.
  if (read?.key === key) return read.roles;
  return (key && rolesRead.get(key)?.roles) || null;
}

/** "A, B and 1 other", in the reader's language. */
function listPeople(people: string[], locale: string, tn: TnFunction): string {
  const others = people.length - NAMED;
  if (others > 0) {
    return tn(
      'pathway.shared.andOthers',
      others,
      { one: '{names} and 1 other', other: '{names} and {n} others' },
      { names: people.slice(0, NAMED).join(', ') },
    );
  }
  // Very old Android WebViews (Chrome before 72) have no Intl.ListFormat.
  return typeof Intl.ListFormat === 'function'
    ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(people)
    : people.join(', ');
}

/**
 * {@link useIssueMovers}, plus what a mover's own sentences need: the roles
 * themselves (merged-into status), and `others`, the names of the movers other
 * than the reader ("Only you and {others} can …"), '' when the reader moves it
 * alone or is not a mover.
 */
export function useIssueMoverDetail(issueId: string): IssueMovers & { roles: InitiativeRoles | null; others: string } {
  const { locale, t, tn } = useI18n();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const roles = useIssueRoles(issueId);

  const author = roles?.author ?? '';
  const coAuthors = [...new Set(roles?.coAuthors ?? [])].filter((id) => id !== author);
  // Never an id. A mover with no public name is called by their part in the
  // issue, which says more than "a member"; the reader is "you".
  const nameOf = (id: string) =>
    publicNameFor(profiles[id])
    || (id === publicKey
      ? t('pathway.shared.youInline', 'you')
      : id === author
        ? t('pathway.shared.starterFallback', "the issue's author")
        : t('pathway.shared.coAuthorFallback', 'a co-author'));
  const names = listPeople([author, ...coAuthors].map(nameOf), locale, tn);
  const isMover = roles ? isAuthorOrCoAuthor(roles, publicKey) : false;
  const otherIds = isMover ? [author, ...coAuthors].filter((id) => !!id && id !== publicKey) : [];
  const others = otherIds.length > 0 ? listPeople(otherIds.map(nameOf), locale, tn) : '';

  return { roles, names, isMover, loaded: roles !== null, others };
}

export function useIssueMovers(issueId: string): IssueMovers {
  const { names, isMover, loaded } = useIssueMoverDetail(issueId);
  return { names, isMover, loaded };
}
