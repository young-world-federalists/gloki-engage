import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '../../shared';
import { Countdown, LoadState, useLoad, type Loaded } from '../shared';
import { fromIcon } from '../join/fromIcon';
import PublishedAs from '../reflect/PublishedAs';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listCredits, paths, rules, unsentChoices, type Draft } from '../../../services/pilot';
import { hasSeenResult, noteSeenResult } from './lastVisit';
import { unreadDrafts } from './news';
import { boxesSaidClosed } from '../vote/visit';
import styles from './RoundHome.module.scss';

interface NextStepProps {
  me: string;
  demo: boolean;
  now: number;
  drafts: Loaded<Draft[]>;
  /** The drafts this person has opened on this device. */
  opened: ReadonlySet<number>;
  onOpenDraft: (id: number) => void;
  /** The member list is read and this person holds no ballot paper. */
  noPaper: boolean;
}

/** How long to wait for the two polls before offering the ballot page without them. */
const POLLS_MS = 5000;

interface CardProps {
  title: string;
  children?: React.ReactNode;
  /** The one button. */
  label: string;
  section: Parameters<typeof paths.roundPath>[1];
  /** Nothing is asked of the person now: the button is a quiet one. */
  waiting?: boolean;
  onGo?: () => void;
  /** A quiet second way on. */
  second?: { label: string; section: Parameters<typeof paths.roundPath>[1] };
}

/** Tells a screen reader that the step has changed while the page stayed open. */
const Say = createContext<(title: string) => void>(() => {});

const StepCard: React.FC<CardProps> = ({ title, children, label, section, waiting, onGo, second }) => {
  const t = useT();
  const id = useId();
  const navigate = useNavigate();
  const { ref } = useRound();
  const say = useContext(Say);
  useEffect(() => say(title), [say, title]);
  return (
    <Card as="section" className={styles.next} aria-labelledby={id}>
      {/* Said, not shown: a label over the title would be a kicker; the card and its button say it. */}
      <p className={styles.srOnly}>
        {waiting ? t('pilot.home.next.waiting', 'Nothing to do right now') : t('pilot.home.next.label', 'Your next step')}
      </p>
      <h2 id={id} className={styles.nextTitle}>{title}</h2>
      {children && <div className={styles.nextBody}>{children}</div>}
      <Button fullWidth size="lg" variant={waiting ? 'secondary' : 'primary'} onClick={() => { onGo?.(); navigate(paths.roundPath(ref, section)); }}>
        {label}
      </Button>
      {second && (
        <Button fullWidth variant="ghost" onClick={() => navigate(paths.roundPath(ref, second.section))}>{second.label}</Button>
      )}
    </Card>
  );
};

/** The one thing to do now, from the round's phase and what this person has done. */
const NextStep: React.FC<NextStepProps> = (props) => {
  // The page itself says the title it opens with; only a later one is news.
  const shown = useRef<string | null>(null);
  const [news, setNews] = useState('');
  const say = useCallback((title: string) => {
    if (shown.current !== null && shown.current !== title) setNews(title);
    shown.current = title;
  }, []);
  return (
    <Say.Provider value={say}>
      <div>
        <p className={styles.srOnly} role="status">{news}</p>
        <Step {...props} />
      </div>
    </Say.Provider>
  );
};

const Step: React.FC<NextStepProps> = (props) => {
  const { phase } = useRound();
  if (phase === 'writing') return <WritingStep {...props} />;
  if (phase === 'voting') return <VotingStep me={props.me} demo={props.demo} noPaper={props.noPaper} />;
  if (phase === 'counting') return <CountingStep />;
  return <ResultStep me={props.me} demo={props.demo} />;
};

const WritingStep: React.FC<NextStepProps> = ({ me, now, drafts, opened, onOpenDraft }) => {
  const t = useT();
  const { round, isOrganizer } = useRound();

  if (now >= Date.parse(round.settings.joinBy)) {
    return isOrganizer ? (
      <StepCard title={t('pilot.home.next.openVote.title', 'Open the vote')} label={t('pilot.home.next.openVote.go', 'Go to the organizer’s page')} section="organize">
        <p>{t('pilot.home.next.openVote.body', 'Writing has ended. Everyone is waiting for you to open the ballots.')}</p>
      </StepCard>
    ) : (
      <StepCard waiting title={t('pilot.home.next.soon.title', 'Voting opens soon')} label={t('pilot.home.next.soon.go', 'Read the drafts')} section="write">
        <p>{t('pilot.home.next.soon.body', 'Writing has ended. Read the drafts again while the organizer opens the ballots.')}</p>
      </StepCard>
    );
  }

  return (
    <LoadState state={drafts} message={t('pilot.home.next.loading', 'Looking at the drafts…')}>
      {(all: Draft[]) => <WritingChoice me={me} all={all} opened={opened} onOpenDraft={onOpenDraft} />}
    </LoadState>
  );
};

const WritingChoice: React.FC<Pick<NextStepProps, 'me' | 'opened' | 'onOpenDraft'> & { all: Draft[] }> = ({ me, all, opened, onOpenDraft }) => {
  const t = useT();
  const { round: { settings } } = useRound();
  const mine = rules.draftsOf(all, me);
  const others = rules.currentDrafts(all).filter((d) => !rules.sameAgent(d.author, me));
  const lonely = mine.find((d) => !rules.reachesBallot(d, settings));

  if (lonely) {
    const missing = settings.minCosigners - rules.cosignersBesidesAuthor(lonely);
    return (
      <StepCard
        title={missing === 1
          ? t('pilot.home.next.lonely.title', 'Find a co-signer for your draft')
          : t('pilot.home.next.lonely.titleMany', 'Find {n} co-signers for your draft', { n: missing })}
        label={t('pilot.home.next.lonely.go', 'Open my draft')}
        section={`draft/${lonely.id}`}
      >
        <p>{t('pilot.home.next.lonely.body', '“{title}” is not on the ballot yet. Ask someone in the group to read it and co-sign.', { title: lonely.title })}</p>
      </StepCard>
    );
  }
  if (mine.length === 0 && others.length === 0) {
    return (
      <StepCard title={t('pilot.home.next.start.title', 'Write a draft')} label={t('pilot.home.next.write.go', 'Write my draft')} section="draft/new">
        <p>{t('pilot.home.next.start.body', 'There are no drafts yet. A few rough sentences are enough to get the group going, and you can revise them later.')}</p>
      </StepCard>
    );
  }
  const unread = unreadDrafts(all, me, opened);
  if (unread.length > 0) {
    const [next] = unread;
    return (
      <StepCard
        title={t('pilot.home.next.read.title', 'Read the drafts and co-sign')}
        label={t('pilot.home.next.read.next', 'Read the next draft')}
        section={`draft/${next.id}`}
        onGo={() => onOpenDraft(next.id)}
        second={mine.length === 0 ? { label: t('pilot.home.next.write.go', 'Write my draft'), section: 'draft/new' } : undefined}
      >
        <p>
          {unread.length === 1
            ? t('pilot.home.next.read.unreadOne', 'There is one you have not opened yet.')
            : t('pilot.home.next.read.unread', 'There are {n} you have not opened yet.', { n: unread.length })}
          {' '}
          {t('pilot.home.next.read.body', 'Co-sign each one you want to see on the ballot.')}
        </p>
        <p>{t('pilot.home.next.read.which', 'Next: “{title}”', { title: next.title })}</p>
      </StepCard>
    );
  }
  if (mine.length === 0) {
    return (
      <StepCard title={t('pilot.home.next.write.title', 'Write your own draft')} label={t('pilot.home.next.write.go', 'Write my draft')} section="draft/new">
        <p>{t('pilot.home.next.write.body', 'You have opened every draft. Is something still missing? Put it in a draft of your own.')}</p>
      </StepCard>
    );
  }
  return (
    <StepCard
      waiting
      title={t('pilot.home.next.ready.title', 'Your draft is ready for the ballot')}
      label={t('pilot.home.next.ready.go', 'Open the discussion')}
      section="talk"
    >
      <p>{t('pilot.home.next.ready.body', 'It has the co-signers it needs. See what the others are saying.')}</p>
    </StepCard>
  );
};

const VotingStep: React.FC<Pick<NextStepProps, 'me' | 'demo' | 'noPaper'>> = ({ me, demo, noPaper }) => {
  const t = useT();
  const { ref, round, ballots, reload, reloadBallots } = useRound();
  const closes = ballots?.approval?.closesAt ?? round.settings.voteCloses;
  const sent = [ballots?.approval, ballots?.quadratic].filter((p) => p?.myReceipt).length;
  const unsent = unsentChoices(ref);
  const recheck = () => { void reload(); void reloadBallots(); };

  // Someone who has voted is not told "Vote now" while the polls are still being read.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), POLLS_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!ballots && !waited) {
    return (
      <div className={styles.reading} role="status">
        <span className="loading-spinner-small" aria-hidden />
        <span>{t('pilot.home.next.polls', 'Looking at the ballots…')}</span>
      </div>
    );
  }

  if (ballots?.status === 'unusable') {
    return (
      <StepCard title={t('pilot.home.next.unusable.title', 'Please wait before you vote')} label={t('pilot.home.next.unusable.go', 'See what is wrong')} section="vote">
        <p>{t('pilot.home.next.unusable.body', 'This device cannot confirm the ballot of this round. Tell the organizer, and do not vote for now.')}</p>
      </StepCard>
    );
  }
  const waits = !!(unsent.approval || unsent.quadratic);
  // The boxes take it no more, though this page still reads the vote as open. Like SentStep, this card reads and offers nothing of its own.
  const tooLate = waits && boxesSaidClosed(demo, me, ref.round);
  if (tooLate && sent === 0) {
    return (
      <StepCard waiting title={t('pilot.vote.closed.title', 'Voting has closed')} label={t('pilot.home.next.ready.go', 'Open the discussion')} section="talk">
        <p>{t('pilot.vote.closed.begun', 'What you had chosen here did not arrive in time, as far as this device knows, so it is not counted.')}</p>
        <p><Countdown to={closes} prefix={t('pilot.home.opens', 'The result opens')} onDone={recheck} className={styles.strong} /></p>
      </StepCard>
    );
  }
  if (waits && !tooLate) {
    return (
      <StepCard title={t('pilot.home.next.unsent.title', 'Finish sending your vote')} label={t('pilot.home.next.unsent.go', 'Send again')} section="vote">
        <p>{t('pilot.home.next.unsent.body', 'A ballot you made did not reach the ballot box. It is still on this device.')}</p>
        <p><Countdown to={closes} prefix={t('pilot.home.closes', 'Voting closes')} onDone={recheck} className={styles.strong} /></p>
      </StepCard>
    );
  }
  if (sent > 0) return <SentStep both={sent === 2} closes={closes} onClosed={recheck} />;
  if (ballots?.onRoll === false || (noPaper && ballots?.onRoll !== true)) {
    const iconWords = fromIcon(t);
    return (
      <StepCard waiting title={t('pilot.home.next.offRoll.title', 'You cannot vote from here')} label={t('pilot.home.next.soon.go', 'Read the drafts')} section="write">
        <p>{t('pilot.home.next.offRoll.body', 'This device is not on the list for this vote. If you joined on another phone or in another browser, vote from there. People who joined after writing ended are not on the list.')}</p>
        {iconWords && <p>{iconWords}</p>}
      </StepCard>
    );
  }
  return (
    <StepCard title={t('pilot.home.next.vote.title', 'Vote now')} label={t('pilot.home.next.vote.go', 'Go to the ballots')} section="vote">
      <p><Countdown to={closes} prefix={t('pilot.home.closes', 'Voting closes')} onDone={recheck} className={styles.strong} /></p>
      <p>{t('pilot.home.next.vote.body', 'Two short ballots on the same drafts, in one sitting.')}</p>
    </StepCard>
  );
};

/**
 * After sending: nothing to do until the close. This card reads nothing and
 * offers nothing that is written to the round, because only people who voted
 * see it: a request or a signed comment from here would tell who they are.
 */
const SentStep: React.FC<{ both: boolean; closes: number | string; onClosed: () => void }> = ({ both, closes, onClosed }) => {
  const t = useT();
  return (
    <StepCard
      waiting
      title={both
        ? t('pilot.home.next.sent.title', 'Your ballots are in the box')
        : t('pilot.home.next.sent.titleOne', 'Your ballot is in the box')}
      label={t('pilot.home.next.ready.go', 'Open the discussion')}
      section="talk"
    >
      <p><Countdown to={closes} prefix={t('pilot.home.opens', 'The result opens')} onDone={onClosed} className={styles.strong} /></p>
      <p>{t('pilot.home.next.sent.after', 'Once voting has closed, you can choose how you are named on the result.')}</p>
    </StepCard>
  );
};

const CountingStep: React.FC = () => {
  const t = useT();
  return (
    <StepCard waiting title={t('pilot.home.next.counting.title', 'The result opens soon')} label={t('pilot.home.next.counting.go', 'Go to the result page')} section="result" second={{ label: t('pilot.home.next.credit.go', 'Choose my name'), section: 'thanks' }}>
      <p>{t('pilot.home.next.counting.body', 'Voting has closed and the ballots are being counted. This usually takes about a minute.')}</p>
    </StepCard>
  );
};

const ResultStep: React.FC<{ me: string; demo: boolean }> = ({ me, demo }) => {
  const t = useT();
  const { ref, round, isOrganizer } = useRound();
  const [seen] = useState(() => hasSeenResult(ref, me, demo));
  const credits = useLoad(() => listCredits(ref), [ref]);

  if (!seen) {
    return (
      <StepCard
        title={t('pilot.home.next.result.title', 'The result is open')}
        label={t('pilot.home.next.result.go', 'See the result')}
        section="result"
        onGo={() => noteSeenResult(ref, me, demo)}
      >
        <p>{t('pilot.home.next.result.body', 'See which draft was chosen, and how both ballots came out.')}</p>
      </StepCard>
    );
  }
  // The names are fixed once the record is out: nothing is left to choose.
  if (round.record) {
    return (
      <StepCard waiting title={t('pilot.home.next.done.title', 'This round is complete')} label={t('pilot.home.next.done.go', 'See the result again')} section="result">
        <PublishedAs record={round.record} />
      </StepCard>
    );
  }
  // The round is not finished for its organizer until the result is public.
  if (isOrganizer) {
    return (
      <StepCard title={t('pilot.home.next.publish.title', 'Publish the result')} label={t('pilot.home.next.openVote.go', 'Go to the organizer’s page')} section="organize" second={{ label: t('pilot.home.next.credit.go', 'Choose my name'), section: 'thanks' }}>
        <p>{t('pilot.home.next.publish.body', 'The members can see the result. The public cannot see it until you publish it. Give people a little time to choose how they are named first.')}</p>
      </StepCard>
    );
  }
  return (
    <LoadState state={credits}>
      {(all) => (all.some((c) => rules.sameAgent(c.agent, me)) ? (
        <StepCard waiting title={t('pilot.home.next.done.title', 'This round is complete')} label={t('pilot.home.next.done.go', 'See the result again')} section="result">
          <p>{t('pilot.home.next.done.body', 'You have chosen how you are named. Thank you for deciding this with {community}.', { community: round.communityName })}</p>
        </StepCard>
      ) : (
        <StepCard title={t('pilot.home.next.credit.title', 'Choose how you are named')} label={t('pilot.home.next.credit.go', 'Choose my name')} section="thanks">
          <p>{t('pilot.home.next.credit.body', 'You helped make this resolution. Say how your name appears beside it, or that it does not.')}</p>
        </StepCard>
      ))}
    </LoadState>
  );
};

export default NextStep;
