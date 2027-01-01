import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../AppHeader';
import { Button } from '../shared';
import { useT } from '../../i18n';
import PageUnreachable from '../../pages/PageUnreachable';
import { openCommunityAt, type OpenCommunity } from '../../services/contracts/glokiEngageCommunity';
import type { ContractHost } from '../../services/ibc';
import { openJoinPath } from '../initiative/nowNext/join';
import styles from '../../pages/CommunityView.module.scss';

/**
 * Why a community's page did not open, said as far as the app knows it, each with its own way on
 * (release test of 31 Dec 2026). One sentence used to serve them all ("the link may be wrong").
 *
 * - `notHeld`: the person's node does not hold it. The address names no node, so nothing more can
 *   be known of it, unless the page was opened from an issue of an open community (`via`, router
 *   state): then that node's public copy says. A members-only community answers no visitor, so
 *   nothing of it shows; nothing is sent to it.
 * - `guest`: a join with an invitation stopped half way; opening the invitation again finishes it.
 * - `refused`: the person's node holds it, and it refuses them: a members-only community they are
 *   not let into yet (or their node is still catching up with a let-in).
 * - `unread`: the person's node holds it, but its answer did not come (a node away, a lost connection).
 */
export type NotOpenedReason =
  | { kind: 'notHeld'; via: ContractHost | null }
  | { kind: 'guest' }
  | { kind: 'refused' }
  | { kind: 'unread'; error: unknown };

const NotOpenedPage: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className={styles.page}>
    <AppHeader title={title} />
    <main id="main" tabIndex={-1} className={styles.body}>
      <div className={styles.pageNote}>{children}</div>
    </main>
  </div>
);

/** "Join with an invitation" and "Go to your communities", the way on for a person who is not in. */
const InvitationWay: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  return (
    <div className={styles.pageNoteActions}>
      <Button variant="primary" onClick={() => navigate('/identity/join')}>
        {t('community.notIn.withInvitation', 'Join with an invitation')}
      </Button>
      <Button variant="secondary" onClick={() => navigate('/identity/communities')}>
        {t('community.notFound.back', 'Go to your communities')}
      </Button>
    </div>
  );
};

/** An open community seen through a member's node: its name, and joining it there. */
const VisitorPage: React.FC<{ communityId: string; via: ContractHost; loading: React.ReactElement }> = ({ communityId, via, loading }) => {
  const t = useT();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const key = `${communityId} ${via.server} ${via.agent} ${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; community?: OpenCommunity | null; error?: unknown } | null>(null);

  // The node and agent alone: `via` is a new object on every render of the page above.
  const { server, agent } = via;
  useEffect(() => {
    let current = true;
    openCommunityAt(communityId, { server, agent }).then(
      (community) => current && setAnswer({ key, community }),
      (error: unknown) => current && setAnswer({ key, error }),
    );
    return () => {
      current = false;
    };
  }, [communityId, server, agent, key]);

  const settled = answer?.key === key ? answer : null;
  if (!settled) return loading;
  if (settled.community === undefined) return <PageUnreachable error={settled.error} onRetry={() => setAttempt((n) => n + 1)} />;
  if (settled.community === null) {
    return (
      <NotOpenedPage title={t('pathway.issue.membersOnlyTitle', 'Members only')}>
        <p>{t('community.notIn.membersOnly', 'This community is for members only. The way in is an invitation from a member: ask one to send you one.')}</p>
        <InvitationWay />
      </NotOpenedPage>
    );
  }
  const community = settled.community;
  return (
    <NotOpenedPage title={community.name || t('community.notIn.openTitle', 'An open community')}>
      {community.description && <p dir="auto">{community.description}</p>}
      <p>{t('community.notIn.open', 'This community is open to anyone. You have not joined it yet. Join to take part.')}</p>
      <div className={styles.pageNoteActions}>
        <Button variant="primary" onClick={() => navigate(openJoinPath(communityId, via, community))}>
          {community.name ? t('join.ctaNamed', 'Join {name}', { name: community.name }) : t('join.cta', 'Join community')}
        </Button>
        <Button variant="secondary" onClick={() => navigate('/identity/communities')}>
          {t('community.notFound.back', 'Go to your communities')}
        </Button>
      </div>
    </NotOpenedPage>
  );
};

/** The community's page in place of the community, when it did not open: see {@link NotOpenedReason}. */
const CommunityNotOpened: React.FC<{
  communityId: string;
  reason: NotOpenedReason;
  onRetry: () => void;
  loading: React.ReactElement;
}> = ({ communityId, reason, onRetry, loading }) => {
  const t = useT();
  const navigate = useNavigate();

  if (reason.kind === 'unread') return <PageUnreachable error={reason.error} onRetry={onRetry} />;

  if (reason.kind === 'notHeld') {
    if (reason.via) return <VisitorPage communityId={communityId} via={reason.via} loading={loading} />;
    return (
      <NotOpenedPage title={t('community.notIn.title', 'This community is not in your list')}>
        <p>{t('community.notIn.body', 'You have not joined this community, so its page does not open for you.')}</p>
        <p>{t('community.notIn.way', 'The way in is an invitation from a member. If the community is open to anyone, a link to one of its issues also lets you read it and join.')}</p>
        <InvitationWay />
      </NotOpenedPage>
    );
  }

  if (reason.kind === 'guest') {
    return (
      <NotOpenedPage title={t('community.notIn.cutTitle', 'Joining was not finished')}>
        <p>{t('community.notIn.cut', 'Joining this community stopped half way. Open your invitation again and press Join to finish.')}</p>
        <InvitationWay />
      </NotOpenedPage>
    );
  }

  return (
    <NotOpenedPage title={t('community.notIn.notLetInTitle', 'You are not let in yet')}>
      <p>{t('community.notIn.notLetIn', 'This community is for members only, and a member has to let you in. If you were let in a moment ago, try again in a minute.')}</p>
      <div className={styles.pageNoteActions}>
        <Button variant="primary" onClick={onRetry}>{t('common.retry', 'Try again')}</Button>
        <Button variant="secondary" onClick={() => navigate('/identity/communities')}>
          {t('community.notFound.back', 'Go to your communities')}
        </Button>
      </div>
    </NotOpenedPage>
  );
};

export default CommunityNotOpened;
