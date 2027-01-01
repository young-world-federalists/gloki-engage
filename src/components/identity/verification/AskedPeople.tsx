import React, { useState } from 'react';
import { Badge, Button, PersonFigure, EmptyState, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { requestVouch, withdrawRequest, type MemberSummary, type VerificationCtx, type VerificationState } from '../../../services/verification';
import { failureText, reportError } from '../../../services/errorText';
import { MAX_ASKS } from '../../../services/verificationRegistry';
import { mayAskAgain } from './askAgain';
import MemberList from './MemberList';
import { useProfileState } from './useProfileState';
import pages from './VerificationPages.module.scss';

interface AskedPeopleProps {
  ctx: VerificationCtx | null;
  state: VerificationState | null;
  /** The verified people this reader may see: for a person who is not verified, the ones they asked. */
  members: MemberSummary[];
  loading: boolean;
  refetch: () => Promise<void>;
  /** true draws nothing while the list is empty (the hub); false shows the empty line (the request page). */
  hideWhenEmpty?: boolean;
}

/**
 * The people a person has asked to vouch, each with where the request stands:
 * vouched, requested, or "Ask again" after a decline or an hour without an answer.
 * A person who has asked as many people as the list takes can take a request back.
 */
const AskedPeople: React.FC<AskedPeopleProps> = ({ ctx, state, members, loading, refetch, hideWhenEmpty }) => {
  const t = useT();
  const toast = useToast();
  // The request carries the person's profile: no asking again before it is known.
  const checking = useProfileState() === 'checking';
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());

  const vouchedBy = new Set((state?.approvals ?? []).map((a) => a.approver));
  const sentTo = new Map((state?.sent ?? []).map((r) => [r.approver, r]));
  const full = sentTo.size >= MAX_ASKS;

  const act = async (member: MemberSummary, what: 'ask' | 'takeBack') => {
    if (!ctx) return;
    setInFlight((prev) => new Set(prev).add(member.publicKey));
    try {
      if (what === 'takeBack') {
        await withdrawRequest(ctx, member.publicKey);
        toast.show({ tone: 'success', message: t('verification.request.takenBack', 'Your request is taken back.') });
        return;
      }
      await requestVouch(ctx, member.publicKey);
      toast.show({ tone: 'success', message: t('verification.request.sentToast', 'Request sent to {name}', { name: member.name || t('verification.approve.noName', 'Someone without a name yet') }) });
    } catch (err) {
      reportError('AskedPeople', err);
      // Plain words, never the node's own error text.
      toast.show({ tone: 'error', message: failureText(err, t, (error) => (what === 'takeBack'
        ? t('verification.request.takeBackFailed', 'Your request was not taken back. {error}', { error })
        : t('verification.ask.failed', 'Your request was not sent. {error}', { error }))) });
    } finally {
      // Offline, the re-read fails too: the row must not stay on "Requested".
      await refetch().catch(() => undefined);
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
    if (full && sent) {
      return (
        <Button size="sm" variant="secondary" loading={inFlight.has(member.publicKey)} onClick={() => void act(member, 'takeBack')}>
          {t('verification.request.takeBack', 'Take back')}
        </Button>
      );
    }
    if (inFlight.has(member.publicKey) || (sent?.status === 'pending' && !mayAskAgain(sent.at))) {
      return <Button size="sm" variant="secondary" disabled>{t('verification.request.sent', 'Requested ✓')}</Button>;
    }
    if (sent) {
      return (
        <Button size="sm" variant="secondary" onClick={() => void act(member, 'ask')}>
          {t('verification.request.askAgain', 'Ask again')}
        </Button>
      );
    }
    return <Button size="sm" onClick={() => void act(member, 'ask')}>{t('verification.request.cta', 'Request')}</Button>;
  };

  if (hideWhenEmpty && (loading || members.length === 0)) return null;

  return (
    <section aria-labelledby="verification-asked-title">
      <h2 id="verification-asked-title" className={pages.sectionTitle}>
        {t('verification.ask.listTitle', 'People you asked')}
      </h2>
      <MemberList
        members={members}
        loading={loading || checking}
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
  );
};

export default AskedPeople;
