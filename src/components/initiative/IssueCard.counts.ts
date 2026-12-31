// What a feed card reads of an issue beyond its list entry (W1-H, O2 "reads per
// card"): at most the overview and one count, and only once the card has come
// near the screen (IssueCard decides that and passes `enabled`).
//
// - Problem: the overview alone (its tally holds the seconds).
// - Causes, Solutions, Mandate: one count, no overview.
// - Vote: the overview first (is the vote secret? what does its plan say?), then,
//   for an open vote only, the open ballots: their number, and whether the
//   reader's is among them. A secret vote's card reads no count: its turnout is
//   the ballot's own read (W1-E), which no card adds.
//
// The overview is the shared one of hooks/useIssueSnapshot.ts. A count is kept
// per issue and step, shared by every card of the issue, read again on the
// issue's writes while a card shows it, and on a card's return only when this
// browser saw a write since (or it is old, or the page is a demo page).
// Reads go through the seam (services/api.ts `contractRead`).
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { contractRead } from '../../services/api';
import type { IMethod } from '../../services/interfaces';
import { resolveInitiativeStageContract } from '../../services/contracts/initiative';
import { SECRET_BALLOT_PROPERTY, issueBallotLink, secretVoteAvailable } from '../../services/contracts/secretBallot';
import { isDemoDataMode } from '../../services/dataMode';
import { writesSeen } from '../../services/ibc';
import { votePlanFor } from '../../services/pathway/plan';
import { isShortIssue } from '../../services/pathway/shortPath';
import { useAppSelector } from '../../store/hooks';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { useContractSync } from '../collaboration/flows/shared/useContractSync';
import type { Msg, Step } from '../../types/pathway';
import { afterVoteNow, countIn, votesInSecret, type CardCount, type CountedStep } from './IssueCard.facts';

/** Where each count is read: the demo issue's part for the step (a real issue holds every step itself), and how. */
const READ: Record<CountedStep, { part: string; method: string }> = {
  discussion: { part: 'discussionContractId', method: 'get_comments' },
  proposals: { part: 'proposalsContractId', method: 'get_proposals' },
  vote: { part: 'voteContractId', method: 'get_allocations' },
  mandate: { part: 'convictionContractId', method: 'get_total_conviction' },
};

/** A count this old is read again when a card shows it, even with no write seen (a node whose events do not reach us). */
const OLD_MS = 2 * 60_000;

interface Where {
  serverUrl: string;
  publicKey: string;
  issueId: string;
  step: CountedStep;
  demo: boolean;
}

/** A count, and at the Vote whose open ballots it counted: a members vote counts its list alone. */
type CountRead = CardCount & { voters?: string[] };

interface Entry {
  value: CountRead | null;
  /** When it was last read, and how many writes to the issue this browser had seen then. */
  at: number;
  writes: number;
  reading: Promise<void> | null;
  /** A write came in during a read: read once more after it. */
  again: boolean;
  listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();

function entryFor(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { value: null, at: 0, writes: -1, reading: null, again: false, listeners: new Set() };
    entries.set(key, entry);
  }
  return entry;
}

const stale = (entry: Entry, where: Where): boolean =>
  where.demo || entry.value === null || entry.writes !== writesSeen(where.issueId) || Date.now() - entry.at > OLD_MS;

async function countOf({ serverUrl, publicKey, issueId, step }: Where): Promise<CountRead | null> {
  const part = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, READ[step].part);
  if (!part?.contractId) return null;
  const raw = await contractRead({
    serverUrl,
    publicKey,
    contractId: part.contractId,
    method: { name: READ[step].method, values: {} } as IMethod,
  });
  const count = countIn(step, raw, publicKey);
  return count && step === 'vote' ? { ...count, voters: Object.keys(raw as object) } : count;
}

function read(entry: Entry, where: Where): Promise<void> {
  if (entry.reading) {
    entry.again = true;
    return entry.reading;
  }
  // A page of the other layer (a demo page left for a real one) would ask the wrong layer.
  if (isDemoDataMode() !== where.demo) return Promise.resolve();
  const writes = writesSeen(where.issueId);
  entry.reading = countOf(where)
    .then(
      (value) => {
        // A failed read keeps the last good value.
        if (value) entry.value = value;
      },
      () => undefined,
    )
    .finally(() => {
      entry.at = Date.now();
      entry.writes = writes;
      entry.reading = null;
      for (const listener of [...entry.listeners]) listener();
      if (entry.again) {
        entry.again = false;
        void read(entry, where);
      }
    });
  return entry.reading;
}

/**
 * One count of an issue at a step (null `step`: none). Shared by every card of
 * the issue; null until read, or when the issue has nothing to count there.
 */
function useIssueCount(issueId: string, step: CountedStep | null): CountRead | null {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const demo = isDemoDataMode();
  const key = serverUrl && publicKey && issueId && step ? [demo ? 'demo' : 'real', serverUrl, publicKey, issueId, step].join(' ') : '';

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key) return () => {};
      const entry = entryFor(key);
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(subscribe, () => (key ? entries.get(key)?.value ?? null : null));

  useEffect(() => {
    if (!key || !step || !serverUrl || !publicKey) return;
    const where = { serverUrl, publicKey, issueId, step, demo };
    const entry = entryFor(key);
    if (stale(entry, where)) void read(entry, where);
  }, [key, serverUrl, publicKey, issueId, step, demo]);

  // Someone wrote to the issue while the card shows it (real issues; the demo layer sends no events).
  useContractSync(key ? issueId : null, () => {
    if (!step || !serverUrl || !publicKey) return;
    void read(entryFor(key), { serverUrl, publicKey, issueId, step, demo });
  });

  return value;
}

export interface IssueCardFacts {
  /** The one count that fits the step (seconds, causes, solutions, people who voted, backers); null until read or when there is none. */
  count: number | null;
  /** At an open vote: the ids `count` counted; null for the other steps or until read. */
  voters: readonly string[] | null;
  /** At an open vote the reader voted in: "You voted. See the results so far." or "You voted.". */
  afterVote: Msg | null;
}

/**
 * Everything a card reads, for an issue at `step` (null while the list does
 * not know the step yet). Nothing is read until `enabled`. `dated`: the list
 * has read the issue's dates.
 */
export function useIssueCardFacts(issueId: string, step: Step | null, enabled: boolean, dated = false): IssueCardFacts {
  const overviewWanted = enabled && (step === 'problem' || step === 'vote');
  const snapshot = useIssueSnapshot(overviewWanted ? issueId : '');
  const overview = overviewWanted && snapshot.loadState === 'ready';
  const properties = snapshot.properties;
  // The overview was read before a new issue's dates were written, and no event may reach this reader:
  // read once more when the list has them, or the card's line stays that of an issue with five steps.
  const behind = overview && dated && snapshot.propertiesKnown && !isShortIssue(properties);
  const { refresh } = snapshot;
  useEffect(() => {
    if (behind) void refresh();
  }, [behind, refresh]);
  const secret =
    step === 'vote' && overview &&
    votesInSecret(issueBallotLink(issueId, properties[SECRET_BALLOT_PROPERTY], secretVoteAvailable()), properties);

  const countStep: CountedStep | null =
    !enabled || !step || step === 'problem' ? null : step === 'vote' ? (overview && !secret ? 'vote' : null) : step;
  const counted = useIssueCount(issueId, countStep);

  if (step === 'problem') return { count: overview && snapshot.tally ? snapshot.tally.up : null, voters: null, afterVote: null };
  if (!countStep) return { count: null, voters: null, afterVote: null };
  return {
    count: counted?.n ?? null,
    voters: counted?.voters ?? null,
    afterVote: countStep === 'vote' && counted?.mine ? afterVoteNow(votePlanFor(properties, 'vote')) : null,
  };
}
