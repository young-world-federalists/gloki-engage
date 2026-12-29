import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, FileText, MessagesSquare, SlidersHorizontal, UserPlus, type LucideIcon } from 'lucide-react';
import { Banner } from '../../shared';
import { Countdown, FlagStrip, LoadState, Person, Section, useLoad, whenText } from '../shared';
import ResearchChoiceCard from '../reflect/ResearchChoiceCard';
import { useI18n } from '../../../i18n';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useAppSelector } from '../../../store/hooks';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listComments, listDrafts, listMembers, paperPlace, paths, rules } from '../../../services/pilot';
import BallotPaper from './BallotPaper';
import Changes from './Changes';
import LiveMoments from './LiveMoments';
import NextStep from './NextStep';
import { added, countsBefore, keepCounts, type Counts } from './lastVisit';
import { answersTo, signaturesFor, toCosignAgain } from './news';
import { noteOpened, openedDrafts } from './opened';
import styles from './RoundHome.module.scss';

/** How often what depends on the time of day (a deadline that passes) is looked at again. */
const CLOCK_MS = 30_000;

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** The round's home page: who is here, one next step, what changed, the dates. */
const RoundHome: React.FC = () => {
  const { t, locale } = useI18n();
  const { ref, round, phase, isOrganizer } = useRound();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const demo = useDemoMode();
  const now = useNow();
  const asking = useSearchParams()[0].get('letIn');
  const { settings } = round;

  const members = useLoad(() => listMembers(ref), [ref]);
  const drafts = useLoad(() => listDrafts(ref), [ref]);
  const comments = useLoad(() => listComments(ref), [ref]);
  // Where the paper is matters until voting opens; after that the ballots themselves say who may vote.
  const paper = useLoad(() => (phase === 'writing' ? paperPlace(ref) : Promise.resolve(null)), [ref, phase]);
  const [opened, setOpened] = useState(() => openedDrafts(ref, me, demo));
  const openDraft = (id: number) => {
    noteOpened(ref, me, demo, id);
    setOpened((ids) => new Set(ids).add(id));
  };

  // The layout reads the round again each minute: the lists follow it. What is
  // on the page stays there meanwhile, which other `deps` would not do.
  const readRound = useRef(round);
  const readLists = useEffectEvent(() => {
    members.reload();
    drafts.reload();
    comments.reload();
    paper.reload();
  });
  useEffect(() => {
    if (readRound.current === round) return;
    readRound.current = round;
    readLists();
  }, [round]);

  const current = drafts.data ? rules.currentDrafts(drafts.data) : null;
  const counts: Counts = {
    drafts: current && current.filter((d) => !rules.sameAgent(d.author, me)).length,
    comments: comments.data ? comments.data.filter((c) => !rules.sameAgent(c.author, me)).length : null,
    members: members.data ? members.data.length : null,
    signatures: drafts.data ? signaturesFor(drafts.data, me).join(' ') : null,
    heard: comments.data ? Math.max(0, ...comments.data.map((c) => c.id)) : null,
  };
  const [before] = useState(() => countsBefore(ref, me, demo, Date.now()));
  const { drafts: draftCount, comments: commentCount, members: memberCount, signatures, heard } = counts;
  useEffect(() => {
    if (draftCount === null && commentCount === null && memberCount === null) return;
    keepCounts(ref, me, demo, before, { drafts: draftCount, comments: commentCount, members: memberCount, signatures, heard });
  }, [ref, me, demo, before, draftCount, commentCount, memberCount, signatures, heard]);

  const newDrafts = added(before?.drafts, counts.drafts);
  const newComments = added(before?.comments, counts.comments);
  const newMembers = added(before?.members, counts.members);
  const writing = phase === 'writing' && now < Date.parse(settings.joinBy);
  const again = writing && drafts.data ? toCosignAgain(drafts.data, me, opened) : [];
  const signed = (drafts.data && before?.signatures != null ? rules.draftsOf(drafts.data, me) : []).flatMap((draft) => draft.cosigners
    .filter((s) => !rules.sameAgent(s.agent, me) && !before?.signatures?.split(' ').includes(`${draft.id}:${s.agent.toLowerCase()}`))
    .map((s) => ({ draft, name: s.name })));
  const heardBefore = before?.heard;
  const answers = drafts.data && comments.data && heardBefore != null
    ? answersTo(comments.data, drafts.data, me).filter((c) => c.id > heardBefore)
    : [];
  const allRead = !!drafts.data && !!comments.data && !!members.data;

  const noPaper = !!members.data && !members.data.find((m) => rules.sameAgent(m.agent, me))?.hasPaper;

  const n = settings.minCosigners;
  const voteAhead = now < Date.parse(settings.voteCloses) && phase !== 'counting' && phase !== 'result';
  const paperHere = paper.data === 'here';
  const organizePath = paths.roundPath(ref, 'organize');

  return (
    <div className={styles.home}>
      {asking && (
        <Banner tone="info" title={t('pilot.home.asking.title', 'Someone asks to be let in')}>
          <Link className={styles.bannerLink} to={`${organizePath}?letIn=${encodeURIComponent(asking)}`}>{t('pilot.home.asking.go', 'See the request')}</Link>
        </Banner>
      )}

      <LoadState state={members} message={t('pilot.home.members.loading', 'Looking who is here…')}>
        {(people) => <FlagStrip people={people} />}
      </LoadState>

      {/* A paper that is not here can only be put right before voting opens, so it comes before the next step. */}
      {!paperHere && <BallotPaper paper={paper} />}

      <NextStep me={me} demo={demo} now={now} drafts={drafts} opened={opened} onOpenDraft={openDraft} noPaper={noPaper} />

      <nav className={styles.links} aria-label={t('pilot.home.links', 'Pages of this round')}>
        <PageLink to={paths.roundPath(ref, 'write')} icon={FileText} label={t('pilot.home.link.drafts', 'Drafts')} count={current?.length} />
        <PageLink to={paths.roundPath(ref, 'talk')} icon={MessagesSquare} label={t('pilot.home.link.talk', 'Discussion')} count={comments.data?.length} />
        {phase === 'writing' && <PageLink to={organizePath} icon={UserPlus} label={t('pilot.home.link.letIn', 'Let someone in')} />}
        {isOrganizer && <PageLink to={organizePath} icon={SlidersHorizontal} label={t('pilot.home.link.organize', 'Organize the round')} />}
      </nav>

      {((before && allRead) || again.length > 0) && (
        <Changes
          returning={!!before}
          again={again}
          signed={signed}
          answers={answers}
          drafts={newDrafts}
          comments={newComments}
          members={newMembers}
          onOpenDraft={openDraft}
        />
      )}

      {paperHere && <BallotPaper paper={paper} />}

      <ResearchChoiceCard />

      <Section title={t('pilot.home.dates.title', 'Dates')}>
        <ul className={styles.rows}>
          {!round.ballot && (
            <li className={styles.row}>
              <h3 className={styles.rowTitle}>{t('pilot.home.dates.join', 'Join and write by')}</h3>
              <p className={styles.rowMeta}>
                {whenText(settings.joinBy, locale)}
                {writing && <>{', '}<Countdown to={settings.joinBy} /></>}
              </p>
              {writing && <p className={styles.rowMeta}>{t('pilot.home.dates.late', 'Anyone who joins later cannot vote.')}</p>}
            </li>
          )}
          <li className={styles.row}>
            <h3 className={styles.rowTitle}>{t('pilot.home.closes', 'Voting closes')}</h3>
            <p className={styles.rowMeta}>
              {whenText(settings.voteCloses, locale)}
              {voteAhead && <>{', '}<Countdown to={settings.voteCloses} /></>}
            </p>
            {voteAhead && <p className={styles.rowMeta}>{t('pilot.home.dates.result', 'The result opens at the same time.')}</p>}
          </li>
        </ul>
      </Section>

      <LiveMoments now={now} />

      <Section title={t('pilot.home.about.title', 'About this round')}>
        {/* The header cuts a long question to one line; here it stands in full. */}
        <p className={styles.question} dir="auto">{round.title}</p>
        {round.brief && <p className={styles.brief} dir="auto">{round.brief}</p>}
        <p className={styles.brief}>
          {n === 0
            ? t('pilot.home.rule.none', 'Every draft goes on the ballot.')
            : n === 1
              ? t('pilot.home.rule.one', 'A draft goes on the ballot when at least one other member co-signs it.')
              : t('pilot.home.rule.many', 'A draft goes on the ballot when at least {n} other members co-sign it.', { n })}
        </p>
        <p className={styles.organizer}>
          <span>{t('pilot.home.organizer', 'Organized by')}</span>
          <Person name={round.organizerName} country={members.data?.find((m) => rules.sameAgent(m.agent, round.organizer))?.country} size="sm" />
        </p>
      </Section>
    </div>
  );
};

const PageLink: React.FC<{ to: string; icon: LucideIcon; label: string; count?: number }> = ({ to, icon: Icon, label, count }) => (
  <Link to={to} className={styles.link}>
    <Icon size={20} aria-hidden />
    <span className={styles.linkLabel}>{label}</span>
    {count !== undefined && <span className={styles.linkCount}>{count}</span>}
    <ChevronRight size={18} aria-hidden />
  </Link>
);

export default RoundHome;
