import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readMandateSources, type MandateSources } from '../services/contracts/mandateReads';
import { readMandateNews } from '../services/contracts/mandateNews';
import { keepRead, underLater } from '../services/pathway/resultNews';
import { readIssueDetails } from './useIssueDetails';
import { useContractSync } from '../components/collaboration/flows/shared/useContractSync';
import { votedAmong } from '../components/collaboration/flows/voting/openBallot';
import { isDemoDataMode } from '../services/dataMode';
import { SECRET_BALLOT_PROPERTY } from '../services/contracts/secretBallot';
import { mandateRecord, needsVoterList, signsOf, tookPartOf, type MandateRecord, type RecordSolution, type RecordWords, type TookPart } from '../services/pathway/mandateRecord';
import { closeIsDue, closeWait } from '../services/pathway/closeWatch';
import { readOrder } from '../services/pathway/readOrder';
import { countState } from '../services/pathway/secretCount';
import { noteCountSeen } from '../services/countSeen';
import { withoutPledges, type IssueComment } from '../services/pathway/pledges';
import { solutionAnswer, solutionCount, type SolutionCount } from '../services/pathway/solutionFields';
import { pathwayFormat, shortFormat } from '../services/pathway/progressMessages';
import { isShortIssue } from '../services/pathway/shortPath';
import { onVoteClock, voteNow } from '../services/pathway/voteClock';
import { votersOf } from '../services/pathway/voters';
import { useCommunityTrust } from './useCommunityTrust';
import { useMemberList } from './useVoters';
import { usePersonNames } from './usePersonNames';
import { useI18n } from '../i18n';
import { parseStageLog, resultDueAt, votePlanFor, STAGE_LOG_PROPERTY } from '../services/pathway/plan';
import {
  fetchCommunityProperties,
  fetchGlokiEngageCommunityDetails,
  setInitiativeCounted,
} from '../store/slices/communitiesSlice';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { reportError } from '../services/errorText';
import {
  isMandateRatified,
  type PublishedMandate,
  type MandateArticle,
  type MandateIndicator,
} from '../services/demo/fixtures/mandate';
import type { IssueDetails, Step } from '../types/pathway';
import { encodeResult, shortLink, siteBase } from '../utils/shortLink';

/**
 * Where the mandate stands: 'loading' (first read), 'noResult' (the vote has not ended),
 * 'counting' (a secret vote has closed and its ballots are still being opened), 'uncounted' (the
 * ballot boxes opened none of its ballots in time: there is no result, never "nobody voted"),
 * 'unread' (its ballot did not answer just now: it is asked again by itself), 'unusable' (this app
 * cannot use the ballot the issue points to),
 * 'ready' (the issue is in Mandate: `record` says how the vote ended), 'error' (the read failed),
 * 'noList' (a members vote whose voter list this device could not read: no record, no winner).
 * 'sample' is no longer produced: a demo page reads its own issue like a real one.
 */
export type MandateState = 'sample' | 'loading' | 'noResult' | 'counting' | 'uncounted' | 'unread' | 'unusable' | 'ready' | 'error' | 'noList';

const VOTE = 'vote' as const;

/** What the winning solution answers: a cause's words, a cause its writer deleted, something else, or not known. */
type WinnerCause = { kind: 'text'; text: string } | { kind: 'deleted' } | { kind: 'other'; reason: string } | null;

const NO_PROPERTIES: Record<string, string> = {};
const NOT_READ: TookPart = { agreed: null, members: null, needed: null, notMembers: 0, causes: null, causePeople: null };

export interface UseMandateResult {
  /** The issue voted by secret ballot, and that vote has closed. */
  secretClosed: boolean;
  /** This device made its reader's secret ballot, and it never reached the vote. Known to this device only. */
  missedBallot: boolean;
  /** The mandate's words, in the shape the document and its data view use. */
  mandate: PublishedMandate;
  state: MandateState;
  /** How the vote ended: outcome, options, counts, dates, closing time. Null until read. */
  record: MandateRecord | null;
  /**
   * A members vote: how many of the people on its list are verified, as this device reads the
   * verification list now. Null when it is not a members vote or not every answer is in.
   */
  verifiedVoters: number | null;
  /** The winning solution (its writer, steps, signs), when there is one. */
  winner: RecordSolution | null;
  winnerCause: WinnerCause;
  /** What the winning solution counts, and where it stood when it was written. */
  count: SolutionCount;
  /** The target the old panel saved for `count.count`; '' when there is none. */
  oldTarget: string;
  /** Who took part before the vote; null counts are not known. */
  tookPart: TookPart;
  /** Every comment of the issue, pledges among them; null until read, or when they could not be read. */
  comments: IssueComment[] | null;
  /** The issue's properties; empty until read. */
  properties: Record<string, string>;
  /** Points each voter had; null when not read. */
  credits: number | null;
  /** The issue's own details (title, text, author), null until read. */
  details: IssueDetails | null;
  /** The community's name, '' until known. */
  communityName: string;
  /** The two solutions with the most hearts have the same number: there is no winner. */
  voteTied: boolean;
  /** The words of the solutions that share first place, when `voteTied`. */
  tiedWith: string[];
  /** What the failed read threw, when `state` is 'error' (for `errorText`, never for the screen). */
  error: unknown;
  /** Whether the reader's ballot is among those of an open vote; null when not read, and always for a secret vote. */
  readerVoted: boolean | null;
  /** Reads again (after the reader's own write on a demo page, or "Try again"). */
  refresh: () => void;
}

/** A mandate with nothing in it: every field the page shows is then filled from the issue, or left out. */
function emptyMandate(id: string | undefined): PublishedMandate {
  return {
    id: id ?? '',
    title: '',
    problem: '',
    status: 'published',
    ratifiedOn: '',
    countries: [],
    preamble: '',
    articles: [],
    indicators: [],
    provenance: {
      participants: 0,
      countries: 0,
      deliberationMonths: 0,
      voteWinner: '',
      convictionBackers: 0,
      eligible: 0,
      voters: 0,
    },
    adopters: [],
    specVersion: '1.0',
  };
}

function causeOf(winner: RecordSolution | null, comments: IssueComment[] | null): WinnerCause {
  const answer = solutionAnswer(winner?.causeId);
  if (answer.kind === 'other') return answer;
  if (answer.kind === 'none' || comments === null) return null;
  const found = withoutPledges(comments).find((c) => c.id === answer.causeId);
  // A deleted cause stays in the issue's record, marked. One that is not there at all is not known.
  if (!found) return null;
  return !found.deleted && found.text ? { kind: 'text', text: found.text } : { kind: 'deleted' };
}

/**
 * The mandate of an issue and the record of its vote, read from the issue itself on both data
 * layers (services/contracts/mandateReads.ts: read-only, it deploys and joins nothing). The
 * record follows the issue's `vote_plan` and `stage_log` when it has them, and says what it
 * cannot know when it does not (services/pathway/mandateRecord.ts). A real issue must be
 * registered with its host first (useInitiativeHostReady), as for every read of it.
 */
export function useMandate(
  initiativeId: string | undefined,
  communityId?: string,
  refreshToken: number = 0,
): UseMandateResult {
  const demo = isDemoDataMode();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const communityName = useAppSelector(
    (s) => (communityId
      ? (s.communities.communityProperties?.[communityId] as { name?: string } | undefined)?.name
        || s.user.contracts?.find((c) => c.id === communityId)?.name
      : '') || '',
  ) as string;
  const haveProps = useAppSelector((s) => !!(communityId && s.communities.communityProperties?.[communityId]));

  const [sources, setSources] = useState<{ id: string; value: MandateSources } | null>(null);
  const [details, setDetails] = useState<{ id: string; value: IssueDetails | null } | null>(null);
  const [failure, setFailure] = useState<{ id: string; error: unknown } | null>(null);
  const [reads, setReads] = useState(0);
  // The full read and the catch-up share it: the older of the two must not take a new pledge or aim off the page.
  const [order] = useState(readOrder);
  const readAgain = useCallback(() => setReads((n) => n + 1), []);

  // The community's name, for the record's first lines.
  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId) return;
    const args = { serverUrl, publicKey, contractId: communityId };
    if (!haveProps) void dispatch(demo ? fetchCommunityProperties(args) : fetchGlokiEngageCommunityDetails(args));
  }, [serverUrl, publicKey, communityId, haveProps, demo, dispatch]);

  useEffect(() => {
    if (!initiativeId || !serverUrl || !publicKey) return;
    let cancelled = false;
    const turn = order.start();
    (async () => {
      try {
        const [value, d] = await Promise.all([
          readMandateSources(serverUrl, publicKey, initiativeId),
          readIssueDetails(serverUrl, publicKey, initiativeId).catch(() => null),
        ]);
        if (cancelled) return;
        const over = order.lands(turn) ? keepRead : underLater;
        // A part that could not be read this time keeps what was read before: a sheet open on a pledge
        // must not go away, with the words in it, because the comments failed once. A ballot that did not answer takes nothing away either.
        setSources((was) => ({ id: initiativeId, value: over(was?.id === initiativeId ? was.value : null, value) }));
        setDetails((was) => ({ id: initiativeId, value: d ?? (was?.id === initiativeId ? was.value : null) }));
        setFailure(null);
      } catch (err) {
        reportError('useMandate', err);
        // A later read that fails keeps what was already read.
        if (!cancelled) setFailure({ id: initiativeId, error: err });
      }
    })();
    return () => { cancelled = true; };
  }, [initiativeId, serverUrl, publicKey, refreshToken, reads, order]);

  // The clock was put right after a read: whether the vote is over is asked again.
  useEffect(() => onVoteClock(readAgain), [readAgain]);

  // Real issues tell when they are written to (the vote ending, targets set). Demo issues do not.
  const toldAt = useRef(0);
  useContractSync(demo ? null : initiativeId, () => {
    toldAt.current = Date.now();
    readAgain();
  });

  // The count of a secret vote is written to its ballot, not to the issue: read again until it is out.
  // A read that failed is tried again on the same timer, the same for every reader.
  const current = sources && sources.id === initiativeId ? sources.value : null;
  const waits = current
    ? current.stage === 'mandate' && ['counting', 'unread'].includes(countState(current.secretCount) ?? '')
    : !!failure && failure.id === initiativeId;
  useEffect(() => {
    if (!waits) return undefined;
    const timer = window.setInterval(readAgain, 20_000);
    return () => window.clearInterval(timer);
  }, [waits, readAgain]);

  const src = sources && sources.id === initiativeId ? sources.value : null;
  const own = details && details.id === initiativeId ? details.value : null;
  const failed = failure && failure.id === initiativeId ? failure.error : null;

  // A vote whose result shows by itself at its closing time: read again just after it, as the issue
  // page does (useIssueSnapshot), and each minute while that read fails. Nothing is written at that moment,
  // so no event comes. The same read for every reader, whatever they did.
  const due = resultDueAt(src?.properties ?? NO_PROPERTIES, src?.stage);
  useEffect(() => {
    if (!due) return undefined;
    let timer: number | undefined;
    const wait = (tried: boolean) => {
      window.clearTimeout(timer);
      const ms = closeWait([due], voteNow(), tried);
      if (ms !== null) timer = window.setTimeout(look, ms);
    };
    const look = () => {
      const now = closeIsDue(due, voteNow());
      if (now) readAgain();
      wait(now);
    };
    wait(false);
    const stopClock = onVoteClock(() => wait(false));
    return () => {
      stopClock();
      window.clearTimeout(timer);
    };
  }, [due, readAgain]);

  // Events may have been lost (the phone slept, the stream came back, a reader whose node gets none):
  // only what can still change under a result is read, never a ballot, on every issue alike. All of it is
  // read only when the issue has moved to another step meanwhile, as its lost event would have done.
  const catchUp = async () => {
    if (!initiativeId || !serverUrl || !publicKey || !src) return;
    // An event calls this too, in the same moment as the full read above: that one has it all.
    if (Date.now() - toldAt.current < 500) return;
    const turn = order.start();
    try {
      const news = await readMandateNews(serverUrl, publicKey, initiativeId);
      if (!order.lands(turn)) return;
      if (news.stage !== null && news.stage !== src.stage) {
        readAgain();
        return;
      }
      setSources((was) => (was?.id === initiativeId
        ? { id: was.id, value: { ...was.value, properties: news.properties, comments: news.comments ?? was.value.comments } }
        : was));
    } catch (err) {
      // What was read stays on the page.
      reportError('useMandate', err);
    }
  };
  useContractSync(demo ? null : initiativeId, () => void catchUp(), { catchUp: true });

  const plan = useMemo(() => {
    const stage: Step | null = src?.stage ?? null;
    return src ? votePlanFor(src.properties, stage) : null;
  }, [src]);
  const ballotLink = src?.properties[SECRET_BALLOT_PROPERTY];
  const secret = typeof ballotLink === 'string' && ballotLink.trim() !== '';
  // An open members vote is counted from the ballots of the people on its list (services/pathway/voters.ts).
  const wantsList = !!plan && needsVoterList(plan, secret);
  // A secret one is counted from its roll, but its result still says how many people on the list are
  // verified (`verifiedVoters`), so the list is read for it too. The same read for every reader.
  const readsList = !!plan && needsVoterList(plan, false);
  const listed = readsList && plan?.kind === 'plan' && plan.plan.v === 2 ? plan.plan.listed : null;
  const { members, state: listState, reload } = useMemberList(readsList ? communityId : undefined, listed ?? 0);
  const voters = useMemo(
    () => (listed === null ? null : votersOf({ who: 'members', listed, members, isVerified: () => false, trustKnown: () => false })),
    [listed, members],
  );
  // A demo community may open its votes to anyone: then the record does not say "verified members".
  // Trust also says how many of a members vote's people are verified (reachLines).
  const { ruleFor, isReady: rulesReady, trustOf, trustKnown } = useCommunityTrust(communityId);
  const demoOpen = demo && rulesReady && ruleFor(VOTE) !== 'verified';
  const verifiedVoters = useMemo(() => {
    if (!voters || voters.length === 0 || !voters.every((id) => trustKnown(id))) return null;
    return voters.filter((id) => trustOf(id) === 'verified').length;
  }, [voters, trustOf, trustKnown]);
  const refresh = useCallback(() => {
    if (readsList) void reload();
    readAgain();
  }, [readsList, reload, readAgain]);

  const log = useMemo(() => parseStageLog(src?.properties[STAGE_LOG_PROPERTY]), [src]);

  const record = useMemo<MandateRecord | null>(() => {
    // A count that is not out, or was not read, is no record: never "nobody voted".
    if (!src || !plan || countState(src.secretCount) || (wantsList && !voters)) return null;
    return mandateRecord({
      plan,
      log,
      secret,
      voters,
      ...(demoOpen ? { who: null } : {}),
      solutions: src.solutions,
      results: src.results,
      allocations: src.allocations,
      credits: src.credits,
      roll: src.secretCount?.roll ?? null,
      counted: src.secretCount?.counted ?? null,
      spoiled: src.secretCount?.spoiled ?? null,
      byItself: src.byItself,
    });
  }, [src, plan, log, wantsList, voters, secret, demoOpen]);

  const winner = record?.winner ?? null;
  const winnerCause = useMemo(() => causeOf(winner, src?.comments ?? null), [winner, src]);
  const count = useMemo(() => solutionCount(winner?.metrics), [winner]);
  const oldTarget = (count.count && src?.ratification?.indicators[count.count]?.target) || '';
  const starter = own?.author ?? '';
  // The member list as the app holds it (the gate in front of agreeing reads it): nothing is asked for here.
  const memberIds = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
  // The seconders' ids stay here: a screen gets their number.
  const tookPart = useMemo<TookPart>(
    () => (src ? tookPartOf({
      seconders: src.seconders,
      starter,
      log,
      memberIds: Array.isArray(memberIds) ? memberIds : null,
      short: isShortIssue(src.properties),
      comments: src.comments,
    }) : NOT_READ),
    [src, starter, log, memberIds],
  );

  const mandate = useMemo<PublishedMandate>(() => {
    const base = emptyMandate(initiativeId);
    const words: PublishedMandate = {
      ...base,
      title: own?.title ?? '',
      problem: own?.text ?? '',
      countries: own?.countries ?? [],
    };
    if (!src || !record) return words;
    // "How we will know it worked": the writer's own signs, then any old review's, with the
    // targets the authors set on them.
    const indicators: MandateIndicator[] = signsOf(winner).map((label) => {
      const r = src.ratification?.indicators[label];
      return { label, target: r?.target ?? '', baseline: r?.baseline ?? '', cadence: r?.cadence ?? '' };
    });
    const answered = solutionAnswer(winner?.causeId);
    // "Who does what": the writer's own steps, in their order.
    const articles: MandateArticle[] = (winner?.commitments ?? []).map((body, i) => ({ id: `art-${i + 1}`, title: '', body }));
    return {
      ...words,
      status: isMandateRatified(indicators) ? 'ratified' : 'published',
      articles,
      indicators,
      provenance: {
        ...base.provenance,
        voteWinner: winner?.text ?? '',
        eligible: record.eligible ?? 0,
        voters: record.voters,
      },
      causeId: answered.kind === 'cause' ? answered.causeId : undefined,
      causeText: winnerCause?.kind === 'text' ? winnerCause.text : undefined,
      causeResolvable: src.comments !== null,
      assessments: winner ? src.assessments.filter((a) => a.proposalId === winner.id) : [],
    };
  }, [initiativeId, own, src, record, winner, winnerCause]);

  const standing = countState(src?.secretCount ?? null);
  let state: MandateState;
  if (failed && !src) state = 'error';
  else if (!src) state = 'loading';
  // The vote is still open (or has not started): leading is not winning.
  else if (src.stage !== 'mandate') state = 'noResult';
  // A secret vote with no result to show: still being counted, never counted, or not read.
  else if (standing) state = standing;
  else if (!record) state = listState === 'unread' ? 'noList' : 'loading';
  else state = 'ready';

  // The lists read no count: this page has, so they need not say any more that it may still run,
  // now or after a reload.
  const countOut = src?.stage === 'mandate' && src.secretCount?.count === 'out';
  useEffect(() => {
    if (!initiativeId || !countOut) return;
    dispatch(setInitiativeCounted(initiativeId));
    noteCountSeen(initiativeId);
  }, [initiativeId, countOut, dispatch]);

  const voteTied = record?.outcome === 'tied';
  const tiedWith = useMemo(() => (record?.outcome === 'tied' ? record.tied.map((s) => s.text).filter(Boolean) : []), [record]);

  return {
    secretClosed: secret && src?.stage === 'mandate',
    missedBallot: src?.secretCount?.missed === true,
    mandate,
    state,
    record,
    verifiedVoters,
    winner,
    winnerCause,
    count,
    oldTarget,
    tookPart,
    comments: src?.comments ?? null,
    properties: src?.properties ?? NO_PROPERTIES,
    credits: src?.credits ?? null,
    details: own,
    communityName,
    voteTied,
    tiedWith,
    readerVoted: votedAmong(src?.allocations ?? null, publicKey ?? undefined, !!src?.secretCount || secret),
    error: failed,
    refresh,
  };
}

/**
 * The mandate's own address, to share and to quote: by community and issue only, never the
 * key that rides in an issue page's path. Short (`/r#…`, utils/shortLink.ts) where the ids fit; a
 * demo result's is the full address with `?demo=true`.
 */
export function mandateLink(communityId: string, issueId: string, demo = false): string {
  if (demo) return `${siteBase()}/mandate/${communityId}/${issueId}?demo=true`;
  return shortLink('result', encodeResult({ community: communityId, issue: issueId })) ?? `${siteBase()}/mandate/${communityId}/${issueId}`;
}

/**
 * What the record's sentences need in the reader's language: the community, the date format, and
 * names for the people the record may name (the issue's movers and the winning writer, never a voter).
 */
export function useMandateWords(data: UseMandateResult, issueId: string, communityId: string): RecordWords {
  const { t, locale } = useI18n();
  const { record, winner, details } = data;
  // A short issue's dates name its own steps: Solutions for `discussion`, and the Result.
  const short = isShortIssue(data.properties);
  const fmt = useMemo(() => {
    const format = pathwayFormat(locale, (s) => t(`stage.${s}`));
    return short ? shortFormat(format, t) : format;
  }, [locale, t, short]);
  const ids = useMemo(
    () => [
      ...(record?.moves ?? []).map((e) => e.by),
      ...(record?.closeChanges ?? []).map((c) => c.by),
      winner?.author ?? '',
      details?.author ?? '',
    ].filter(Boolean),
    [record, winner, details],
  );
  const personName = usePersonNames(ids, communityId);
  const fullDay = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, { day: 'numeric', month: 'long', year: 'numeric' });
    return (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : format.format(new Date(iso)));
  }, [locale]);
  return useMemo<RecordWords>(() => ({
    community: data.communityName || t('pathway.mandate.theCommunity', 'the community'),
    title: details?.title || data.mandate.title,
    link: mandateLink(communityId, issueId, isDemoDataMode()),
    fmt,
    fullDay,
    name: (id: string) => personName(id, { midSentence: true }),
  }), [data.communityName, data.mandate.title, details, communityId, issueId, fmt, fullDay, personName, t]);
}
