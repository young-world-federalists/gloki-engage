import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../../shared';
import { useCountdown } from '../../../hooks/useCountdown';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import {
  listDrafts, openBallots, paths, readPublicRecord, readResult, recordMatchesBallot, rules,
  type Draft, type RecordRef, type RoundResult as Result,
} from '../../../services/pilot';
import { useAppSelector } from '../../../store/hooks';
import { noteSeenResult } from '../home/lastVisit';
import PublishedAs from '../reflect/PublishedAs';
import { ballotCheckText, CopyBox, Countdown, LoadState, Person, Section, errorText, useLoad, whenText } from '../shared';
import Compare from './Compare';
import DraftText from './DraftText';
import { decidedText, supportText, tieText, turnoutText } from './facts';
import { publicLink } from './publicLink';
import RecountLine from './RecountLine';
import styles from './Result.module.scss';

/** How long the boxes get to open the ballots before a member is offered to do it. */
const PATIENCE_MS = 3 * 60_000;

/**
 * Whether the published record is the result of the ballot this device saw:
 * `false` when it names another ballot (the record is the organizer's word),
 * `null` while unknown or when this device never saw the ballot.
 */
function useRecordIsOurs(): boolean | null {
  const { ref, round } = useRound();
  const record = round.record;
  const { data } = useLoad(async () => (record ? recordMatchesBallot(ref, await readPublicRecord(record)) : null), [ref, record]);
  return data ?? null;
}

/** Shown in place of the public link when the record names another ballot than the one voted on. */
const OtherBallot: React.FC = () => {
  const { t } = useI18n();
  return (
    <Banner tone="warning">
      {t('pilot.result.otherBallot', 'The published result names a different ballot from the one this device voted in, so its link is not shown here. The count on this page is the one from your ballot. Tell the organizer and the other members.')}
    </Banner>
  );
};

/** The result for members: the wait, the opening of the ballots, then the reveal. */
const RoundResult: React.FC = () => {
  const { t } = useI18n();
  const { ref, round, phase, ballots } = useRound();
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
            <Winner data={data} textMatches={textMatches} />
            {data.result.winner !== null && round.record && <PassOn record={round.record} drafts={data.drafts} chosenId={data.result.winner} />}
            <Section title={t('pilot.result.check.title', 'What was checked')}>
              <RecountLine roundRef={ref} />
              <p className={styles.note}>{ballotCheckText(t)}</p>
            </Section>
            <Compare
              result={data.result}
              drafts={data.drafts}
              missing={waiting
                ? t('pilot.result.missing.waiting', 'The other ballots are still being opened. Both ways of counting will stand side by side here.')
                : t('pilot.result.missing.none', 'There are no counted ballots for the other method, so there is nothing to compare.')}
            />
            {waiting && <Counting onOpened={state.reload} />}
            <Next drafts={data.drafts} />
          </>
        );
      }}
    </LoadState>
  );
};

/** The moment itself: what was chosen, by how many, its words, and the people who wrote and co-signed it. */
const Winner: React.FC<{ data: { result: Result; drafts: Draft[] }; textMatches: Record<number, boolean> }> = ({ data: { result, drafts }, textMatches }) => {
  const { t } = useI18n();
  const { ref } = useRound();
  const demo = useDemoMode();
  const me = useAppSelector((s) => s.user.publicKey);
  // The home page stops announcing the result once it was seen here.
  useEffect(() => { if (me) noteSeenResult(ref, me, demo); }, [ref, me, demo]);
  const { winner } = result;
  if (winner === null) return <Banner tone="info">{t('pilot.result.noWinner', 'No ballot was counted, so no draft was chosen.')}</Banner>;
  const chosen = drafts.find((d) => d.id === winner);
  const tie = tieText(t, result);
  const cosigners = chosen ? chosen.cosigners.filter((c) => !rules.sameAgent(c.agent, chosen.author)) : [];
  return (
    <section className={styles.reveal} aria-labelledby="pilot-result-winner">
      <h2 id="pilot-result-winner" className={styles.revealTitle}>
        <span className={styles.revealWe}>{t('pilot.result.weChose', 'Together, we chose')}</span>{' '}
        <span className={styles.headlineTitle} dir="auto">{chosen?.title || t('pilot.result.untitled', 'Draft {n}', { n: winner })}</span>
      </h2>
      {chosen && (
        <div className={styles.stack}>
          <p className={styles.line}>{t('pilot.result.by.wrote', 'Written by')} <Person name={chosen.authorName} country={chosen.country} /></p>
          {cosigners.length > 0 && (
            <div className={styles.creditGroup}>
              <p className={styles.line}>{t('pilot.result.by.cosigned', 'Co-signed by')}</p>
              <ul className={styles.people}>
                {cosigners.map((c) => <li key={c.agent}><Person name={c.name} country={c.country} /></li>)}
              </ul>
            </div>
          )}
          <p className={styles.note}>{t('pilot.result.by.membersOnly', 'Members see these names here. The public page names each person only the way they choose.')}</p>
        </div>
      )}
      <p className={styles.line}>
        {turnoutText(t, result.deciding, result.eligible)}. {supportText(t, result.deciding, winner)} {decidedText(t, result)}{tie && ` ${tie}`}
      </p>
      <DraftText label={t('pilot.result.readText', 'Read the full text')} body={chosen?.body ?? ''} matches={textMatches[winner]} />
    </section>
  );
};

/** Once it is public: a member's own words and the link, to send to anyone. */
const PassOn: React.FC<{ record: RecordRef; drafts: Draft[]; chosenId: number }> = ({ record, drafts, chosenId }) => {
  const { t } = useI18n();
  const demo = useDemoMode();
  const { round, ballots } = useRound();
  const me = useAppSelector((s) => s.user.publicKey);
  const ours = useRecordIsOurs();
  const words = rules.wroteChosen(drafts, chosenId, me) ? t('pilot.result.share.wrote', 'I helped write this:')
    : rules.knownTookPart(ballots, me, drafts) ? t('pilot.result.share.tookPart', 'I took part in this:')
      : t('pilot.result.share.read', 'Read this:');
  if (ours === false) return <OtherBallot />;
  return (
    <Section title={t('pilot.result.share.title', 'Show it to someone')}>
      <p className={styles.line}>{t('pilot.result.public.body', 'Anyone with this link can read the result and count the ballots again. They need no account.')}</p>
      <CopyBox text={`${words} ${publicLink(record, demo)}`} label={t('pilot.result.share.label', 'Message with the public link')} shareTitle={round.title} />
    </Section>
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
  // What the public record held when this page last read it. Whether this reader's own ballot is among them is not said.
  const cast = deciding?.cast ?? null;

  return (
    <Section title={t('pilot.result.before.title', 'The result opens {when}', { when: whenText(opensAt, locale) })}>
      <p className={styles.winnerTitle}>
        <Countdown to={opensAt} prefix={t('pilot.result.before.opens', 'It opens')} onDone={() => { if (ballots) void reloadBallots(); }} />
      </p>
      <p className={styles.line}>{t('pilot.result.before.hidden', 'Until then the ballots stay sealed, for the organizer too. Neither ballot box can open one alone. Only the two people who keep the boxes, acting together, could do that early.')}</p>
      {phase === 'voting' && cast !== null && (
        <p className={styles.line}>
          {cast === 1
            ? t('pilot.result.before.castOne', '1 deciding ballot is on the public record so far. Ballots can reach it later, in groups, so this number can be behind. No name is attached to a ballot.')
            : t('pilot.result.before.cast', '{n} deciding ballots are on the public record so far. Ballots can reach it later, in groups, so this number can be behind. No name is attached to a ballot.', { n: cast })}
        </p>
      )}
      {voted && <p className={styles.line}>{t('pilot.result.before.voted', 'You have voted. There is nothing more to do until the result opens.')}</p>}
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
      <p className={styles.line}>{t('pilot.result.counting.body', 'Voting has closed. Opening and counting the ballots takes about a minute.')} {t('pilot.result.counting.stay', 'The result will appear here by itself.')}</p>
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
  const ours = useRecordIsOurs();
  if (!round.record) return null;
  if (ours === false) return <OtherBallot />;
  return <CopyBox text={publicLink(round.record, demo)} label={t('pilot.result.public.label', 'Link to the public result')} shareTitle={round.title} />;
};

const Next: React.FC<{ drafts: Draft[] }> = ({ drafts }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { ref, round, ballots, isOrganizer } = useRound();
  const me = useAppSelector((s) => s.user.publicKey);
  // Everyone may choose how they are named; only who took part is told that they are an author.
  const title = rules.knownTookPart(ballots, me, drafts) ? t('pilot.result.next.title', 'You are one of the authors')
    : round.record ? t('pilot.reflect.published.title', 'How you are named')
      : t('pilot.reflect.credit.title', 'How do you want to be named?');
  return (
    <>
      <Section title={title}>
        {round.record ? <PublishedAs record={round.record} /> : (
          <p className={styles.line}>{t('pilot.result.next.body', 'The result will name the people who made it, each in the way they choose. Please choose before the public page is made.')}</p>
        )}
        <div className={styles.actions}>
          <Button variant={round.record ? 'secondary' : 'primary'} onClick={() => navigate(paths.roundPath(ref, 'thanks'))}>
            {round.record ? t('pilot.result.next.thanks', 'Go to the thank you page') : t('pilot.result.next.credit', 'Choose how you are named')}
          </Button>
        </div>
      </Section>
      {!round.record && (
        <Section title={t('pilot.result.public.title', 'The public page')}>
          <p className={styles.line}>{t('pilot.result.public.waiting', 'The organizer publishes the result on a page that anyone can open. Its link will be here.')}</p>
          {isOrganizer && (
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => navigate(paths.roundPath(ref, 'organize'))}>{t('pilot.result.public.organize', 'Go to the organizer’s page')}</Button>
            </div>
          )}
        </Section>
      )}
    </>
  );
};

export default RoundResult;
