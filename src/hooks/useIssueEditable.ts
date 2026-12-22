// Whether the reader may edit an issue's text now (PLAN.md 5.2 W1-F): an author
// or co-author, at the Problem step, until someone other than an author has
// answered it. "Edit the problem" shows only while this says yes; the edit
// sheet checks again before it writes (services/contracts/issueText.ts).
import { useEffect, useState } from 'react';
import { useContractSync } from '../components/collaboration/flows/shared/useContractSync';
import { readEditable, type EditRefusal } from '../services/contracts/issueText';
import { isDemoDataMode } from '../services/dataMode';
import { useAppSelector } from '../store/hooks';

export interface IssueEditable {
  /** True only once read, and only while the reader may edit. */
  editable: boolean;
  /** The read has answered (or failed: then `editable` stays false). */
  loaded: boolean;
  /** Why not, when read; null while editable or not read. */
  why: EditRefusal | null;
}

/**
 * Read when the screen opens and again after each write to the issue (on the
 * demo layer, which sends no events: when this tab's tally of the problem
 * changes). `enabled: false` reads nothing (a screen that knows it is no author).
 */
export function useIssueEditable(issueId: string, enabled = true): IssueEditable {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  // ProblemVoteFlow publishes the tally here after every answer, on both layers.
  const tally = useAppSelector((s) => s.communities.initiativeTallies[issueId]);
  const tallyKey = tally ? `${tally.up}/${tally.down}` : '';
  const [writes, setWrites] = useState(0);
  const key = enabled && serverUrl && publicKey && issueId ? `${serverUrl} ${publicKey} ${issueId}` : '';
  const [read, setRead] = useState<{ key: string; why: EditRefusal | null; ok: boolean } | null>(null);

  useEffect(() => {
    if (!key || !serverUrl || !publicKey) return;
    let cancelled = false;
    readEditable(serverUrl, publicKey, issueId)
      .then((why) => {
        if (!cancelled) setRead({ key, why, ok: true });
      })
      .catch((err) => {
        console.error('Could not read whether the issue can be edited:', err);
        if (!cancelled) setRead((was) => (was?.key === key ? was : { key, why: null, ok: false }));
      });
    return () => { cancelled = true; };
  }, [key, serverUrl, publicKey, issueId, writes, tallyKey]);

  useContractSync(key && !isDemoDataMode() ? issueId : null, () => setWrites((n) => n + 1));

  const mine = read?.key === key ? read : null;
  return {
    editable: !!mine && mine.ok && mine.why === null,
    loaded: !!mine,
    why: mine?.ok ? mine.why : null,
  };
}
