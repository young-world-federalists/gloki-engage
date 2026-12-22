// Where a feed card leads (the issue page, W1-A), and the old links into the
// feeds that opened a card in place: `/community/:id?initiative=X` and `?open=X`
// (also `/stage/:step?open=X`). They now lead to the issue page, as a replace,
// so a shared link keeps working and Back does not land on the redirect.
import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUrlExpandedSet } from '../../hooks/useUrlExpandedSet';
import type { InitiativeData } from '../../types/initiative';

/** The issue page's address: /initiative/:host/:agent/:communityId/:issueId. */
export function issuePath(host: string, agent: string, communityId: string, issueId: string): string {
  return `/initiative/${encodeURIComponent(host)}/${encodeURIComponent(agent)}/${encodeURIComponent(communityId)}/${encodeURIComponent(issueId)}`;
}

/**
 * What a card hands the issue page in the router state, so the page shows the
 * real title at once instead of "Loading the issue…" (O1 2.4). `title` for the
 * new page; `initiative` is the shape InitiativeView reads today.
 */
export interface IssueLinkState {
  title: string;
  initiative: InitiativeData;
}

export function issueLinkState(issueId: string, title: string, text: string, createdAt = 0): IssueLinkState {
  return { title, initiative: { id: issueId, title, description: text, createdAt } };
}

/** An issue an old link names, as the feed's list knows it. */
export interface IssueLinkTarget {
  issueId: string;
  communityId: string;
  host: string;
  agent: string;
  title: string;
  text: string;
  createdAt?: number;
}

// An old link sent here again at once (a page that sends people back to the
// feed with `?initiative=`) shows the feed instead of going round in circles.
const sentRecently = new Map<string, number>();
const AGAIN_MS = 3000;

/**
 * Sends an old feed link on to the issue page. `find` looks the named issue up
 * in the feed's list; `settled` says the list has loaded, so an issue it lacks
 * is not coming: the link's words are then dropped and the feed shows.
 */
export function useOldIssueLinks(find: (issueId: string) => IssueLinkTarget | null, settled: boolean): void {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // `open` lists the cards an old link opened in place; the first one is the issue.
  const { expandedIds } = useUrlExpandedSet();
  const named = searchParams.get('initiative') || expandedIds.values().next().value || '';
  const target = named ? find(named) : null;
  const done = useRef('');

  useEffect(() => {
    if (!named || done.current === named) return;
    const sentAt = sentRecently.get(named) ?? 0;
    if (target && Date.now() - sentAt > AGAIN_MS) {
      done.current = named;
      sentRecently.set(named, Date.now());
      navigate(issuePath(target.host, target.agent, target.communityId, target.issueId), {
        replace: true,
        state: issueLinkState(target.issueId, target.title, target.text, target.createdAt),
      });
      return;
    }
    if (!target && !settled) return;
    done.current = named;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('initiative');
        next.delete('open');
        return next;
      },
      { replace: true },
    );
  }, [named, target, settled, navigate, setSearchParams]);
}
