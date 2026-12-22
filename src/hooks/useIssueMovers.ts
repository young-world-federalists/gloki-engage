// Who can move an issue to its next step (its author and co-authors), as words
// for a sentence such as "Only {mover} can …".
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { getInitiativeRoles, isAuthorOrCoAuthor, type InitiativeRoles } from '../services/initiativeRoles';
import { useAppSelector } from '../store/hooks';
import { displayNameFor } from '../utils/displayName';

const NAMED = 2;

export interface IssueMovers {
  /** Ready to put in a sentence, in the reader's language. Never an id. */
  names: string;
  /** The reader is the author or a co-author. False until `loaded`. */
  isMover: boolean;
  /** The issue's roles have been read. */
  loaded: boolean;
}

export function useIssueMovers(issueId: string): IssueMovers {
  const { locale, t, tn } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const [read, setRead] = useState<{ issueId: string; roles: InitiativeRoles } | null>(null);

  useEffect(() => {
    if (!serverUrl || !publicKey || !issueId) return;
    let cancelled = false;
    getInitiativeRoles(serverUrl, publicKey, issueId).then((roles) => {
      if (!cancelled) setRead({ issueId, roles });
    });
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, issueId]);

  // Roles read for another issue are not this one's.
  const roles = read?.issueId === issueId ? read.roles : null;
  const author = roles?.author ?? '';
  const coAuthors = [...new Set(roles?.coAuthors ?? [])].filter((id) => id !== author);
  // `displayNameFor` without an id: a chosen public name, else "First Last",
  // else nothing, so that a person with no profile is never shown as an id.
  const people = [
    displayNameFor(profiles[author]) || t('pathway.shared.starterFallback', 'the person who started it'),
    ...coAuthors.map(
      (id) => displayNameFor(profiles[id]) || t('pathway.shared.coAuthorFallback', 'a co-author'),
    ),
  ];
  const others = people.length - NAMED;
  const names = others > 0
    ? tn(
      'pathway.shared.andOthers',
      others,
      { one: '{names} and 1 other', other: '{names} and {n} others' },
      { names: people.slice(0, NAMED).join(', ') },
    )
    : new Intl.ListFormat(locale, { type: 'conjunction' }).format(people);

  return { names, isMover: roles ? isAuthorOrCoAuthor(roles, publicKey) : false, loaded: roles !== null };
}
