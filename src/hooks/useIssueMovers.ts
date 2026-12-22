// Who can move an issue to its next step (its author and co-authors), as words
// for a sentence such as "Only {mover} can …".
//
// The issue's roles are read once and shared. A card asks for them in its move
// bar, in the Problem step's next line and in the ballot's foot; a stage feed
// shows twenty cards; and each read is two calls against the node's read limit.
import { useEffect, useState, useSyncExternalStore } from 'react';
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
  at: number;
  pending?: Promise<InitiativeRoles>;
}

// One entry per data layer, reader and issue, for the page's life.
const rolesRead = new Map<string, RolesRead>();

const rolesKey = (serverUrl: string, publicKey: string, issueId: string): string =>
  [isDemoDataMode() ? 'demo' : 'real', serverUrl, publicKey, issueId].join(' ');

// Bumped when the roles of an issue were read again on purpose
// (refreshIssueRoles): every screen showing them takes the new answer.
let rolesVersion = 0;
const rolesListeners = new Set<() => void>();

function subscribeRoles(listener: () => void): () => void {
  rolesListeners.add(listener);
  return () => {
    rolesListeners.delete(listener);
  };
}

const rolesVersionNow = (): number => rolesVersion;

/** Every screen that asks while a read is on its way gets that read's answer. */
function readRoles(key: string, serverUrl: string, publicKey: string, issueId: string): Promise<InitiativeRoles> {
  const entry = rolesRead.get(key) ?? { at: 0 };
  rolesRead.set(key, entry);
  if (entry.pending) return entry.pending;
  if (entry.roles && Date.now() - entry.at < FRESH_MS) return Promise.resolve(entry.roles);
  const pending = getInitiativeRoles(serverUrl, publicKey, issueId).then((roles) => {
    entry.pending = undefined;
    // A failed read answers empty roles. Keep an earlier answer, and let the
    // next screen ask again (`at` is not renewed).
    if (roles.author) {
      entry.roles = roles;
      entry.at = Date.now();
    } else if (!entry.roles) {
      entry.roles = roles;
    }
    return entry.roles;
  });
  entry.pending = pending;
  return pending;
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
  rolesVersion++;
  for (const listener of [...rolesListeners]) listener();
}

/** The issue's roles, shared with every other screen that asks. Null until read. */
function useIssueRoles(issueId: string): InitiativeRoles | null {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const key = serverUrl && publicKey && issueId ? rolesKey(serverUrl, publicKey, issueId) : '';
  const [read, setRead] = useState<{ key: string; roles: InitiativeRoles } | null>(null);
  // A new answer read on purpose (refreshIssueRoles) is taken from the shared entry.
  const version = useSyncExternalStore(subscribeRoles, rolesVersionNow);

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
