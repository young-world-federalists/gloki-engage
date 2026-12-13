import React, { useState } from 'react';
import { Users } from 'lucide-react';
import { Button, Badge, EmptyState, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { useVerification, useVerifiedMembers } from '../../../hooks/useVerification';
import { useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { requestVouch, type MemberSummary } from '../../../services/verification';
import MemberList from './MemberList';
import AskByLink from './AskByLink';
import SequentialVerification from './SequentialVerification';
import pages from './VerificationPages.module.scss';

/**
 * /identity/verification/request — ask verified people to vouch. The list of
 * verified people is not public, so a person names who they ask with the
 * link or code that person gave them (AskByLink); the people they asked show
 * below, each "Requested ✓" until they answer. Their vouch then shows here
 * and in the hub (both re-read the contract). While fewer than four people
 * are verified the sequential phase's page stands here instead.
 */
const RequestPage: React.FC = () => {
  const t = useT();
  const toast = useToast();
  const { ctx, state, refetch } = useVerification();
  const { members, loading } = useVerifiedMembers();
  const { phase, isVerified, me } = useVerificationRegistry();
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());

  const vouchedBy = new Set((state?.approvals ?? []).map((a) => a.approver));
  const sentTo = new Map((state?.sent ?? []).map((r) => [r.approver, r.status]));

  const handleRequest = async (member: MemberSummary) => {
    if (!ctx) return;
    setInFlight((prev) => new Set(prev).add(member.publicKey));
    try {
      await requestVouch(ctx, member.publicKey);
      toast.show({ tone: 'success', message: t('verification.request.sentToast', 'Request sent to {name}', { name: member.name }) });
    } catch (err) {
      toast.show({ tone: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      await refetch();
      setInFlight((prev) => {
        const next = new Set(prev);
        next.delete(member.publicKey);
        return next;
      });
    }
  };

  const actionFor = (member: MemberSummary): React.ReactNode => {
    if (vouchedBy.has(member.publicKey)) {
      return <Badge tone="success" size="sm">{t('verification.request.vouched', 'Vouched')}</Badge>;
    }
    const status = sentTo.get(member.publicKey);
    if (inFlight.has(member.publicKey) || status === 'pending') {
      return <Button size="sm" variant="secondary" disabled>{t('verification.request.sent', 'Requested ✓')}</Button>;
    }
    if (status === 'declined') {
      return (
        <Button size="sm" variant="secondary" onClick={() => void handleRequest(member)}>
          {t('verification.request.askAgain', 'Ask again')}
        </Button>
      );
    }
    return <Button size="sm" onClick={() => void handleRequest(member)}>{t('verification.request.cta', 'Request')}</Button>;
  };

  if (me && isVerified(me.publicKey)) {
    return (
      <div className={pages.page}>
        <p className={pages.intro}>{t('verification.ask.verified', 'You are already verified. Nothing to ask for.')}</p>
      </div>
    );
  }

  if (phase === 'sequential') {
    return (
      <div className={pages.page}>
        <SequentialVerification />
      </div>
    );
  }

  return (
    <div className={pages.page}>
      <p className={pages.intro}>
        {t('verification.request.intro', 'Members you know can confirm you\'re a real person. Each approval counts toward your four.')}
      </p>
      <AskByLink ctx={ctx} asked={[...vouchedBy, ...sentTo.keys()]} onAsked={refetch} />
      <section aria-labelledby="verification-asked-title">
        <h2 id="verification-asked-title" className={pages.sectionTitle}>
          {t('verification.ask.listTitle', 'People you asked')}
        </h2>
        <MemberList
          members={members}
          loading={loading}
          action={actionFor}
          showPresence={false}
          empty={<EmptyState compact icon={<Users size={48} aria-hidden />} title={t('verification.ask.none', 'You have not asked anyone yet.')} />}
        />
      </section>
    </div>
  );
};

export default RequestPage;
