import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, FileText, MessagesSquare, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { Banner } from '../../shared';
import { Countdown, FlagStrip, LoadState, Person, Section, useLoad, whenText } from '../shared';
import ResearchChoiceCard from '../reflect/ResearchChoiceCard';
import { useI18n } from '../../../i18n';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useAppSelector } from '../../../store/hooks';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listComments, listDrafts, listMembers, paths, rules } from '../../../services/pilot';
import BallotPaper from './BallotPaper';
import LiveMoments from './LiveMoments';
import NextStep from './NextStep';
import { added, countsBefore, keepCounts, type Counts } from './lastVisit';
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

  // The layout reads the round again each minute: the lists follow it. What is
  // on the page stays there meanwhile, which other `deps` would not do.
  const readRound = useRef(round);
  const readLists = useEffectEvent(() => {
    members.reload();
    drafts.reload();
    comments.reload();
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
  };
  const [before] = useState(() => countsBefore(ref, me, demo, Date.now()));
  const { drafts: draftCount, comments: commentCount, members: memberCount } = counts;
  useEffect(() => {
    if (draftCount === null && commentCount === null && memberCount === null) return;
    keepCounts(ref, me, demo, before, { drafts: draftCount, comments: commentCount, members: memberCount });
  }, [ref, me, demo, before, draftCount, commentCount, memberCount]);

  const newDrafts = added(before?.drafts, counts.drafts);
  const newComments = added(before?.comments, counts.comments);
  const newMembers = added(before?.members, counts.members);
  const allRead = !!drafts.data && !!comments.data && !!members.data;

  const noPaper = !!members.data && !members.data.find((m) => rules.sameAgent(m.agent, me))?.hasPaper;

  const n = settings.minCosigners;
  const joinOpen = phase === 'writing' && now < Date.parse(settings.joinBy);
  const voteAhead = now < Date.parse(settings.voteCloses) && phase !== 'counting' && phase !== 'result';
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

      <NextStep me={me} demo={demo} now={now} drafts={drafts} newDrafts={newDrafts} noPaper={noPaper} />

      <BallotPaper me={me} members={members} />

      {before && allRead && (
        <Section title={t('pilot.home.changed.title', 'Since your last visit')}>
          {newDrafts + newComments + newMembers === 0 ? (
            <p className={styles.quiet}>{t('pilot.home.changed.none', 'Nothing new so far.')}</p>
          ) : (
            <ul className={styles.changes}>
              {newDrafts > 0 && (
                <li><Link to={paths.roundPath(ref, 'write')}>{newDrafts === 1 ? t('pilot.home.changed.draft', '1 new draft') : t('pilot.home.changed.drafts', '{n} new drafts', { n: newDrafts })}</Link></li>
              )}
              {newComments > 0 && (
                <li><Link to={paths.roundPath(ref, 'talk')}>{newComments === 1 ? t('pilot.home.changed.comment', '1 new comment') : t('pilot.home.changed.comments', '{n} new comments', { n: newComments })}</Link></li>
              )}
              {newMembers > 0 && (
                <li><span>{newMembers === 1 ? t('pilot.home.changed.member', '1 new member') : t('pilot.home.changed.members', '{n} new members', { n: newMembers })}</span></li>
              )}
            </ul>
          )}
        </Section>
      )}

      <Section title={t('pilot.home.dates.title', 'Dates')}>
        <ul className={styles.rows}>
          <li className={styles.row}>
            <h3 className={styles.rowTitle}>{t('pilot.home.dates.join', 'Join and write by')}</h3>
            <p className={styles.rowMeta}>
              {whenText(settings.joinBy, locale)}
              {joinOpen && <>{', '}<Countdown to={settings.joinBy} /></>}
            </p>
            {joinOpen && <p className={styles.rowMeta}>{t('pilot.home.dates.late', 'Anyone who joins later cannot vote.')}</p>}
          </li>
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

      <ResearchChoiceCard compact />

      <nav className={styles.links} aria-label={t('pilot.home.links', 'Pages of this round')}>
        <PageLink to={paths.roundPath(ref, 'write')} icon={FileText} label={t('pilot.home.link.drafts', 'Drafts')} count={current?.length} />
        <PageLink to={paths.roundPath(ref, 'talk')} icon={MessagesSquare} label={t('pilot.home.link.talk', 'Discussion')} count={comments.data?.length} />
        {isOrganizer && <PageLink to={organizePath} icon={SlidersHorizontal} label={t('pilot.home.link.organize', 'Organize the round')} />}
      </nav>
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
