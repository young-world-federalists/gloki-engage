import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, MessageCircle } from 'lucide-react';
import { Banner, Button, useToast } from '../../shared';
import { FlagStrip, LoadState, errorCode, errorText, isUnsure, useLoad, whenText } from '../shared';
import { downloadCalendar } from '../shared/calendarFile';
import { useI18n, useT } from '../../../i18n';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import type { AppDispatch } from '../../../store';
import { fetchContracts } from '../../../store/slices/userSlice';
import {
  invite as invites, joinRound, listMembers, membership, moments, paths, readRound, requestLink, type Invite, type RoundRef,
} from '../../../services/pilot';
import { paperText } from '../shared/paperText';
import CopyButton from './CopyButton';
import { forgetTapped } from './tapped';
import styles from './Join.module.scss';

type Step =
  | { name: 'joining' }
  /** A member has to let the person in; `link` is what they send. `closed`: their link for one person lets nobody in any more. */
  | { name: 'waiting'; link: string; closed: boolean }
  | { name: 'failed'; error: unknown }
  | { name: 'arrived' };

/** Longer than the services' own 10 seconds between two tries, so no check is wasted. */
const CHECK_MS = 12_000;
/** After this long, the page says that joining may take a while. */
const SLOW_MS = 6000;

/** Joins the round, with the key of a link for one person if there is one, and answers what to show next. Never throws. */
async function enter(ref: RoundRef, key: string, dispatch: AppDispatch): Promise<Step> {
  try {
    await joinRound(ref, key);
    invites.forgetInvite();
    forgetTapped();
    // The store lists the person's communities. A refresh that fails is made up for on the next page load.
    const refreshed = await dispatch(fetchContracts());
    if (fetchContracts.rejected.match(refreshed)) console.warn('[Pilot] the contract list was not refreshed', refreshed.payload);
    return { name: 'arrived' };
  } catch (error) {
    if (errorCode(error) !== 'not-let-in') {
      console.error('[Pilot] could not join', error);
      return { name: 'failed', error };
    }
    // The link was used, or is too old: from here on it is an ordinary invite.
    invites.forgetInviteKey();
    try {
      return { name: 'waiting', link: requestLink(ref), closed: key !== '' };
    } catch (other) {
      return { name: 'failed', error: other };
    }
  }
}

/**
 * Joins the round an invite names, as soon as it is shown (the person has tapped "Join the round"), and says
 * so until they go on to the round. `inviteKey`: the one of a link for one person, or ''.
 */
const JoinRound: React.FC<{ invite: Invite; inviteKey: string }> = ({ invite, inviteKey }) => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { server, agent, community, round } = invite;
  const ref = useMemo<RoundRef>(() => ({ server, agent, community, round }), [server, agent, community, round]);
  const [step, setStep] = useState<Step>({ name: 'joining' });
  const [attempt, setAttempt] = useState(1);
  // The key as it was when joining began. One that was refused is not tried again.
  const [firstKey] = useState(inviteKey);
  const [keyClosed, setKeyClosed] = useState(false);
  const key = keyClosed ? '' : firstKey;
  // One join at a time, also when the effect below runs twice.
  const running = useRef<Promise<Step> | null>(null);

  useEffect(() => {
    let current = true;
    running.current ??= enter(ref, key, dispatch).finally(() => { running.current = null; });
    running.current.then((next) => { if (current) setStep(next); });
    return () => { current = false; };
  }, [ref, key, dispatch, attempt]);

  // Joining first looks at what is done already, so it is also the way to check.
  const again = () => {
    // With the next attempt, so that a refused key does not start a join of its own.
    if (step.name === 'waiting') setKeyClosed(true);
    setStep({ name: 'joining' });
    setAttempt((n) => n + 1);
  };

  const leave = () => {
    invites.forgetInvite();
    forgetTapped();
    navigate('/', { replace: true });
  };

  if (step.name === 'arrived') return <Arrival roundRef={ref} />;
  if (step.name === 'waiting') return <Waiting roundRef={ref} link={step.link} closed={step.closed} inviter={invite.inviterName} onLetIn={again} />;
  if (step.name === 'failed') {
    const unsure = isUnsure(step.error);
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>{unsure ? t('pilot.join.unsure.title', 'We do not know yet if you are in') : t('pilot.join.failed.title', 'You are not in yet')}</h1>
        <Banner tone="error">
          {unsure
            ? t('pilot.join.unsure.words', 'We did not get an answer. Press “Check again”: it looks at what is already done and does only what is missing.')
            : errorText(t, step.error)}
        </Banner>
        <div className={styles.go}>
          <Button fullWidth size="lg" onClick={again}>{unsure ? t('pilot.join.unsure.check', 'Check again') : t('pilot.shared.tryAgain', 'Try again')}</Button>
          <Button fullWidth variant="ghost" onClick={leave}>{t('pilot.join.leave', 'Leave this invite')}</Button>
        </div>
      </div>
    );
  }
  return <Joining title={invite.roundTitle} />;
};

const Joining: React.FC<{ title: string }> = ({ title }) => {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className={styles.moment}>
      <h1 className={styles.title}>{t('pilot.join.joining.title', 'Taking you in')}</h1>
      {title && <p className={styles.lead} dir="auto">{title}</p>}
      <div className={styles.progress} role="status">
        <span className="loading-spinner-small" aria-hidden />
        <span>
          {slow
            ? t('pilot.join.joining.slow', 'Still working. This can take a minute, so please keep this page open.')
            : t('pilot.join.joining.body', 'Joining, and getting your ballot paper…')}
        </span>
      </div>
      <p className={styles.small}>{paperText(t)}</p>
    </div>
  );
};

interface WaitingProps {
  roundRef: RoundRef;
  link: string;
  /** They came with a link for one person that lets nobody in any more. */
  closed: boolean;
  inviter: string;
  /** Let in, or the person says so: join again. */
  onLetIn: () => void;
}

/** One member has to let the person in. Looks again while the page is visible. */
const Waiting: React.FC<WaitingProps> = ({ roundRef, link, closed, inviter, onLetIn }) => {
  const t = useT();
  const profileName = useAppSelector((s) => s.user.digitalAgentProfile?.displayName?.trim() ?? '');
  // A refresh of the store that fails empties the profile: the name stays as it was.
  const [name] = useState(profileName);
  const words = (at: string) => (name
    ? t('pilot.join.waiting.message', 'Hi, I am {name}. Please let me into the round: {link}', { name, link: at })
    : t('pilot.join.waiting.messageUnnamed', 'Hi. Please let me into the round: {link}', { link: at }));
  const [missed, setMissed] = useState(false);
  const letIn = useEffectEvent(onLetIn);

  useEffect(() => {
    let current = true;
    let asking = false;
    let last = Date.now();
    const check = async () => {
      if (asking || document.visibilityState !== 'visible' || Date.now() - last < CHECK_MS - 500) return;
      asking = true;
      last = Date.now();
      try {
        const standing = await membership(roundRef);
        if (!current) return;
        setMissed(false);
        if (standing !== 'stranger') letIn();
      } catch (error) {
        console.warn('[Pilot] could not check whether a member let this person in', error);
        if (current) setMissed(true);
      } finally {
        asking = false;
      }
    };
    const timer = window.setInterval(() => void check(), CHECK_MS);
    const seen = () => void check();
    document.addEventListener('visibilitychange', seen);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [roundRef]);

  return (
    <div className={styles.page}>
      {closed && <Banner tone="info">{t('council.f.join.closed', 'This link was already used or is too old. You can still ask to join.')}</Banner>}
      <header className={styles.head}>
        <h1 className={styles.title}>{t('pilot.join.waiting.title', 'One step left: a member lets you in')}</h1>
        <p className={styles.lead}>
          {inviter
            ? t('pilot.join.waiting.send', 'Send this message to {name}, or to your group chat. Any member can open the link in it and let you in.', { name: inviter })
            : t('pilot.join.waiting.sendUnnamed', 'Send this message to the person who invited you, or to your group chat. Any member can open the link in it and let you in.')}
        </p>
        <p className={styles.lead}>{t('pilot.join.waiting.yourself', 'The app tells nobody that you are waiting, so please send it yourself.')}</p>
      </header>
      {/* The link itself is long and nobody reads it: its host stands for it here, and the message carries it whole. */}
      <blockquote className={styles.message} dir="auto">{words(`${new URL(link).host}/…`)}</blockquote>
      <div className={styles.send}>
        <a className={styles.sendButton} href={`https://wa.me/?text=${encodeURIComponent(words(link))}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={18} aria-hidden />
          {t('pilot.join.waiting.whatsapp', 'Send on WhatsApp')}
        </a>
        <CopyButton text={words(link)}>{t('pilot.join.waiting.copy', 'Copy the message')}</CopyButton>
      </div>
      <div className={styles.progress} role="status">
        <span className="loading-spinner-small" aria-hidden />
        <span>
          {missed
            ? t('pilot.join.waiting.missed', 'The last check got no answer. This page will try again by itself.')
            : t('pilot.join.waiting.checking', 'Once a member has let you in, this page moves on by itself. Leave it open and come back to it.')}
        </span>
      </div>
      <Button variant="ghost" fullWidth onClick={onLetIn}>
        {t('pilot.join.waiting.now', 'Somebody let me in, check now')}
      </Button>
    </div>
  );
};

/** "You are in": the others, the round's dates, and the way on. It stays until the person goes. */
const Arrival: React.FC<{ roundRef: RoundRef }> = ({ roundRef }) => {
  const t = useT();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const members = useLoad(() => listMembers(roundRef), [roundRef]);
  useEffect(() => { heading.current?.focus(); }, []);

  return (
    <div className={styles.moment}>
      <div role="status">
        <h1 ref={heading} tabIndex={-1} className={`${styles.title} ${styles.target}`}>{t('pilot.join.arrived.title', 'You are in')}</h1>
        <p className={styles.lead}>{t('pilot.join.arrived.body', 'This is who you will decide with.')}</p>
      </div>
      <div className={styles.people}>{members.data && <FlagStrip people={members.data} />}</div>
      <Dates roundRef={roundRef} />
      <Button fullWidth size="lg" onClick={() => navigate(paths.roundPath(roundRef), { replace: true })}>{t('pilot.join.arrived.go', 'Go to the round')}</Button>
    </div>
  );
};

/** The round's dates as the round itself has them (an invite's may be older), and one calendar file with all of them. */
const Dates: React.FC<{ roundRef: RoundRef }> = ({ roundRef }) => {
  const { t, locale } = useI18n();
  const toast = useToast();
  const state = useLoad(() => readRound(roundRef), [roundRef]);
  const phrases = moments.PHRASES[locale];
  return (
    <section className={styles.dates} aria-labelledby="pilot-join-dates">
      <h2 id="pilot-join-dates" className={styles.datesTitle}>{t('council.f.join.dates', 'The dates')}</h2>
      <LoadState state={state}>
        {(round) => {
          const save = () => {
            const page = paths.absoluteLink(paths.roundPath(roundRef), window.location.origin, import.meta.env.BASE_URL);
            downloadCalendar(moments.icsForAll(round, page, undefined, { phrases }), 'gloki-round.ics');
            toast.show({ message: t('council.f.join.saved', 'Calendar file saved. Open it to add the dates.'), tone: 'success' });
          };
          return (
            <>
              <dl className={styles.dateList}>
                {moments.stillToCome(round, moments.datesOf(round)).map((m) => (
                  <div key={m.key} className={styles.date}>
                    <dt>{moments.momentTitle(m.key, phrases)}</dt>
                    <dd>{whenText(m.at, locale)}</dd>
                  </div>
                ))}
              </dl>
              <Button variant="secondary" fullWidth leftIcon={<CalendarPlus size={18} />} onClick={save}>
                {t('council.f.join.calendar', 'Add the dates to my calendar')}
              </Button>
            </>
          );
        }}
      </LoadState>
    </section>
  );
};

export default JoinRound;
