import React from 'react';
import { EmptyState, LoadingState, MemberCard, PersonFigure } from '../../shared';
import { useT } from '../../../i18n';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import type { Approval, MemberSummary } from '../../../services/verification';
import { nameOrNull, shortId } from './personName';
import pages from './VerificationPages.module.scss';

interface Props {
  approvals: Approval[];
  /** The people this reader may see, for names and flags. A person not among them shows as unnamed, with their short id. */
  byKey: Map<string, MemberSummary>;
  loading: boolean;
  /** true draws nothing while there are none (the hub's status card already says so). */
  hideWhenEmpty?: boolean;
}

/** Who vouched for the user, how, and when (spec §3.3 "ApprovalHistory"). */
const ApprovalHistory: React.FC<Props> = ({ approvals, byKey, loading, hideWhenEmpty }) => {
  const t = useT();
  const methodLabel = (method: Approval['method']): string => {
    switch (method) {
      case 'invitation':
        return t('verification.method.invitation', 'Invited you');
      case 'call':
        return t('verification.method.call', 'Vouched by video call');
      case 'daily':
        return t('verification.method.daily', 'Vouched in the daily session');
      default:
        return t('verification.method.direct', 'Vouched for you');
    }
  };

  if (hideWhenEmpty && !loading && approvals.length === 0) return null;

  return (
    <section aria-labelledby="verification-history-title">
      <h2 id="verification-history-title" className={pages.sectionTitle}>
        {t('verification.history.title', 'People who vouched for you')}
      </h2>
      {loading ? (
        <LoadingState label={t('common.loading', 'Loading…')} />
      ) : approvals.length === 0 ? (
        <EmptyState
          compact
          icon={<PersonFigure state="notYet" size={28} />}
          title={t('verification.history.empty', 'Nobody has vouched for you yet. Ask someone who knows you.')}
        />
      ) : (
        <ul className={pages.list}>
          {approvals.map((a) => {
            const member = byKey.get(a.approver);
            const when = formatTimeAgo(t, a.at);
            return (
              <MemberCard
                as="li"
                key={a.id}
                name={nameOrNull(member, a.approver) ?? t('verification.approve.noName', 'Someone without a name yet')}
                countryCode={member?.country}
                onlineLabel={t('verification.member.online', 'Online')}
                offlineLabel={t('verification.member.offline', 'Offline')}
                showPresence={false}
                trustState={member ? 'verified' : undefined}
                meta={[methodLabel(a.method), when, nameOrNull(member, a.approver) ? '' : shortId(a.approver)].filter(Boolean).join(' · ')}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default ApprovalHistory;
