import React, { useState } from 'react';
import { Card, Button, Badge, EmptyState, PersonFigure, VouchFigure, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { useVerification, useVerifiedMembers } from '../../../hooks/useVerification';
import { useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { requestVouch, type MemberSummary } from '../../../services/verification';
import { failureText, reportError } from '../../../services/errorText';
import MemberList from './MemberList';
import AskedPeople from './AskedPeople';
import { mayAskAgain } from './askAgain';
import HowToGetVouched, { VouchingNotes } from './HowToGetVouched';
import NeedProfileCard from './NeedProfileCard';
import ProfileFirst from './ProfileFirst';
import { useProfileState } from './useProfileState';
import pages from './VerificationPages.module.scss';
import styles from './VerificationHub.module.scss';

/**
 * The sequential phase (fewer than four people verified app-wide): one
 * candidate at a time, vouched by EVERY verified person. A person asks one
 * verified person, with the link or code that person gave them (the list is not
 * public); that first vouch makes them the candidate, who sees all of them and
 * asks each one. Anyone else sees that they must wait, and can already ask:
 * their request waits, and can be answered once the place is free. Once every
 * vouch is in, useVerificationRegistry registers the candidate on the
 * contract, which re-checks each vouch.
 */
const SequentialVerification: React.FC = () => {
  const t = useT();
  const toast = useToast();
  const { ctx, state, refetch } = useVerification();
  const registry = useVerificationRegistry();
  const { members, loading } = useVerifiedMembers();
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());
  // The people asked see a name: a person with no profile makes one before asking.
  const profile = useProfileState();
  const noProfile = profile === 'none';

  const me = registry.me?.publicKey ?? '';
  const candidate = registry.status?.candidate ?? '';
  const required = registry.required;
  const received = Math.min(registry.vouchCountOf(me), required);

  const vouchedBy = new Set((state?.approvals ?? []).map((a) => a.approver));
  const sentTo = new Map((state?.sent ?? []).map((r) => [r.approver, r]));

  if (candidate && candidate !== me) {
    return (
      <>
        <Card className={styles.statusCard}>
          <div className={styles.status}>
            <VouchFigure received={0} required={required} verified={false} className={`${styles.figure} ${styles[`places${Math.min(required, 4)}`] ?? ''}`} />
            <div className={styles.statusWords}>
              <h2 className={styles.statusTitle}>
                {t('council.b.busy.title', 'Someone else is being verified now')}
              </h2>
              <p className={styles.statusBody}>
                {t(
                  'council.b.busy.body',
                  'While fewer than four people are verified, only one person can be verified at a time. You can do everything else meanwhile. Only votes for verified members wait.',
                )}
              </p>
              <p className={styles.statusBody}>
                {t('verification.sequential.askNow', 'You can already ask someone who knows you to vouch for you. They can say yes once the place is free.')}
              </p>
            </div>
          </div>
        </Card>
        <HowToGetVouched ctx={ctx} asked={[...sentTo.keys()]} onAsked={refetch} />
        <AskedPeople ctx={ctx} state={state} members={members} loading={loading} refetch={refetch} hideWhenEmpty />
      </>
    );
  }

  const handleRequest = async (member: MemberSummary) => {
    if (!ctx) return;
    setInFlight((prev) => new Set(prev).add(member.publicKey));
    try {
      await requestVouch(ctx, member.publicKey);
      toast.show({ tone: 'success', message: t('verification.request.sentToast', 'Request sent to {name}', { name: member.name || t('verification.approve.noName', 'Someone without a name yet') }) });
      await refetch().catch(() => undefined);
    } catch (err) {
      reportError('SequentialVerification', err);
      // Plain words, never the node's own error text.
      toast.show({ tone: 'error', message: failureText(err, t, (error) => t('verification.ask.failed', 'Your request was not sent. {error}', { error })) });
      await refetch().catch(() => undefined);
    } finally {
      setInFlight((prev) => {
        const next = new Set(prev);
        next.delete(member.publicKey);
        return next;
      });
    }
  };

  const actionFor = (member: MemberSummary): React.ReactNode => {
    if (vouchedBy.has(member.publicKey)) {
      return <Badge tone="stage" size="sm">{t('verification.request.vouched', 'Vouched')}</Badge>;
    }
    const sent = sentTo.get(member.publicKey);
    if (inFlight.has(member.publicKey) || (sent?.status === 'pending' && !mayAskAgain(sent.at))) {
      return <Button size="sm" variant="secondary" disabled>{t('verification.request.sent', 'Requested ✓')}</Button>;
    }
    if (sent) {
      return (
        <Button size="sm" variant="secondary" onClick={() => void handleRequest(member)}>
          {t('verification.request.askAgain', 'Ask again')}
        </Button>
      );
    }
    return <Button size="sm" onClick={() => void handleRequest(member)}>{t('verification.sequential.ask', 'Ask')}</Button>;
  };

  const complete = required > 0 && received >= required;
  // Everyone to ask shows once one verified person has vouched; until then, only the people asked.
  const seesAll = !!registry.status && registry.status.verified.length >= registry.status.verifiedCount;

  return (
    <>
      <Card className={styles.statusCard}>
        <div className={styles.status}>
          <VouchFigure received={received} required={required} verified={false} className={`${styles.figure} ${styles[`places${Math.min(required, 4)}`] ?? ''}`} />
          <div className={styles.statusWords}>
            <h2 className={styles.statusTitle}>
              {t('verification.sequential.progress', '{count} of {threshold} verified people have vouched for you', {
                count: received,
                threshold: required,
              })}
            </h2>
            <p className={styles.statusBody}>
              {seesAll
                ? t(
                    'verification.sequential.explain',
                    'Gloki has fewer than four verified people, so everyone already verified must vouch for you. Ask each of them below.',
                  )
                : t(
                    'verification.sequential.start',
                    'Gloki has fewer than four verified people, so everyone already verified must vouch for you. Start with one of them: the others show here once that person has vouched for you.',
                  )}
            </p>
          </div>
        </div>
        {complete && (
          <ProfileFirst>
            <Button onClick={() => void registry.complete()}>
              {t('verification.sequential.complete', 'Complete verification')}
            </Button>
          </ProfileFirst>
        )}
      </Card>

      {/* Until one verified person has vouched, the way in is that person's link. After that, everyone to ask is listed. */}
      {!seesAll && <HowToGetVouched ctx={ctx} asked={[...vouchedBy, ...sentTo.keys()]} onAsked={refetch} />}

      {/* Until one verified person has vouched, the list holds only the people asked: nothing to show while it is empty. */}
      {seesAll && noProfile && !complete && <NeedProfileCard />}

      {!(seesAll && noProfile) && (seesAll || loading || members.length > 0) && (
        <section aria-labelledby="verification-sequential-title">
          <h2 id="verification-sequential-title" className={pages.sectionTitle}>
            {t('verification.sequential.listTitle', 'Verified people')}
          </h2>
          <MemberList
            members={members}
            loading={loading || profile === 'checking'}
            action={actionFor}
            showPresence={false}
            empty={
              <EmptyState
                compact
                headingLevel={3}
                icon={<PersonFigure state="notYet" size={28} />}
                title={t('verification.ask.none', 'You have not asked anyone yet.')}
              />
            }
          />
        </section>
      )}

      {seesAll && <VouchingNotes />}
    </>
  );
};

export default SequentialVerification;
