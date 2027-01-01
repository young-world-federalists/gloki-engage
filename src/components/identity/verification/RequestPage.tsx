import React from 'react';
import { useT } from '../../../i18n';
import { useVerification, useVerifiedMembers } from '../../../hooks/useVerification';
import { useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import HowToGetVouched from './HowToGetVouched';
import NotStarted from './NotStarted';
import AskedPeople from './AskedPeople';
import { useProfileState } from './useProfileState';
import SequentialVerification from './SequentialVerification';
import pages from './VerificationPages.module.scss';

/**
 * /identity/verification/request: ask verified people to vouch. The list of
 * verified people is not public, so a person names who they ask with the
 * link or code that person gave them (the how-to card holds the field); the
 * people they asked show below, each "Requested" until they answer. Their
 * vouch then shows here and in the hub (both re-read the contract). A person
 * with no profile yet is sent to make one first (the how-to card decides).
 * While nobody is verified there is nobody to ask, and the page says so. While
 * fewer than four people are, the sequential phase's page stands here instead.
 */
const RequestPage: React.FC = () => {
  const t = useT();
  const { ctx, state, refetch } = useVerification();
  const { members, loading } = useVerifiedMembers();
  const { phase, isVerified, me } = useVerificationRegistry();
  const hasProfile = useProfileState() === 'has';

  if (me && isVerified(me.publicKey)) {
    return (
      <div className={pages.page}>
        <p className={pages.intro}>{t('verification.ask.verified', 'You are already verified. Nothing to ask for.')}</p>
      </div>
    );
  }

  if (phase === 'founder') {
    return (
      <div className={pages.page}>
        <NotStarted />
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
      <HowToGetVouched
        ctx={ctx}
        asked={[...(state?.approvals ?? []).map((a) => a.approver), ...(state?.sent ?? []).map((r) => r.approver)]}
        onAsked={refetch}
      />
      <AskedPeople ctx={ctx} state={state} members={members} loading={loading} refetch={refetch} hideWhenEmpty={!hasProfile} />
    </div>
  );
};

export default RequestPage;
