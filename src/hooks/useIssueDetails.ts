// What an issue says about itself: its title, text, links, countries, who
// started it and when. No fallback words: a screen says its own while this is
// null or a field is empty.
import { useEffect, useState } from 'react';
import { useContractSync } from '../components/collaboration/flows/shared/useContractSync';
import { getInitiative } from '../services/contracts/initiative';
import { isDemoDataMode } from '../services/dataMode';
import { useAppSelector } from '../store/hooks';
import { useIssueSnapshot } from './useIssueSnapshot';
import type { IssueDetails } from '../types/pathway';
import { normalizeSources } from '../utils/sources';

const words = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Null when the data layer has no such issue. Throws when it cannot be read. */
export async function readIssueDetails(serverUrl: string, publicKey: string, issueId: string): Promise<IssueDetails | null> {
  // `getInitiative` gives the contract's `description` as `title`, its
  // `explanation` as `description` and its `links` as `evidence`.
  const d = (await getInitiative(serverUrl, publicKey, issueId)) as Record<string, unknown>;
  const title = words(d.title);
  const author = words(d.author);
  if (!title && !author) return null;
  const createdAt = typeof d.createdAt === 'number' && d.createdAt > 0 ? new Date(d.createdAt) : null;
  return {
    title,
    text: words(d.description),
    sources: normalizeSources(d.evidence).map(({ url, label }) => (label ? { url, title: label } : { url })),
    countries: Array.isArray(d.countries) ? d.countries.filter((c): c is string => typeof c === 'string') : [],
    author,
    createdAt: createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toISOString() : null,
  };
}

/**
 * {@link readIssueDetails} for a screen, read again when the issue is written to.
 * Null until read, and when there is nothing to show. A read that fails keeps
 * what was already there. A real issue must be registered with its host first
 * (registerInitiativeHost), as for every other read of it.
 */
export function useIssueDetails(issueId: string): IssueDetails | null {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [read, setRead] = useState<{ id: string; details: IssueDetails | null } | null>(null);
  const [writes, setWrites] = useState(0);
  // Demo issues send no events. A screen that writes one reads its snapshot again
  // (snapshot.refresh()); its words, a new object after each of those reads, are the
  // cue to read again here too. The same snapshot the issue page already holds: no
  // read of its own. Never on the real layer, where the events say it.
  const { details: snapshotWords } = useIssueSnapshot(issueId);
  const demoCue = isDemoDataMode() ? snapshotWords : null;

  useEffect(() => {
    if (!serverUrl || !publicKey || !issueId) return;
    let cancelled = false;
    readIssueDetails(serverUrl, publicKey, issueId)
      .then((details) => {
        if (!cancelled) setRead({ id: issueId, details });
      })
      .catch((err) => console.error('Failed to read the issue:', err));
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, issueId, writes, demoCue]);

  // Demo issues send no events.
  useContractSync(isDemoDataMode() ? null : issueId, () => setWrites((n) => n + 1));

  return read?.id === issueId ? read.details : null;
}
