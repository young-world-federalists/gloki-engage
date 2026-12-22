import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { FlagStrip, errorCode, errorText, useLoad } from '../shared';
import { useT } from '../../../i18n';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import type { AppDispatch } from '../../../store';
import { fetchContracts } from '../../../store/slices/userSlice';
import {
  invite as invites, joinRound, listMembers, membership, paths, requestLink, type Invite, type RoundRef,
} from '../../../services/pilot';
import { paperText } from '../shared/paperText';
import CopyButton from './CopyButton';
import { forgetTapped } from './tapped';
import styles from './Join.module.scss';

type Step =
  | { name: 'joining' }
  /** A member has to let the person in; `link` is what they send. */
  | { name: 'waiting'; link: string }
  | { name: 'failed'; error: unknown }
  | { name: 'arrived' };

/** Longer than the services' own 10 seconds between two tries, so no check is wasted. */
const CHECK_MS = 12_000;
/** After this long, the page says that joining may take a while. */
const SLOW_MS = 6000;
/** How long the arrival stays once the others are shown. */
const ARRIVAL_MS = 4000;

/** Joins the round, and answers what to show next. Never throws. */
async function enter(ref: RoundRef, dispatch: AppDispatch): Promise<Step> {
  try {
    await joinRound(ref);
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
    try {
      return { name: 'waiting', link: requestLink(ref) };
    } catch (other) {
      return { name: 'failed', error: other };
    }
  }
}

/** Joins the round an invite names, as soon as it is shown (the person has tapped "Join the round"), and goes to the round's home. */
const JoinRound: React.FC<{ invite: Invite }> = ({ invite }) => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { server, agent, community, round } = invite;
  const ref = useMemo<RoundRef>(() => ({ server, agent, community, round }), [server, agent, community, round]);
  const [step, setStep] = useState<Step>({ name: 'joining' });
  const [attempt, setAttempt] = useState(1);
  // One join at a time, also when the effect below runs twice.
  const running = useRef<Promise<Step> | null>(null);

  useEffect(() => {
    let current = true;
    running.current ??= enter(ref, dispatch).finally(() => { running.current = null; });
    running.current.then((next) => { if (current) setStep(next); });
    return () => { current = false; };
  }, [ref, dispatch, attempt]);

  const again = () => {
    setStep({ name: 'joining' });
    setAttempt((n) => n + 1);
  };

  const leave = () => {
    invites.forgetInvite();
    forgetTapped();
    navigate('/', { replace: true });
  };

  if (step.name === 'arrived') return <Arrival roundRef={ref} />;
  if (step.name === 'waiting') return <Waiting roundRef={ref} link={step.link} inviter={invite.inviterName} onLetIn={again} />;
  if (step.name === 'failed') {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>{t('pilot.join.failed.title', 'You are not in yet')}</h1>
        <Banner tone="error">{errorText(t, step.error)}</Banner>
        <div className={styles.go}>
          <Button fullWidth size="lg" onClick={again}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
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
  inviter: string;
  /** Let in, or the person says so: join again. */
  onLetIn: () => void;
}

/** One member has to let the person in. Looks again while the page is visible. */
const Waiting: React.FC<WaitingProps> = ({ roundRef, link, inviter, onLetIn }) => {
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

/** "You are in", with the others, then the round. */
const Arrival: React.FC<{ roundRef: RoundRef }> = ({ roundRef }) => {
  const t = useT();
  const navigate = useNavigate();
  const members = useLoad(() => listMembers(roundRef), [roundRef]);
  const go = useCallback(() => navigate(paths.roundPath(roundRef), { replace: true }), [navigate, roundRef]);

  const settled = !members.loading;
  useEffect(() => {
    if (!settled) return;
    const timer = window.setTimeout(go, ARRIVAL_MS);
    return () => window.clearTimeout(timer);
  }, [settled, go]);

  return (
    <div className={styles.moment}>
      <div role="status">
        <h1 className={styles.title}>{t('pilot.join.arrived.title', 'You are in')}</h1>
        <p className={styles.lead}>{t('pilot.join.arrived.body', 'This is who you will decide with.')}</p>
      </div>
      <div className={styles.people}>{members.data && <FlagStrip people={members.data} />}</div>
      <Button fullWidth size="lg" onClick={go}>{t('pilot.join.arrived.go', 'Go to the round')}</Button>
    </div>
  );
};

export default JoinRound;
