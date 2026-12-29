import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
  fetchCollaborations,
  fetchGlokiEngageCommunityDetails,
  fetchCommunityMembers,
  fetchCommunityActiveMembers,
  fetchInitiativeStage,
} from '../store/slices/communitiesSlice';
import { useListRereads } from './useListRereads';
import { useContractSyncMany } from '../components/collaboration/flows/shared/useContractSync';
import { communitiesForMode, isDemoDataMode } from '../services/dataMode';
import { useSnapshotsInList } from './useIssueSnapshot';
import { displayNameFor } from '../utils/displayName';
import { useCloseWatch } from './useCloseWatch';
import { useI18n } from '../i18n';
import { pathStage, waitsForMovers } from '../services/pathway/shortPath';
import { stepOf } from '../components/initiative/IssueCard.facts';
import { oncePerIssue } from '../services/contracts/issueListing';
import type { Collaboration } from '../services/contracts/community';

// Who has seen every list load once (person and data layer): their feeds never spin again.
const loadedOnce = new Set<string>();

interface InitiativeWithMeta extends Collaboration {
  communityId: string;
  communityName: string;
  authorName?: string;
  /** The step to show; `'_unknown'` until the read resolves (or if it fails). A short issue at `discussion` is at Solutions. */
  stage?: string;
  /** A short issue (three steps and a result); null when its properties could not be read. */
  short: boolean | null;
  /** When its open vote closes, as last read; null when no time is set, or at another step. */
  closesAt: string | null;
  /** A short issue that the reader, its starter or a co-author, may have to move on now. No request of its own. */
  waitsForYou: boolean;
}

export interface UseAllInitiativesResult {
  /** Every initiative across the user's visible communities, newest first, each with `.stage`. */
  initiatives: InitiativeWithMeta[];
  /**
   * True on the first load only, until every community's list and every listed
   * issue's stage have been read. A later read (a new issue whose stage is not
   * read yet, a community joined since) leaves it false: the lists show what they
   * have, and nothing is swapped for a spinner (O2 2.6 C1).
   */
  isLoading: boolean;
  /** True when a community's list of issues, or a listed issue or its step, was asked for and did not arrive. */
  hasError: boolean;
  /** What did not arrive: whole communities (perhaps issues too), or only issues; null when `hasError` is false. */
  notLoaded: 'communities' | 'issues' | null;
  /** A `retry` is under way. `hasError` stays as it was until the answers are in. */
  isRetrying: boolean;
  /** Every list, issue and step is in: only then can a page say that there is nothing (else). */
  isComplete: boolean;
  /** Asks again for what did not arrive. Call it from a click only, never from an effect. */
  retry: () => void;
}

/**
 * Aggregates initiatives across all of the user's (non-hidden) communities of
 * the page's data layer — real gloki-engage communities on a real page, the
 * seeded demo communities on a `?demo=true` page — and resolves each one's
 * pipeline stage. Shared by the cross-community Home (`HomeView`), the
 * per-stage feed (`StageFeedView`) and the organization home.
 *
 * All reads go through the community thunks (the service seam) — never a
 * direct server call from a component.
 */
export function useAllInitiatives(): UseAllInitiativesResult {
  const dispatch = useAppDispatch();
  const { contracts, serverUrl, publicKey } = useAppSelector((s) => s.user);
  const { communityCollaborations, collaborationsMissing, communityProperties, communityMembers, communityActiveMembers } =
    useAppSelector((s) => s.communities);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const { hidden } = useAppSelector((s) => s.preferences);

  // Only the page's own layer (docs/DEMO_MODE.md): read while rendering, after
  // the page wrapper has set it.
  const demo = isDemoDataMode();
  const communityContracts = useMemo(
    () => communitiesForMode(contracts, demo).filter((c) => !hidden.includes(c.id)),
    [contracts, hidden, demo],
  );

  // What this page has asked for, once each per signed-in person. The effects
  // below run again at every change to the communities state, a read's own
  // "pending" included, so a slot that is still empty (asked and not yet
  // answered, or refused, as an old community refuses the active-member count)
  // must not be asked again: that fed itself, thousands of reads a minute.
  // Later changes come in through each contract's events (useContractSyncMany).
  const asked = useRef({ who: '', keys: new Set<string>() });
  const askOnce = (key: string): boolean => {
    const who = `${serverUrl} ${publicKey}`;
    if (asked.current.who !== who) asked.current = { who, keys: new Set() };
    if (asked.current.keys.has(key)) return false;
    asked.current.keys.add(key);
    return true;
  };

  // Fetch collaborations, properties, and members for all visible communities.
  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    const args = (contractId: string) => ({ serverUrl, publicKey, contractId });
    communityContracts.forEach((c) => {
      if (!communityCollaborations[c.id] && askOnce(`collaborations ${c.id}`)) dispatch(fetchCollaborations(args(c.id)));
      if (!communityProperties[c.id] && askOnce(`details ${c.id}`)) dispatch(fetchGlokiEngageCommunityDetails(args(c.id)));
      if (!communityMembers[c.id] && askOnce(`members ${c.id}`)) dispatch(fetchCommunityMembers(args(c.id)));
      if (communityActiveMembers[c.id] === undefined && askOnce(`active ${c.id}`)) dispatch(fetchCommunityActiveMembers(args(c.id)));
    });
    // askOnce reads only the ref and the two ids already listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    serverUrl,
    publicKey,
    communityContracts,
    communityCollaborations,
    communityProperties,
    communityMembers,
    communityActiveMembers,
    dispatch,
  ]);

  // Collect all initiatives across communities, newest first.
  const { locale } = useI18n();
  const baseInitiatives = useMemo(() => {
    const result: Omit<InitiativeWithMeta, 'stage' | 'short' | 'closesAt' | 'waitsForYou'>[] = [];
    for (const c of communityContracts) {
      const collabs = communityCollaborations[c.id] ?? [];
      const name = communityProperties[c.id]?.name || c.name || c.id.slice(0, 8);
      for (const collab of collabs) {
        if (collab.type === 'initiative') {
          // displayNameFor is the single source of truth for a byline name
          // (prefers the opt-in displayName pseudonym, then first+last, then
          // a truncated key) — real profiles only ever set displayName, so
          // reimplementing first+last concatenation here (as this used to)
          // rendered literally "undefined undefined" for every real author.
          const authorProfile = collab.author ? profiles[collab.author] : undefined;
          const authorName = collab.author ? displayNameFor(authorProfile, collab.author, { locale, midSentence: true }) : undefined;
          result.push({ ...collab, communityId: c.id, communityName: name, authorName });
        }
      }
    }
    // One that two of the reader's communities list shows once, under the first that listed it.
    return oncePerIssue(result).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [communityContracts, communityCollaborations, communityProperties, profiles, locale]);

  // Resolve each initiative's pipeline stage into the SAME Redux slot
  // the issue page writes on a move (MoveOnPanel, StartVoteSheet) — one source of truth, not a separate
  // local cache. Fetched once per id on mount (page load); refreshed after
  // that only in reaction to a contract_write SSE event (below), never by
  // directly refetching after our own action.
  const reduxStages = useAppSelector((s) => s.communities.initiativeStages);
  const reduxShort = useAppSelector((s) => s.communities.initiativeShort);
  const timetables = useAppSelector((s) => s.communities.initiativeTimetables);
  useEffect(() => {
    if (!serverUrl || !publicKey || baseInitiatives.length === 0) return;
    baseInitiatives.forEach((item) => {
      // A move made on the issue's page writes the stage alone: the steps are asked for then too.
      const known = reduxStages[item.id] && (reduxStages[item.id] === '_unknown' || reduxShort[item.id] !== undefined);
      if (known || !askOnce(`stage ${item.id}`)) return;
      dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: item.id }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUrl, publicKey, baseInitiatives, reduxStages, reduxShort, dispatch]);

  // Re-read an initiative's stage whenever ANY write lands on it — including
  // a stage advance from someone else's client — and when events may have been lost
  // (a phone cuts the stream of an app in the background).
  const initiativeIds = useMemo(() => baseInitiatives.map((i) => i.id), [baseInitiatives]);
  useContractSyncMany(initiativeIds, (changedId) => {
    if (serverUrl && publicKey) {
      dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: changedId }));
    }
  }, { catchUp: true });
  // The communities' own writes: a new issue shows on an open page.
  const communityIds = useMemo(() => communityContracts.map((c) => c.id), [communityContracts]);
  useContractSyncMany(communityIds, (contractId) => {
    if (serverUrl && publicKey) dispatch(fetchCollaborations({ serverUrl, publicKey, contractId }));
  }, { catchUp: true });
  useSnapshotsInList();

  // No write lands on an issue when its vote closes: that moment is watched for.
  useCloseWatch(initiativeIds);

  // Nor when a new issue's dates come in, for a reader whose node does not hold it: read again soon after.
  const reduxRounds = useAppSelector((s) => s.communities.initiativeRounds);
  const voteEnds = useAppSelector((s) => s.communities.initiativeVoteEnds);
  useListRereads(useMemo(
    () => baseInitiatives.map(({ id, createdAt }) => ({ id, createdAt, stage: reduxStages[id], short: reduxShort[id], round: reduxRounds[id] })),
    [baseInitiatives, reduxStages, reduxShort, reduxRounds],
  ));

  const [openedAt] = useState(() => Date.now());
  const initiatives = useMemo(() => {
    const me = publicKey?.toLowerCase() ?? '';
    return baseInitiatives.map((i): InitiativeWithMeta => {
      const step = stepOf(reduxStages[i.id]);
      const short = reduxShort[i.id] ?? null;
      const dates = short ? timetables[i.id] : undefined;
      const mine = !!me && [i.author, ...(i.coAuthors ?? [])].some((id) => id?.toLowerCase() === me);
      return {
        ...i,
        stage: step ? pathStage(step, short === true) : reduxStages[i.id],
        short,
        closesAt: step === 'vote' ? voteEnds[i.id] ?? null : null,
        waitsForYou: mine && !!step && !!dates && waitsForMovers(dates, step, openedAt),
      };
    });
  }, [baseInitiatives, reduxStages, reduxShort, timetables, voteEnds, publicKey, openedAt]);

  // "Loading" must stay true until every community's collaborations AND
  // every initiative's stage have actually been fetched at least once —
  // not just "some are still missing," which reads as false (not loading)
  // the moment baseInitiatives is empty, including at the very start before
  // any fetch has even resolved. That gap is exactly what let the sample
  // fallback flash before real data arrived (same class of bug fixed
  // earlier for CommunityHome.tsx). Both `.every()` checks are vacuously
  // true on an empty list, so zero real communities correctly resolves to
  // "done loading" immediately rather than spinning forever.
  // A community whose list was refused is settled too (it is not asked again).
  const collaborationsLoading = useAppSelector((s) => s.communities.collaborationsLoading);
  const collaborationsLoaded = communityContracts.every(
    (c) => communityCollaborations[c.id] !== undefined || collaborationsLoading[c.id] === false,
  );
  const stagesLoaded = baseInitiatives.every((i) => reduxStages[i.id] !== undefined);
  const loadingNow = !collaborationsLoaded || !stagesLoaded;
  // Once loaded for this person and layer, for the page's life.
  const who = `${demo ? 'demo' : 'real'} ${serverUrl} ${publicKey}`;
  useEffect(() => {
    if (!loadingNow) loadedOnce.add(who);
  }, [loadingNow, who]);
  const isLoading = loadingNow && !loadedOnce.has(who);

  // A list that was asked for, is no longer being read and still is not there: the read failed.
  // Without this a refused read looked the same as a community with no issues.
  const failedIds = useMemo(
    () => communityContracts
      .filter((c) => communityCollaborations[c.id] === undefined && collaborationsLoading[c.id] === false)
      .map((c) => c.id),
    [communityContracts, communityCollaborations, collaborationsLoading],
  );
  // Issues a list named that did not load (their starter's node is off, or slow), and issues whose step did not.
  // One that loaded through another community that lists it is there.
  const partIds = useMemo(() => {
    const here = new Set(baseInitiatives.map((i) => i.id.toLowerCase()));
    return communityContracts.filter((c) => collaborationsMissing[c.id]?.some((id) => !here.has(id.toLowerCase()))).map((c) => c.id);
  }, [communityContracts, collaborationsMissing, baseInitiatives]);
  const stageless = useMemo(
    () => baseInitiatives.filter((i) => reduxStages[i.id] === '_unknown').map((i) => i.id),
    [baseInitiatives, reduxStages],
  );
  const notLoaded = failedIds.length > 0 ? 'communities' : partIds.length > 0 || stageless.length > 0 ? 'issues' : null;

  // The asked-once keys stay as they are, so the effect above still never asks twice: only this
  // call, made on a click, reads again.
  const [retried, setRetried] = useState<'reading' | 'read' | null>(null);
  const retry = useCallback(() => {
    if (!serverUrl || !publicKey) return;
    setRetried('reading');
    void Promise.all([
      ...[...failedIds, ...partIds].map((contractId) => dispatch(fetchCollaborations({ serverUrl, publicKey, contractId }))),
      ...stageless.map((initiativeId) => dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId }))),
    ]).then(() => setRetried('read'));
  }, [serverUrl, publicKey, failedIds, partIds, stageless, dispatch]);
  // Until the steps of the issues it brought are in too.
  const isRetrying = retried === 'reading' || (retried === 'read' && !stagesLoaded);

  return {
    initiatives,
    isLoading,
    hasError: notLoaded !== null,
    notLoaded,
    isRetrying,
    isComplete: !loadingNow && notLoaded === null && !isRetrying,
    retry,
  };
}
