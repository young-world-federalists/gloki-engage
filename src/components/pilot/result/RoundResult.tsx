import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../../shared';
import { useCountdown } from '../../../hooks/useCountdown';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listDrafts, openBallots, paths, readResult, rules } from '../../../services/pilot';
import PublishedAs from '../reflect/PublishedAs';
import { ballotCheckText, CopyBox, Countdown, LoadState, Section, errorText, useLoad, whenText } from '../shared';
import { publicLink } from './publicLink';
import RecountLine from './RecountLine';
import Reveal from './Reveal';
import styles from './Result.module.scss';

/** How long the boxes get to open the ballots before a member is offered to do it. */
const PATIENCE_MS = 3 * 60_000;

/** The result for members: the wait, the opening of the ballots, then the reveal. */
const RoundResult: React.FC = () => {
  const { t } = useI18n();
  const { ref, phase, ballots } = useRound();
  const closed = phase === 'counting' || phase === 'result';
  // The deciding ballots can be counted while the others are still being opened, so counting asks too.
  const state = useLoad(async () => {
    if (!closed) return null;
    const result = await readResult(ref);
    return result && { result, drafts: await listDrafts(ref) };
  }, [ref, phase, ballots?.status]);

  if (!closed) return <Before />;
  return (
    <LoadState state={state} message={t('pilot.result.loading', 'Reading the result…')}>
      {(data) => {
        if (!data) return phase === 'counting' ? <Counting onOpened={state.reload} /> : <NotReadable onRetry={state.reload} />;
        const comparison = data.result.deciding.kind === 'approval' ? ballots?.quadratic : ballots?.approval;
        const waiting = phase === 'counting' && !!comparison && !comparison.counted;
        const textMatches = Object.fromEntries((comparison?.labels ?? []).flatMap((label) => {
          const draft = data.drafts.find((d) => d.id === rules.draftIdOfLabel(label));
          return draft ? [[draft.id, rules.checkLabel(label, draft)]] : [];
        }));
        return (
          <>
            <Reveal
              result={data.result}
              drafts={data.drafts}
              textMatches={textMatches}
              heading={t('pilot.result.weChose', 'Together, we chose')}
              missing={waiting
                ? t('pilot.result.missing.waiting', 'The other ballots are still being opened. Both ways of counting will stand side by side here.')
                : t('pilot.result.missing.none', 'There are no counted ballots for the other method, so there is nothing to compare.')}
            >
              <RecountLine roundRef={ref} />
            </Reveal>
            {waiting && <Counting onOpened={state.reload} />}
            <Next />
          </>
        );
      }}
    </LoadState>
  );
};

/** Before the close: when it opens, and what a person can do until then. */
const Before: React.FC = () => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const { ref, round, ballots, phase, reloadBallots } = useRound();
  const deciding = round.settings.decides === 'approval' ? ballots?.approval : ballots?.quadratic;
  const opensAt = deciding?.closesAt ?? Date.parse(round.settings.voteCloses);
  const voted = !!deciding?.myReceipt;
  const cast = deciding?.cast ?? null;

  return (
    <Section title={t('pilot.result.before.title', 'The result opens {when}', { when: whenText(opensAt, locale) })}>
      <p className={styles.winnerTitle}>
        <Countdown to={opensAt} prefix={t('pilot.result.before.opens', 'It opens')} onDone={() => { if (ballots) void reloadBallots(); }} />
      </p>
      <p className={styles.line}>{t('pilot.result.before.hidden', 'Until then the result is hidden from everyone, the organizer too.')}</p>
      {phase === 'voting' && cast !== null && (
        <p className={styles.line}>
          {cast === 1
            ? t('pilot.result.before.castOne', '1 deciding ballot is in the box. No name is attached to it.')
            : t('pilot.result.before.cast', '{n} deciding ballots are in the box. No name is attached to a ballot.', { n: cast })}
        </p>
      )}
      {voted && <p className={styles.line}>{t('pilot.result.before.voted', 'Yours is with them. There is nothing more to do until the result opens.')}</p>}
      <p className={styles.note}>{ballotCheckText(t)}</p>
      <div className={styles.actions}>
        {phase === 'writing' && (
          <Button onClick={() => navigate(paths.roundPath(ref, 'write'))}>{t('pilot.result.before.toDrafts', 'Go to the drafts')}</Button>
        )}
        {phase === 'voting' && !voted && (
          <Button onClick={() => navigate(paths.roundPath(ref, 'vote'))}>{t('pilot.result.before.toVote', 'Go to the ballots')}</Button>
        )}
        {voted && (
          <Button variant="secondary" onClick={() => navigate(paths.roundPath(ref))}>{t('pilot.result.before.toRound', 'Back to the round')}</Button>
        )}
      </div>
    </Section>
  );
};

/** After the close, while ballots are not all open. Any member may open them if nobody has. */
const Counting: React.FC<{ onOpened: () => void }> = ({ onOpened }) => {
  const { t } = useI18n();
  const { ref, round, ballots, reloadBallots } = useRound();
  const closesAt = ballots?.approval?.closesAt ?? Date.parse(round.settings.voteCloses);
  const [seconds] = useState(() => (closesAt + PATIENCE_MS - Date.now()) / 1000);
  const { done: late } = useCountdown(seconds);
  const [busy, setBusy] = useState<'open' | 'look' | null>(null);
  const [problem, setProblem] = useState<unknown>(null);

  const run = async (what: 'open' | 'look') => {
    setBusy(what);
    setProblem(null);
    try {
      if (what === 'open') await openBallots(ref);
      await reloadBallots();
      onOpened();
    } catch (error) {
      console.error('[Pilot] could not open the ballots', error);
      setProblem(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title={t('pilot.result.counting.title', 'The ballots are being opened')}>
      <p className={styles.line}>{t('pilot.result.counting.body', 'Voting has closed. Opening and counting the ballots takes about a minute.')}</p>
      {late && <p className={styles.line}>{t('pilot.result.counting.late', 'It is taking longer than usual. Any member can open the ballots, and so can you. It changes nothing in them.')}</p>}
      {problem !== null && <Banner tone="error">{errorText(t, problem)}</Banner>}
      <div className={styles.actions}>
        {late && (
          <Button loading={busy === 'open'} disabled={busy !== null} onClick={() => void run('open')}>
            {busy === 'open' ? t('pilot.result.counting.opening', 'Opening the ballots…') : t('pilot.result.counting.open', 'Open the ballots')}
          </Button>
        )}
        <Button variant={late ? 'secondary' : 'primary'} loading={busy === 'look'} disabled={busy !== null} onClick={() => void run('look')}>
          {t('pilot.result.counting.look', 'Look again')}
        </Button>
      </div>
    </Section>
  );
};

/** The round has a result, and this device cannot count it. */
const NotReadable: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const { t } = useI18n();
  const { round, reloadBallots } = useRound();
  const retry = async () => {
    await reloadBallots();
    onRetry();
  };
  return (
    <Section title={t('pilot.result.unreadable.title', 'This device cannot read the ballots')}>
      <p className={styles.line}>
        {round.record
          ? t('pilot.result.unreadable.record', 'The round is finished. You can read the result on its public page.')
          : t('pilot.result.unreadable.body', 'The round is finished, but its ballots cannot be read here. Try again, or ask the organizer.')}
      </p>
      <PublicPage />
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => void retry()}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
      </div>
    </Section>
  );
};

/** The public page's link, once there is one. */
const PublicPage: React.FC = () => {
  const { t } = useI18n();
  const demo = useDemoMode();
  const { round } = useRound();
  if (!round.record) return null;
  return <CopyBox text={publicLink(round.record, demo)} label={t('pilot.result.public.label', 'Link to the public result')} shareTitle={round.title} />;
};

const Next: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { ref, round, isOrganizer } = useRound();
  return (
    <>
      <Section title={t('pilot.result.next.title', 'You are one of the authors')}>
        {round.record ? <PublishedAs record={round.record} /> : (
          <p className={styles.line}>{t('pilot.result.next.body', 'The result will name the people who made it, each in the way they choose. Please choose before the public page is made.')}</p>
        )}
        <div className={styles.actions}>
          <Button variant={round.record ? 'secondary' : 'primary'} onClick={() => navigate(paths.roundPath(ref, 'thanks'))}>
            {round.record ? t('pilot.result.next.thanks', 'Go to the thank you page') : t('pilot.result.next.credit', 'Choose how you are named')}
          </Button>
        </div>
      </Section>
      <Section title={t('pilot.result.public.title', 'The public page')}>
        <p className={styles.line}>
          {round.record
            ? t('pilot.result.public.body', 'Anyone with this link can read the result and count the ballots again. They need no account.')
            : t('pilot.result.public.waiting', 'The organizer publishes the result on a page that anyone can open. Its link will be here.')}
        </p>
        <PublicPage />
        {!round.record && isOrganizer && (
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => navigate(paths.roundPath(ref, 'organize'))}>{t('pilot.result.public.organize', 'Go to the organizer’s page')}</Button>
          </div>
        )}
      </Section>
    </>
  );
};

export default RoundResult;
