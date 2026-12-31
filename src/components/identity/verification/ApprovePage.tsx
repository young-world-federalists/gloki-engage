import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Check, Copy } from 'lucide-react';
import { Banner, Card, Button, EmptyState, ErrorState, LoadingState, MemberCard, PersonFigure, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { useVerification } from '../../../hooks/useVerification';
import { useRequesterSummaries, useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { respondToRequest, type VouchRequest } from '../../../services/verification';
import { freePlace as freePlaceOf, mustWait as mustWaitFor } from '../../../services/verificationRegistry';
import { inTap } from '../../../services/ibc';
import { failureText, reportError } from '../../../services/errorText';
import { nameOrNull, shortId } from './personName';
import pages from './VerificationPages.module.scss';
import styles from './ApprovePage.module.scss';

const LEAVE_MS = 300; // matches $transition-slow
const LOAD_PATIENCE_MS = 12_000;
/** The contract shows a person the newest 100 that wait on them. */
const SHOWN = 100;

/**
 * /identity/verification/approve: requests waiting on the user. A vouch is
 * written to the verification contract first; only when the node has taken it
 * does the card slide out and the page say so. If the write fails the card
 * stays and says the answer was not saved. Requests only reach verified
 * people, so an unverified user sees the explanatory empty state.
 * While fewer than four people are verified, the first vouch gives a person the
 * one verification place: until it is free the others here can be told "Not
 * now" but not vouched for. A person this member said "Not now" to can hold it,
 * on someone else's vouch: the page says so, and the steward, who alone can,
 * may free it here.
 */
const ApprovePage: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const toast = useToast();
  const { ctx, state, refetch, trust, error: loadFailed } = useVerification();
  const registry = useVerificationRegistry();
  const byKey = useRequesterSummaries();
  // All three hold a request id, so a list that is read again cannot replay them on another card.
  const [answering, setAnswering] = useState<{ id: string; approve: boolean } | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null);
  const [freeing, setFreeing] = useState(false);
  const [freeFailed, setFreeFailed] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [waitedLong, setWaitedLong] = useState(false);
  const verified = trust === 'verified';
  const pending = state?.pending ?? [];
  const candidate = registry.phase === 'sequential' ? (registry.status?.candidate ?? '') : '';
  const declinedHolder = !!candidate && (registry.status?.requests ?? []).some(
    (r) => r.requester === candidate && r.approver === registry.me?.publicKey && r.status === 'declined',
  );

  // The list should answer within a few seconds. After twelve, say so and offer a retry.
  const loaded = state !== null;
  useEffect(() => {
    if (loaded || waitedLong) return;
    const id = setTimeout(() => setWaitedLong(true), LOAD_PATIENCE_MS);
    return () => clearTimeout(id);
  }, [loaded, waitedLong]);

  const retryLoad = () => {
    setWaitedLong(false);
    void refetch().catch(() => setWaitedLong(true));
  };

  const respond = async (request: VouchRequest, approve: boolean) => {
    if (!ctx || answering) return;
    const name = nameOrNull(byKey.get(request.requester), request.requester);
    setAnswering({ id: request.id, approve });
    setFailed(null);
    try {
      await respondToRequest(ctx, request.id, approve);
    } catch (err) {
      reportError('ApprovePage.respond', err);
      setFailed({ id: request.id, text: failureText(err, t, (error) => t('verification.approve.failed', 'Your answer was not saved. {error}', { error })) });
      setAnswering(null);
      return;
    }
    // The node has the answer. Now, and only now, say so.
    if (approve) {
      setLeaving(request.id);
      toast.show({
        tone: 'success',
        message: name
          ? t('verification.approve.approvedToast', 'You vouched for {name}', { name })
          : t('verification.approve.approvedToastNoName', 'Your vouch is saved'),
      });
      await new Promise((resolve) => setTimeout(resolve, LEAVE_MS));
    }
    try {
      await refetch();
    } catch (err) {
      console.error('[Verification] could not read the list again:', err);
    }
    setLeaving(null);
    setAnswering(null);
  };

  const holderName = nameOrNull(byKey.get(candidate), candidate);
  const freePlace = async () => {
    setFreeing(true);
    setFreeFailed('');
    try {
      await freePlaceOf(candidate);
      toast.show({ tone: 'success', message: t('council.b.held.freed', 'The place is free. Someone else can be verified now.') });
    } catch (err) {
      reportError('ApprovePage.freePlace', err);
      setFreeFailed(failureText(err, t, (error) => t('council.b.held.failed', 'The place was not freed. {error}', { error })));
    } finally {
      await refetch().catch(() => undefined);
      setFreeing(false);
    }
  };

  const copyId = (key: string) => {
    // Where the browser will not copy, nothing is claimed.
    void navigator.clipboard?.writeText(key).then(
      () => {
        setCopied(key);
        setTimeout(() => setCopied((now) => (now === key ? null : now)), 2000);
      },
      () => undefined,
    );
  };

  if (state === null) {
    return (
      <div className={pages.page}>
        {registry.error || loadFailed || waitedLong ? (
          <ErrorState
            message={t('verification.approve.loadFailed', 'We could not load the requests. Nothing you did caused this.')}
            onRetry={retryLoad}
          />
        ) : (
          <LoadingState label={t('verification.approve.loading', 'Loading the requests…')} />
        )}
      </div>
    );
  }

  return (
    <div className={pages.page}>
      <div className={styles.words}>
        <p className={styles.ask}>
          {t('council.b.vouch.meaning', 'Vouch only for someone you know: you have met them, or worked with them over time. One video call with a stranger is not enough. You cannot take a vouch back.')}
        </p>
        <p className={pages.intro}>
          {t('verification.noMoney', 'Vouching only says: I know this person and they are real. There is no money and no debt.')}
        </p>
      </div>
      {declinedHolder && (
        <Card className={styles.card}>
          <p className={styles.ask}>
            {holderName
              ? t('council.b.held.body', 'You said "Not now", but {name} still holds the one verification place. Until it is free, nobody else can be verified.', { name: holderName })
              : t('council.b.held.bodyNoName', 'You said "Not now", but that person still holds the one verification place. Until it is free, nobody else can be verified.')}
          </p>
          {registry.isSteward ? (
            <>
              <p className={pages.intro}>
                {t('council.b.held.note', 'If you free the place, their requests and any vouches they have are removed. They can ask again.')}
              </p>
              {freeFailed && (
                <Banner tone="error">{freeFailed}</Banner>
              )}
              <div className={styles.actions}>
                <Button size="md" variant="secondary" loading={freeing} disabled={!!answering} onClick={() => void inTap(freePlace)}>
                  {t('council.b.held.free', 'Free the place')}
                </Button>
              </div>
            </>
          ) : (
            <p className={pages.intro}>
              {t('council.b.held.notSteward', 'Only the first person who was verified can free it. If you know them, tell them.')}
            </p>
          )}
        </Card>
      )}
      {pending.length >= SHOWN && (
        <p className={pages.intro}>
          {t('verification.approve.newest', 'This page shows the newest 100 requests. If someone you know is not here, ask them to press “Ask again” on their Get verified page.')}
        </p>
      )}
      {pending.length === 0 ? (
        <EmptyState
          icon={<PersonFigure state="notYet" size={28} />}
          title={
            verified
              ? t('verification.approve.empty', 'Nobody has asked you to vouch for them yet.')
              : t('verification.approve.emptyUnverified', "Once you are verified, people can ask you to vouch for them.")
          }
          action={
            verified ? undefined : (
              <Button size="md" onClick={() => navigate('/identity/verification')}>
                {t('gate.getVerified', 'Get verified')}
              </Button>
            )
          }
        />
      ) : (
        <ul className={clsx(pages.list, styles.list)}>
          {pending.map((request) => {
            const member = byKey.get(request.requester);
            const name = nameOrNull(member, request.requester);
            const when = formatTimeAgo(t, request.at);
            const isLeaving = leaving === request.id;
            const mine = answering?.id === request.id;
            const mustWait = mustWaitFor(registry.status, request.requester);
            return (
              <Card as="li" key={request.id} className={clsx(styles.card, isLeaving && styles.leaving)}>
                <MemberCard
                  name={name ?? t('verification.approve.noName', 'Someone without a name yet')}
                  countryCode={member?.country}
                  showPresence={false}
                  onlineLabel={t('verification.member.online', 'Online')}
                  offlineLabel={t('verification.member.offline', 'Offline')}
                  meta={when ? `${t('verification.approve.asked', 'asked you to vouch')} · ${when}` : t('verification.approve.asked', 'asked you to vouch')}
                />
                <div className={styles.idRow}>
                  <code className={styles.id}>{shortId(request.requester)}</code>
                  <button
                    type="button"
                    className={styles.copy}
                    onClick={() => copyId(request.requester)}
                    aria-label={t('verification.approve.copyId', "Copy this person's full id")}
                  >
                    {copied === request.requester ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
                  </button>
                  <span className={pages.srOnly} role="status">
                    {copied === request.requester ? t('join.askIn.copied', 'Copied') : ''}
                  </span>
                </div>
                {!name && (
                  <p className={styles.hint}>
                    {t('verification.approve.noNameHint', 'Check with the person you know before you vouch.')}
                  </p>
                )}
                {mustWait && !isLeaving && (
                  <p className={styles.hint} id={`wait-${request.requester}`}>
                    {t('verification.approve.wait', 'Someone else is being verified now. You can say yes to this person once the place is free.')}
                  </p>
                )}
                {failed?.id === request.id && (
                  <Banner tone="error">
                    {failed.text}
                  </Banner>
                )}
                <div className={styles.actions}>
                  {isLeaving ? (
                    <span className={styles.done}>
                      <Check size={18} aria-hidden />
                      {t('verification.approve.approved', 'Vouched')}
                    </span>
                  ) : (
                    <>
                      <Button
                        size="md"
                        onClick={() => void respond(request, true)}
                        loading={mine && answering?.approve}
                        // The pressed button waits (and keeps focus); only the others are off.
                        disabled={mustWait || (!!answering && !(mine && answering.approve))}
                        aria-describedby={mustWait ? `wait-${request.requester}` : undefined}
                      >
                        {t('verification.approve.approve', 'Yes, I know this person')}
                      </Button>
                      <Button
                        size="md"
                        variant="ghost"
                        onClick={() => void respond(request, false)}
                        loading={mine && !answering?.approve}
                        disabled={!!answering && !(mine && !answering.approve)}
                      >
                        {t('verification.approve.decline', 'Not now')}
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default ApprovePage;
