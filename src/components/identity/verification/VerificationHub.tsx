import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Inbox, ChevronRight } from 'lucide-react';
import { Card, Button, Badge, ErrorState, LoadingState, TrustBadge, VouchFigure, useToast } from '../../shared';
import { useI18n } from '../../../i18n';
import { isBeta, isPilot } from '../../../appMode';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useVerification, useVerifiedMembers } from '../../../hooks/useVerification';
import { useRequesterSummaries, useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { becomeFounder, resetCandidate } from '../../../services/verificationRegistry';
import PathwayCards from './PathwayCards';
import SequentialVerification from './SequentialVerification';
import ApprovalHistory from './ApprovalHistory';
import HowToGetVouched from './HowToGetVouched';
import AskedPeople from './AskedPeople';
import ProfileFirst from './ProfileFirst';
import { failureText, reportError } from '../../../services/errorText';
import { nameOrNull } from './personName';
import { vouchLink } from '../../../utils/vouchRequest';
import { formatDateTime } from '../../../utils/formatDateTime';
import pages from './VerificationPages.module.scss';
import styles from './VerificationHub.module.scss';

/**
 * /identity/verification: the app-wide verification hub (D8, D9). One clear
 * state for each phase, each with one picture (VouchFigure), one title and one
 * next step. What a person who is not verified sees depends on how many people
 * are verified app-wide (the verification contract, useVerificationRegistry):
 *   founder     nobody yet: wait for the project team (their button is tucked away)
 *   sequential  1 to 3 verified: ask every verified person (SequentialVerification)
 *   open        4 or more: the status card and how to get vouched for
 * The number of vouches shown is always the registry's `required`, never a fixed four.
 * Routes that exist only as a demo (invitation, call, daily) are offered in demo mode only.
 * The AppHeader owns the page h1 (IdentityView titles); headings here are h2.
 */
const VerificationHub: React.FC = () => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const { ctx, state, vouchCount, trust, refetch } = useVerification();
  const registry = useVerificationRegistry({ live: true });
  const { members, byKey, loading } = useVerifiedMembers();
  // The candidate is not verified yet, so their name comes with their request, not with the list.
  const requesters = useRequesterSummaries();
  const isDemo = useDemoMode();
  const [busy, setBusy] = useState(false);
  const verified = trust === 'verified';
  // True once this page has shown the person as not verified: if they become
  // verified while it is open, the picture draws its links once.
  const [seenUnverified, setSeenUnverified] = useState(false);
  if (registry.status && !verified && !seenUnverified) setSeenUnverified(true);
  // The founder and the sequential phase's people were not verified by four vouches.
  const myRecord = registry.status?.verified.find((v) => v.key === registry.me?.publicKey);
  const verifiedEarly = !!myRecord && myRecord.method !== 'vouches';
  // Vouches needed now, from the contract: fewer than four while the network is small.
  const required = registry.required;
  const shown = Math.min(vouchCount, required);
  // What the picture draws: the vouches held (for a verified person, the ones in their record).
  const held = verified ? (myRecord?.vouchers.length ?? required) : shown;
  const pendingCount = state?.pending.length ?? 0;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      reportError('VerificationHub', err);
      toast.show({ tone: 'error', message: failureText(err, t, (error) => t('verification.action.failed', 'That did not work. {error}', { error })) });
    } finally {
      // Offline, the re-read fails too: it must not leave the buttons locked.
      await refetch().catch(() => undefined);
      setBusy(false);
    }
  };

  // Pilot: vouching is a mark of trust and never a gate (docs/PILOT.md, decision 8). Said in every state of this page.
  const pilotNote = isPilot ? t('pilot.shared.verify.notNeeded', 'You do not need this to write or vote in a round.') : '';

  if (!registry.status) {
    return (
      <div className={pages.page}>
        {registry.error ? (
          <ErrorState
            message={t('verification.registry.error', 'We could not load your verification. This does not change your vouches. Check your connection and try again.')}
            onRetry={() => void registry.refresh()}
          />
        ) : (
          <LoadingState label={t('verification.loading', 'Checking who has vouched for you…')} />
        )}
      </div>
    );
  }

  if (!verified && registry.phase === 'founder') {
    return (
      <div className={pages.page}>
        <Card className={styles.statusCard}>
          <div className={styles.status}>
            <VouchFigure received={0} required={0} verified={false} className={`${styles.figure} ${styles.places0}`} />
            <div className={styles.statusWords}>
              <h2 className={styles.statusTitle}>{t('verification.founder.title', 'Nobody is verified on this network yet')}</h2>
              <p className={styles.statusBody}>
                {t(
                  'verification.founder.wait',
                  'The first verified person is someone from the project team. Come back once they have started. Then you can ask someone who knows you to vouch for you.',
                )}
              </p>
              {pilotNote && <p className={styles.statusBody}>{pilotNote}</p>}
            </div>
          </div>
        </Card>
        {/* The first person's button is live for anyone signed in until someone
            presses it (the contract has no lock yet). It is tucked away so a
            tester does not meet it as the page's main action. */}
        <details className={styles.team}>
          <summary>{t('verification.founder.team', 'For the project team')}</summary>
          <div className={styles.teamBody}>
            <p className={styles.statusBody}>
              {t('verification.founder.body', 'If you are the first person on this network, you can verify yourself here.')}
            </p>
            <ProfileFirst>
              <Button variant="secondary" disabled={busy || !registry.me} onClick={() => void run(() => becomeFounder(registry.me!))}>
                {t('gate.getVerified', 'Get verified')}
              </Button>
            </ProfileFirst>
          </div>
        </details>
      </div>
    );
  }

  if (!verified && registry.phase === 'sequential') {
    return (
      <div className={pages.page}>
        {pilotNote && <p className={styles.statusBody}>{pilotNote}</p>}
        <SequentialVerification />
      </div>
    );
  }

  const candidate = registry.status.candidate;
  const candidateName = candidate
    ? (nameOrNull(requesters.get(candidate), candidate) ?? t('verification.approve.noName', 'Someone without a name yet'))
    : '';

  return (
    <div className={pages.page}>
      <Card className={styles.statusCard}>
        <div className={styles.status}>
          <VouchFigure
            received={held}
            required={required}
            verified={verified}
            className={`${styles.figure} ${styles[`places${Math.min(verified ? held : required, 4)}`] ?? ''} ${verified && seenUnverified ? styles.figureJustNow : ''}`}
          />
          <div className={styles.statusWords}>
            <h2 className={styles.statusTitle}>
              {verified
                ? t('verification.hub.verifiedTitle', "You're verified")
                : t('verification.hub.progress', '{count} of {threshold} people have vouched for you', {
                    count: shown,
                    threshold: required,
                  })}
            </h2>
            <TrustBadge state={trust} vouchCount={vouchCount} size="md" />
            {/* S42 — beta wording: "people who know you", and no community or
                vote to point at. Demo wording unchanged. */}
            <p className={styles.statusBody}>
              {verified
                ? (isBeta
                    ? verifiedEarly
                      ? t('beta.verification.verifiedEarlyBody', 'You are one of the first verified people on Gloki. Others can now ask you to vouch for them.')
                      : t('beta.verification.verifiedBody', 'People who know you have vouched that you are a real person.')
                    : isPilot
                      // The first verified people were not vouched for by others.
                      ? !verifiedEarly && t('pilot.shared.verify.vouched', 'People who know you have vouched for you.')
                    : t('verification.hub.verifiedBody', 'Verified members can vote, and say if they agree with a result, in every community they join.'))
                : (isBeta
                    ? t('beta.verification.explain', 'People who know you vouch that you are a real person. That makes you verified everywhere on Gloki. No ID papers, no face scans.')
                    : t(
                        'verification.hub.explain',
                        'People who know you vouch that you are a real person. That makes you verified everywhere on Gloki. No ID papers, no face scans.',
                      ))}
              {pilotNote && ` ${pilotNote}`}
            </p>
            {verified && (
              <p className={styles.note}>
                {t('verification.meaning', 'Verified means people on Gloki have vouched that this is a real person. Nobody checked ID papers.')}
              </p>
            )}
          </div>
        </div>
        {/* The app asks for this last step once by itself; after a no, this is the way back to it. */}
        {!verified && required > 0 && vouchCount >= required && (
          <ProfileFirst>
            <Button onClick={() => void registry.complete()}>{t('verification.sequential.complete', 'Complete verification')}</Button>
          </ProfileFirst>
        )}
        {verified && (
          <div>
            {isBeta ? (
              <Button onClick={() => navigate('/forum')}>{t('beta.forum.open', 'Open the forum')}</Button>
            ) : (
              <Button onClick={() => navigate('/')}>{t('verification.hub.goHome', 'Go to home')}</Button>
            )}
          </div>
        )}
      </Card>

      {!verified && (
        <HowToGetVouched
          ctx={ctx}
          asked={[...(state?.approvals ?? []).map((a) => a.approver), ...(state?.sent ?? []).map((r) => r.approver)]}
          onAsked={refetch}
        />
      )}

      {!verified && <AskedPeople ctx={ctx} state={state} members={members} loading={loading} refetch={refetch} hideWhenEmpty />}

      {registry.isSteward && candidate && (
        <Card className={styles.statusCard}>
          <p className={styles.statusBody}>
            {t('verification.steward.candidate', '{name} is being verified now. Only one person can be verified at a time until four people are verified.', {
              name: candidateName,
            })}
          </p>
          {registry.status.candidateSince > 0 && (
            <p className={styles.statusBody}>
              {t('council.b.steward.since', '{name} has held the place since {date}.', {
                name: candidateName,
                date: formatDateTime(registry.status.candidateSince, locale),
              })}
            </p>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => void run(() => resetCandidate())}>
            {t('verification.steward.reset', 'Reset current candidate')}
          </Button>
          <p className={styles.note}>
            {t('council.b.steward.reset', "Reset frees the place and removes this person's requests. They can ask again.")}
          </p>
        </Card>
      )}

      {verified && registry.me && (
        <Card className={styles.statusCard}>
          <h2 className={styles.statusTitle}>{t('verification.ownLink.title', 'Help someone get verified')}</h2>
          <p className={styles.statusBody}>
            {t('verification.ownLink.body', 'Send this link to someone you know. They use it to ask you. You then confirm they are a real person. The list of verified people is not public.')}
          </p>
          <p className={pages.ownLink}>{vouchLink(registry.me.publicKey)}</p>
          <Button
            variant="secondary"
            onClick={() => {
              // Where the browser will not copy, the link stays on the page to copy by hand.
              const words = t('council.d.vouch.message', 'I am verified on Gloki. If we know each other and you want me to vouch that you are a real person, open this link and ask me:');
              void navigator.clipboard?.writeText(`${words}\n${vouchLink(registry.me!.publicKey)}`).then(
                () => toast.show({ tone: 'success', message: t('join.askIn.copied', 'Copied') }),
                () => undefined,
              );
            }}
          >
            {t('join.askIn.copy', 'Copy link')}
          </Button>
        </Card>
      )}

      {/* The daily session exists only as a demo: offered in demo mode only. */}
      {verified && isDemo && (
        <button type="button" className={styles.requestsRow} onClick={() => navigate('/identity/verification/daily')}>
          <CalendarClock size={20} aria-hidden />
          <span className={styles.requestsLabel}>
            {t('verification.hub.dailyVolunteer', 'Join the daily session to help verify a member')}
          </span>
          <ChevronRight size={18} aria-hidden />
        </button>
      )}

      {/* Invitations, the video call and the daily session exist only as demos
          (DemoOnlyPage routes): offered in demo mode only. */}
      {!verified && isDemo && (
        <section aria-labelledby="verification-pathways-title">
          <h2 id="verification-pathways-title" className={pages.sectionTitle}>
            {isBeta ? t('beta.verification.pathways', 'Get your first vouch') : t('verification.hub.pathways', 'Ways to get vouched for')}
          </h2>
          <PathwayCards />
        </section>
      )}

      {/* Only a verified person can vouch, so only they have requests. */}
      {verified && (
        <button type="button" className={styles.requestsRow} onClick={() => navigate('/identity/verification/approve')}>
          <Inbox size={20} aria-hidden />
          <span className={styles.requestsLabel}>{t('verification.hub.requestsLink', 'People asking you to vouch')}</span>
          {pendingCount > 0 && (
            <Badge tone="info" size="sm">
              {t('verification.hub.requestsPending', '{n} waiting', { n: pendingCount })}
            </Badge>
          )}
          <ChevronRight size={18} aria-hidden />
        </button>
      )}

      {/* The first verified person has no approvals to show, and nobody to ask. */}
      {!(verified && state?.approvals.length === 0) && (
        <ApprovalHistory approvals={state?.approvals ?? []} byKey={byKey} loading={loading || state === null} hideWhenEmpty={!verified} />
      )}
    </div>
  );
};

export default VerificationHub;
