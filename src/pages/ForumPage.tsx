import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { Banner, Button, EmptyState, ErrorState, LoadingState, PersonFigure } from '../components/shared';
import { useVerificationRegistry } from '../hooks/useVerificationRegistry';
import ThreadedDiscussion from '../components/collaboration/flows/discussion/ThreadedDiscussion';
import { useT } from '../i18n';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchMemberProfile } from '../store/slices/communitiesSlice';
import { getForumContractId, getForumParticipants } from '../services/forum';
import { errorCode } from '../services/errorText';
import styles from './Container.module.scss';
import forum from './ForumPage.module.scss';

/**
 * S42 — `/forum`, the beta's second screen: one shared threaded conversation
 * for everyone in the test, mounted once on the contract the forum seam
 * returns (the network's forum, or the demo's at `?demo=true`). No communities, no stages, no vote on posts — post, reply, like.
 * Anyone signed in can post; verification gates nothing here yet.
 */
const ForumPage: React.FC = () => {
  const t = useT();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const navigate = useNavigate();
  // The shared verification snapshot (the menu reads the same one): no extra request.
  // A quiet next step for a person not yet verified; nothing while it is unknown.
  const registry = useVerificationRegistry();
  const notVerifiedYet = !!registry.status && !!publicKey && !registry.isVerified(publicKey);
  const [contractId, setContractId] = useState<string | null>(null);
  // opening → ready, or one of two honest ends: the team has not opened a
  // forum on this network yet (nothing to retry), or the read failed (retry).
  const [problem, setProblem] = useState<'notOpen' | 'failed' | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getForumContractId()
      .then((id) => {
        if (cancelled) return;
        setProblem(null);
        setContractId(id);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[ForumPage] Could not open the forum:', err);
        // The service's own sentence for a network with no forum yet (services/forum.ts).
        setProblem(errorCode(err) === 'forum-not-open' || /has not been set up/.test(String(err)) ? 'notOpen' : 'failed');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = () => {
    setProblem(null);
    setAttempt((n) => n + 1);
  };

  // S43 — bylines. The forum has no community whose member list would fill
  // `state.communities.profiles`, so ask the seam for the authors and run the
  // same fetchMemberProfile flow a community runs for its partners. Rows with
  // no profile pointer (the signed-in user, unknown keys) are skipped and keep
  // ThreadedDiscussion's "You" / truncated-key fallbacks. Runs once per
  // contract; a profile already in the store is simply overwritten with itself.
  useEffect(() => {
    if (!contractId || !serverUrl || !publicKey) return;
    let cancelled = false;
    void getForumParticipants({ serverUrl, publicKey, contractId })
      .then((partners) => {
        if (cancelled) return;
        for (const partner of partners) {
          if (!partner.address || !partner.agent || !partner.profile) continue;
          void dispatch(fetchMemberProfile({
            memberServerUrl: partner.address,
            memberPublicKey: partner.agent,
            memberContractId: partner.profile,
            memberAgent: partner.agent,
          }));
        }
      })
      .catch((err) => console.error('[ForumPage] Failed to load participants:', err));
    return () => {
      cancelled = true;
    };
  }, [contractId, serverUrl, publicKey, dispatch]);

  return (
    <div className={styles.container}>
      <AppHeader
        title={t('beta.forum.title', 'Forum')}
        subtitle={t('beta.forum.subtitle', 'One conversation for everyone in this test.')}
      />
      <main id="main" tabIndex={-1} className={styles.content}>
        <div className={`${styles.main} ${forum.body}`}>
          {contractId && notVerifiedYet && (
            <Banner
              tone="info"
              className={forum.nudge}
              action={
                <Button size="sm" variant="secondary" onClick={() => navigate('/identity/verification')}>
                  {t('beta.menu.verification', 'Get verified')}
                </Button>
              }
            >
              {t('beta.forum.nudge', 'You are not verified yet. Ask someone who knows you to vouch for you.')}
            </Banner>
          )}
          {contractId ? (
            <ThreadedDiscussion
              contractId={contractId}
              canParticipate
              variant="forum"
              emptyHint={t('beta.forum.empty', 'Be the first to post.')}
            />
          ) : problem === 'notOpen' ? (
            <EmptyState
              icon={<PersonFigure state="notYet" size={28} />}
              title={t('beta.forum.notOpen.title', 'The forum is not open yet')}
              message={t('beta.forum.notOpen.body', 'The team has not opened the forum on this network yet. Come back soon.')}
            />
          ) : problem === 'failed' ? (
            <ErrorState
              title={t('beta.forum.failed.title', 'We could not open the forum')}
              message={t('beta.forum.failed.body', 'Nothing you did caused this. Check your connection and try again.')}
              onRetry={retry}
            />
          ) : (
            <LoadingState label={t('beta.forum.opening', 'Opening the forum…')} />
          )}
        </div>
      </main>
    </div>
  );
};

export default ForumPage;
