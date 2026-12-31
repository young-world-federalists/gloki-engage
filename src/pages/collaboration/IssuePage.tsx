// The issue page (PLAN.md 5.2 W1-A; O1-layout 2.1 to 2.5; WAVE1.md).
//
// /initiative/:host/:agent/:communityId/:initiativeId, and /discussion, which
// is the same page landing on the Causes heading. Top to bottom on a phone:
// the app bar; the title (the only h1) with "{community} · Issue" under it;
// the byline; the problem text and its facts (countries, sources), both folded
// under "Show all" from Causes on; the five steps; the box; a notice about the
// whole issue; the step's own section; the earlier steps' rows. From a 56rem
// column: the title across, then a 616 px main column and a 320 px side column
// with the box and "About this issue". The box, the facts, the notice, the
// sections and the rows are slots that wave 2 fills (IssuePage.slots.tsx).
//
// The first screen of a phone holds the step's first item (PLAN.md section 7,
// tools/ui-check/pathway-layout.mjs): nothing goes between the box and the
// step's section that is not about the whole issue.
//
// InitiativeView decides who may read the issue and where it is kept before
// this page mounts (IssuePage.access.ts), and that it exists.
//
// A short issue (one with a timetable, docs/SHORT_PATHWAY.md) shows three steps and a
// result. Which of the two an issue is stands in its properties, so nothing of the page
// shows before they are read: never five steps first and three a moment later.
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import clsx from 'clsx';
import { Share2 } from 'lucide-react';
import AppHeader from '../../components/AppHeader';
import { Banner, Button, LoadingState } from '../../components/shared';
import LiveStatusRegion from '../../components/shared/LiveStatus';
import CountryFlag from '../../components/shared/CountryFlag';
import PersonName from '../../components/shared/PersonName';
import { useToast } from '../../components/shared/useToast';
import BallotPaperNotice from '../../components/community/BallotPaperNotice';
import PushAsk from '../../components/push/PushAsk';
import { stageLabel, stepNumberOf } from '../../components/community/stageMeta';
import IssueSteps from '../../components/initiative/IssueSteps';
import PendingDates from '../../components/initiative/PendingDates';
import { MoversLine } from '../../components/initiative/nowNext';
import { shareIssueLink } from '../../components/initiative/nowNext/shareBasics';
import { useI18n, useT } from '../../i18n';
import { useIssueBack } from '../../hooks/useIssueBack';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { useIssueMovers } from '../../hooks/useIssueMovers';
import { usePersonNames } from '../../hooks/usePersonNames';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useVoters } from '../../hooks/useVoters';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  fetchCommunityMembers,
  fetchCommunityProperties,
  fetchGlokiEngageCommunityDetails,
} from '../../store/slices/communitiesSlice';
import { HAS_PILOT_ROUTES } from '../../appMode';
import { has } from '../../features';
import { isDemoDataMode } from '../../services/dataMode';
import { roundPath } from '../../services/pilot/paths';
import type { RoundRef } from '../../services/pilot/types';
import { TEXT_EDITED_PROPERTY } from '../../services/contracts/issueText';
import { SECRET_BALLOT_PROPERTY } from '../../services/contracts/secretBallot';
import { shareMessage } from '../../services/pathway/messages';
import { closingTime, resultDueAt, votePlanFor } from '../../services/pathway/plan';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import { pathStage, shortStepNumber, timetableOf } from '../../services/pathway/shortPath';
import { formatTimeAgo } from '../../utils/formatTimeAgo';
import { shareOrCopy } from '../../utils/shareText';
import PageUnreachable from '../PageUnreachable';
import type { OpenCommunity } from '../../services/contracts/glokiEngageCommunity';
import type { CommunityVisit } from '../../components/community/visit';
import { useIssueSlots } from './IssuePage.slots';
import cs from '../Container.module.scss';
import styles from './IssuePage.module.scss';

const NO_IDS: readonly string[] = [];
/** The last arrival the issue page scrolled to the top for (see IssuePage). */
let toppedFor: string | null = null;
// The Causes section's heading (IssueSection with id "causes": its heading id is `{id}-heading`).
const CAUSES_HEADING = 'causes-heading';
// How long `/discussion` waits for the Causes section to appear.
const FIND_CAUSES_MS = 15_000;

/** "5 min ago", kept true while the page stays open; '' when the start is not known. */
const TimeAgo: React.FC<{ at: number; children: (time: string) => React.ReactNode }> = ({ at, children }) => {
  const t = useT();
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return <>{children(Number.isFinite(at) ? formatTimeAgo(t, at) : '')}</>;
};

/** "{community} · Issue", the name a link to the community; "Issue" alone while the name is not known. */
const IssueCaption: React.FC<{ name?: string; to?: string; state?: CommunityVisit }> = ({ name, to, state }) => {
  const t = useT();
  const word = t('pathway.issue.word', 'Issue');
  if (!name) return <>{word}</>;
  return (
    <>
      {to ? <Link to={to} state={state}>{name}</Link> : name}
      <span aria-hidden="true"> · </span>
      {word}
    </>
  );
};

/** The page while the issue is read: the caption, "Loading the issue…" (or the title the link carried), three card shapes. */
export const IssueLoading: React.FC<{ communityId: string; title?: string; communityName?: string }> = ({
  communityId,
  title,
  communityName,
}) => {
  const t = useT();
  const back = useIssueBack(communityId, true);
  const loading = t('pathway.issue.loading', 'Loading the issue…');
  return (
    <div className={clsx(cs.container, styles.page)}>
      <AppHeader showBack onBack={back} title={title || loading} titleSize="item" caption={<IssueCaption name={communityName} />} />
      <main id="main" tabIndex={-1} className={styles.main} aria-busy="true">
        <div className={styles.narrow}>
          <LoadingState variant="cards" count={3} label={loading} />
        </div>
      </main>
    </div>
  );
};

/** A members-only community's issue, for a person who is not its member: nothing of it is read or shown. */
export const IssueMembersOnly: React.FC<{ communityId: string }> = ({ communityId }) => {
  const t = useT();
  const navigate = useNavigate();
  const back = useIssueBack(communityId, false);
  return (
    <div className={clsx(cs.container, styles.page)}>
      <AppHeader
        showBack
        onBack={back}
        title={t('pathway.issue.membersOnlyTitle', 'Members only')}
        titleSize="item"
        caption={<IssueCaption />}
      />
      <main id="main" tabIndex={-1} className={styles.main}>
        <div className={styles.narrow}>
          <Banner
            tone="info"
            action={(
              <Button size="sm" variant="secondary" onClick={() => navigate('/identity/communities')}>
                {t('community.notFound.back', 'Go to your communities')}
              </Button>
            )}
          >
            {t('pathway.issue.membersOnlyBody', 'Only members of this community can read its issues. If you know a member, ask them to invite you.')}
          </Banner>
        </div>
      </main>
    </div>
  );
};

/** A pilot round opened at an issue's address: where it is, and none of the pathway's steps, ballots or moves. */
const IssueIsRound: React.FC<{ round: RoundRef; title: string; communityName?: string }> = ({ round, title, communityName }) => {
  const t = useT();
  const navigate = useNavigate();
  const back = useIssueBack(round.community, true);
  // Some builds have no round pages (the main site, the beta): the sentence stands alone there.
  const opens = HAS_PILOT_ROUTES && has('pilotRounds');
  return (
    <div className={clsx(cs.container, styles.page)}>
      <AppHeader showBack onBack={back} title={title} titleSize="item" titleMark="h1" caption={<IssueCaption name={communityName} />} />
      <main id="main" tabIndex={-1} className={styles.main}>
        <div className={styles.narrow}>
          <Banner
            tone="info"
            action={opens && (
              <Button size="sm" variant="secondary" onClick={() => navigate(roundPath(round))}>{t('council.f.issue.openRound', 'Open the round')}</Button>
            )}
          >
            {t('council.f.issue.isRound', 'This is a round. It runs on its own page.')}
          </Banner>
        </div>
      </main>
    </div>
  );
};

/**
 * The problem: in full at the Problem step, with its facts under it; from Causes on two lines,
 * and "Show all" / "Show less" opens the rest and the facts. The facts stay mounted while folded
 * (their reads do not wait for a tap), and print in full. A short issue's causes are named below its
 * Problem step: there a long text folds after eight lines, and its facts stay in sight.
 */
const ProblemText: React.FC<{ text: string; lines: 2 | 8 | null; facts?: React.ReactNode; hasFacts: boolean }> = ({
  text,
  lines,
  facts,
  hasFacts,
}) => {
  const t = useT();
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const clamped = lines !== null && !expanded;
  // Eight lines fold a long text alone; two fold the facts with it.
  const foldsFacts = lines === 2;

  // Whether the folded lines hide anything: "Show all" only when they do.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !clamped || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setOverflows(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [clamped, text]);

  if (!text && !facts) return null;
  const showAll = lines !== null && (expanded || overflows || (foldsFacts && hasFacts)) && (
    <button
      type="button"
      className={styles.showAll}
      aria-expanded={expanded}
      aria-controls={id}
      onClick={() => setExpanded((was) => !was)}
    >
      {expanded ? t('pathway.issue.showLess', 'Show less') : t('pathway.issue.showAll', 'Show all')}
    </button>
  );
  return (
    <div className={styles.problem}>
      <div id={id} className={styles.problemBody}>
        {text && (
          <p ref={ref} className={clsx(styles.problemText, clamped && styles.clamped, clamped && lines === 8 && styles.clampedLong)}>
            {text}
          </p>
        )}
        {!foldsFacts && showAll}
        {facts && <div className={clsx(styles.problemFacts, clamped && foldsFacts && styles.folded)}>{facts}</div>}
      </div>
      {foldsFacts && showAll}
    </div>
  );
};

interface IssuePageProps {
  issueId: string;
  communityId: string;
  /** Where the issue is kept (its creator's node and agent), as InitiativeView resolved it. */
  host: string;
  agent: string;
  /** The reader's node holds the community. */
  holdsCommunity: boolean;
  membersOnly: boolean;
  /** The community's name when the reader's node does not hold it (its public copy said). */
  communityName?: string;
  /** `/discussion`: land on the Causes heading. */
  focus?: 'causes';
  /** The title the link that led here carried (router state), shown while the issue is read. */
  titleHint?: string;
  /** An open community the reader has not joined, as its public copy showed it (IssuePage.access.ts). */
  visitor?: OpenCommunity;
}

const IssuePage: React.FC<IssuePageProps> = ({
  issueId,
  communityId,
  host,
  agent,
  holdsCommunity,
  membersOnly,
  communityName: givenName,
  focus,
  titleHint,
  visitor,
}) => {
  const { t, tn, locale } = useI18n();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const demo = isDemoDataMode();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const membersLoading = useAppSelector((s) => s.communities.membersLoading[communityId]);
  const activeCount = useAppSelector((s) => s.communities.communityActiveMembers[communityId]);
  const communityProps = useAppSelector((s) => s.communities.communityProperties[communityId]);
  const listedName = useAppSelector((s) => s.user.contracts?.find((c) => c.id === communityId)?.name);
  const profiles = useAppSelector((s) => s.communities.profiles);

  const snapshot = useIssueSnapshot(issueId, { page: true });
  // The properties say whether the issue has five steps or three: without them nothing of it shows yet.
  const ready = snapshot.loadState === 'ready' && snapshot.propertiesKnown;
  const details = snapshot.details;
  const short = useMemo(() => timetableOf(snapshot.properties), [snapshot.properties]);
  // The step to show: a short issue at the contract's `discussion` is at Solutions.
  const stage = pathStage(snapshot.shownStage, !!short);
  const { names: movers } = useIssueMovers(issueId);
  const trust = useCommunityTrust(holdsCommunity ? communityId : undefined);
  const voters = useVoters(issueId, holdsCommunity ? communityId : undefined, { want: 'rule' });
  const author = details?.author ?? '';
  const nameOf = usePersonNames(author ? [author] : NO_IDS, holdsCommunity ? communityId : undefined);
  const back = useIssueBack(communityId, holdsCommunity);
  const aboutId = useId();

  // Arriving by a link or a card starts at the top of the issue: <body> is what scrolls in
  // this app, and it kept the last page's place. Once per arrival, even if the page mounts
  // again; Back (a POP) keeps the place the browser gives.
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    if (navigationType !== NavigationType.Push || toppedFor === location.key) return;
    toppedFor = location.key;
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [navigationType, location.key]);

  // The community's name and member list, once per community, for a reader whose node holds it.
  const asked = useRef('');
  useEffect(() => {
    if (!holdsCommunity || !serverUrl || !publicKey || asked.current === communityId) return;
    asked.current = communityId;
    const args = { serverUrl, publicKey, contractId: communityId };
    if (!members && !membersLoading) void dispatch(fetchCommunityMembers(args));
    if (!communityProps) void dispatch(demo ? fetchCommunityProperties(args) : fetchGlokiEngageCommunityDetails(args));
  }, [holdsCommunity, serverUrl, publicKey, communityId, members, membersLoading, communityProps, demo, dispatch]);

  const communityName = String(givenName || communityProps?.name || listedName || '');
  // A reader who has not joined an open community reaches its page through the node that showed it
  // (CommunityView's visitor page, with a way to join); a members-only community's name is no link.
  const communityLink = holdsCommunity || visitor ? `/community/${communityId}` : undefined;
  const communityVisit: CommunityVisit | undefined = !holdsCommunity && visitor ? { via: { server: host, agent } } : undefined;
  const isMember = !holdsCommunity
    ? false
    : Array.isArray(members) && publicKey
      ? members.some((m) => m.toLowerCase() === publicKey.toLowerCase())
      : null;

  // `/discussion?add=1`: the cause composer opens once, then the address forgets it.
  const [openComposer, setOpenComposer] = useState(
    () => focus === 'causes' && new URLSearchParams(location.search).get('add') === '1',
  );
  const composerOpened = useCallback(() => {
    setOpenComposer(false);
    const params = new URLSearchParams(location.search);
    if (!params.has('add')) return;
    params.delete('add');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state });
  }, [location.search, location.pathname, location.hash, location.state, navigate]);

  const title = details?.title || t('community.untitled', 'Untitled issue');
  const share = useCallback(async () => {
    // The address names the issue's node and agent, never anything the reader wrote; short where it fits.
    const url = shareIssueLink({ server: host, agent, communityId, issueId, demo });
    const plan = votePlanFor(snapshot.properties, snapshot.liveStage);
    const at = plan.kind === 'plan' ? closingTime(plan.plan) : null;
    const about = { title, community: communityName || t('pathway.mandate.theCommunity', 'the community'), membersOnly, link: url, short: !!short };
    const message = shareMessage({
      ...about,
      kind: 'tellMembers',
      stage: snapshot.liveStage,
      close: plan.kind === 'plan' && at ? { kind: plan.plan.rules.close, date: pathwayFormat(locale).time(at) } : null,
    }, { t, tn }) ?? shareMessage({ ...about, kind: 'issue' }, { t, tn });
    const sent = await shareOrCopy(message ?? url);
    if (sent === 'copied') {
      toast.show({ message: t('council.d.issue.copied', 'The message with the link is copied.'), tone: 'success' });
    } else if (sent === 'failed') {
      toast.show({ message: t('pathway.issue.linkNotCopied', 'The link was not copied. Copy it from the address bar.'), tone: 'error' });
    }
  }, [host, agent, communityId, issueId, demo, toast, t, tn, locale, title, communityName, membersOnly, snapshot.properties, snapshot.liveStage, short]);

  const slots = useIssueSlots({
    issueId,
    communityId,
    host,
    agent,
    stage,
    short,
    snapshot,
    isMember,
    holdsCommunity,
    membersOnly,
    communityName,
    openComposer,
    composerOpened,
    trust,
    share,
  });

  // Landed here from "Start an issue": said once (visible and to a screen reader), then the
  // history entry forgets it, so going back and forth does not say it again.
  const started = (location.state as { issueStarted?: boolean } | null)?.issueStarted === true;
  const saidFor = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !started || saidFor.current === location.key) return;
    saidFor.current = location.key;
    toast.show({
      message: short
        ? t('council.p.create.startedShort', 'Your issue is posted. Members can say if it matters to them now.')
        : t('pathway.issue.started', 'Your issue is posted. Members can second it now.'),
      tone: 'success',
    });
    const { issueStarted: _said, ...rest } = location.state as Record<string, unknown>;
    void _said;
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: Object.keys(rest).length > 0 ? rest : null },
    );
  }, [ready, started, short, toast, t, location.key, location.state, location.pathname, location.search, location.hash, navigate]);

  // `/discussion` lands on the Causes heading: under the app bar, with focus. Once per arrival;
  // the section may come a moment after the page.
  const landedFor = useRef<string | null>(null);
  useEffect(() => {
    if (focus !== 'causes' || !ready || landedFor.current === location.key) return undefined;
    const land = (): boolean => {
      const heading = document.getElementById(CAUSES_HEADING);
      if (!heading) return false;
      landedFor.current = location.key;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      heading.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      // A context row's heading holds its button; a section's heading takes focus itself.
      (heading.querySelector<HTMLElement>('button') ?? heading).focus({ preventScroll: true });
      return true;
    };
    if (land()) return undefined;
    const root = document.getElementById('main') ?? document.body;
    const observer = new MutationObserver(() => {
      if (land()) observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
    const stop = window.setTimeout(() => observer.disconnect(), FIND_CAUSES_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [focus, ready, location.key]);

  const createdMs = details?.createdAt ? Date.parse(details.createdAt) : NaN;
  const country = author ? profiles[author]?.country : undefined;
  const stageName = stageLabel(stage, !!short, t);
  const shortNumber = shortStepNumber(stage);

  const memberCount = holdsCommunity && Array.isArray(members) ? members.length : null;
  // The members a short issue's rule counts, as the box and the Problem section count them.
  const activeMembers = typeof activeCount === 'number' && activeCount > 0 ? activeCount : memberCount;
  const countries = useMemo(() => {
    if (!Array.isArray(members)) return 0;
    return new Set(members.map((m) => profiles[m]?.country).filter((c): c is string => !!c)).size;
  }, [members, profiles]);

  if (snapshot.loadState === 'error' && !details) {
    return <PageUnreachable onRetry={() => void snapshot.refresh()} />;
  }
  // The issue was read without its properties (`checkedAt` says a part is missing): which steps it has is not known.
  if (snapshot.loadState === 'ready' && !snapshot.propertiesKnown && snapshot.checkedAt) {
    return <PageUnreachable onRetry={() => void snapshot.refresh()} />;
  }
  if (!ready || !details) {
    return <IssueLoading communityId={communityId} title={titleHint} communityName={communityName} />;
  }

  // A pilot round is an ordinary issue on the network, and nothing of the issue pathway applies to it.
  if (snapshot.properties.pilot_round) {
    return <IssueIsRound round={{ server: host, agent, community: communityId, round: issueId }} title={title} communityName={communityName} />;
  }

  const counts = { seconded: snapshot.tally?.up ?? null, ...slots.counts };
  // Whether the facts hold anything ("Show all" opens them even when the text fits in two lines).
  const hasFacts = details.countries.length > 0 || details.sources.length > 0 || !!snapshot.properties[TEXT_EDITED_PROPERTY];
  const [byBefore, byAfter = ''] = t('pathway.issue.startedBy', 'Started by {name}').split('{name}');

  return (
    <div className={clsx(cs.container, styles.page)}>
      <AppHeader
        showBack
        onBack={back}
        title={title}
        titleSize="item"
        titleMark="h1"
        caption={<IssueCaption name={communityName} to={communityLink} state={communityVisit} />}
      />
      <main id="main" tabIndex={-1} className={styles.main}>
        <LiveStatusRegion />
        <div className={styles.layout}>
          {author && (
            <p className={styles.byline}>
              {byBefore}
              <span className={styles.person}>
                {country && <CountryFlag code={country} size="sm" className={styles.flag} />}
                <PersonName id={author} name={nameOf(author, { midSentence: true })} />
              </span>
              {byAfter}
              <TimeAgo at={createdMs}>
                {(time) => time && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {time}
                  </>
                )}
              </TimeAgo>
            </p>
          )}
          <div className={styles.body}>
            <div className={styles.problemArea}>
              <ProblemText text={details.text} lines={stage !== 'problem' ? 2 : short ? 8 : null} facts={slots.facts} hasFacts={hasFacts} />
            </div>
            <IssueSteps
              className={styles.steps}
              stage={stage}
              movers={movers}
              voteRule={holdsCommunity && voters.status !== 'ready' ? null : voters.rule === 'verified' ? 'verified' : 'members'}
              counts={counts}
              timetable={short}
              members={activeMembers}
              endsByItself={stage === 'vote' && (resultDueAt(snapshot.properties, 'vote') !== null || !!snapshot.properties[SECRET_BALLOT_PROPERTY])}
            />
            <div className={styles.side}>
              {/* Only for its starter, in the browser that posted it, when its dates were not saved. */}
              <PendingDates key={issueId} issueId={issueId} possible={!short && snapshot.liveStage === 'problem'} onChanged={snapshot.refresh} />
              {slots.box && <div className={styles.box}>{slots.box}</div>}
              <PushAsk show={!demo && membersOnly && isMember === true && stage !== 'vote'} />
              <section className={styles.about} aria-labelledby={aboutId}>
                <h2 id={aboutId} className={styles.aboutHeading}>
                  {t('pathway.issue.about', 'About this issue')}
                </h2>
                <dl className={styles.aboutList}>
                  {communityName && (
                    <div>
                      <dt>{t('pathway.issue.aboutCommunity', 'Community')}</dt>
                      <dd>{communityLink ? <Link to={communityLink} state={communityVisit}>{communityName}</Link> : communityName}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('pathway.issue.aboutStartedBy', 'Started by')}</dt>
                    <dd>
                      <TimeAgo at={createdMs}>
                        {(time) => (time
                          ? t('pathway.issue.aboutStartedValue', '{name}, {time}', { name: nameOf(author), time })
                          : nameOf(author))}
                      </TimeAgo>
                    </dd>
                  </div>
                  {memberCount !== null && (
                    <div>
                      <dt>{t('pathway.issue.aboutMembers', 'Members')}</dt>
                      <dd>
                        {countries > 0
                          ? tn('pathway.issue.aboutMembersValue', countries, { one: '{n}, in 1 country', other: '{n}, in {c} countries' }, { n: memberCount, c: countries })
                          : memberCount}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('pathway.issue.aboutStep', 'Step')}</dt>
                    <dd>
                      {!short
                        ? t('pathway.issue.aboutStepValue', '{n} of 5, {stage}', { n: stepNumberOf(stage), stage: stageName })
                        : shortNumber
                          ? t('council.p.step.about', '{n} of 3, {stage}', { n: shortNumber, stage: stageName })
                          : stageName}
                    </dd>
                  </div>
                </dl>
                <MoversLine issueId={issueId} />
                <button type="button" className={styles.share} onClick={() => void share()}>
                  <Share2 size={18} aria-hidden="true" />
                  {t('pathway.issue.share', 'Share this issue')}
                </button>
              </section>
            </div>
            {slots.notice && <div className={styles.issueNotice}>{slots.notice}</div>}
            {slots.stage && <div className={styles.stage}>{slots.stage}</div>}
            {/* Takes the member's ballot paper if they have none. Says where it is only before the Vote step, while a new
                paper can still count: at Vote a secret ballot says it for itself, and above an open ballot the note
                read as "your vote here does not count". It is a note for later, so it stands after the step's own content. */}
            {!demo && isMember && (
              <div className={styles.notice}>
                <BallotPaperNotice communityId={communityId} isMember quiet={stage === 'vote' || stage === 'mandate'} />
              </div>
            )}
            {slots.context && <div className={styles.context}>{slots.context}</div>}
            {/* On a phone "About this issue" is not shown, so its link to share stands at the end. */}
            <button type="button" className={clsx(styles.share, styles.shareAtEnd)} onClick={() => void share()}>
              <Share2 size={18} aria-hidden="true" />
              {t('pathway.issue.share', 'Share this issue')}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default IssuePage;
