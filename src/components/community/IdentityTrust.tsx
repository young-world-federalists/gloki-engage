import React, { useState, Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import { IdCard, QrCode, Share2 } from 'lucide-react';
import { useAppSelector } from '../../store/hooks';
import { Card, TrustBadge, Button, ErrorState, ProgressBar } from '../shared';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useMemberList } from '../../hooks/useVoters';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { VERIFIED_THRESHOLD } from '../../services/trust';
import { useT } from '../../i18n';
import ErrorBoundary from '../shared/ErrorBoundary';
import { isPilot } from '../../appMode';
import styles from './IdentityTrust.module.scss';

const IdentityCardDialog = lazy(() => import('./dialogs/IdentityCardDialog'));
const QRScannerDialog = lazy(() => import('./dialogs/QRScannerDialog'));
const Share = lazy(() => import('./Share'));

interface IdentityTrustProps {
  communityId: string;
  /** Makes an invitation and copies it. */
  onShareInvite: () => void;
}

const IdentityTrust: React.FC<IdentityTrustProps> = ({ communityId, onShareInvite }) => {
  const { communityProperties, membersLoading } = useAppSelector((s) => s.communities);
  const { publicKey } = useAppSelector((s) => s.user);
  const t = useT();
  const navigate = useNavigate();
  const trust = useCommunityTrust(communityId);
  const registry = useVerificationRegistry();

  const [showIdentityCard, setShowIdentityCard] = useState(false);
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [showShare, setShowShare] = useState(false);

  // null until the list was read: that does not say the person is no member.
  const { members: listed, state: listState, reload } = useMemberList(communityId);
  const isMember = publicKey && listed?.includes(publicKey);
  const communityName = communityProperties[communityId]?.name || 'Community';

  // Verification is app-wide; how many vouches count depends on its phase
  // (useVerificationRegistry): nobody yet, everyone verified (while fewer than
  // four people are verified), or four.
  const verified = trust.currentUserTrust === 'verified';
  const phase = registry.phase;
  const threshold = phase === 'sequential' ? registry.required : VERIFIED_THRESHOLD;
  const count = Math.min(trust.currentUserVouchCount, threshold);

  // The section title + web-of-trust intro render in the AppHeader title block (S23).
  if (!listed) {
    return (
      <div className={styles.container}>
        {listState === 'loading' || membersLoading[communityId] ? (
          <p className={styles.stateMessage} role="status">{t('common.loading', 'Loading…')}</p>
        ) : (
          <ErrorState
            message={t('members.loadFailed', 'The member list did not load. Check your connection and try again.')}
            onRetry={() => void reload()}
          />
        )}
      </div>
    );
  }

  if (!isMember) {
    return (
      <div className={styles.container}>
        <p className={styles.stateMessage}>{t('identityTrust.nonMember', 'You must be a member of this community to access identity features.')}</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Card className={styles.verifyCard}>
        <div className={styles.verifyHeader}>
          <span className={styles.verifyTitle}>{t('trust.your.title', 'Getting verified')}</span>
          <TrustBadge state={trust.currentUserTrust} vouchCount={trust.currentUserVouchCount} size="md" />
        </div>
        {phase !== 'founder' && (
          <ProgressBar
            value={verified ? threshold : count}
            max={threshold}
            size="md"
            variant={verified ? 'success' : 'primary'}
            label={t('trust.your.barLabel', 'Verification progress')}
          />
        )}
        <p className={styles.verifyStatus}>
          {verified
            ? t('trust.your.verified', "You are verified. This counts in every community.")
            : phase === 'founder'
              ? t('trust.your.nobodyYet', 'Nobody on Gloki is verified yet.')
              : phase === 'sequential'
                ? t('verification.sequential.progress', '{count} of {threshold} verified people have vouched for you', { count, threshold })
                : t('trust.your.progress', '{count} of {threshold} people have vouched for you. Ask people who know you.', {
                    count,
                    threshold,
                  })}
        </p>
        {trust.currentUserTrust !== 'verified' && (
          <div className={styles.verifyActions}>
            {/* S36 — the platform-wide hub (D8) owns the request/invite flows. */}
            <Button size="sm" variant="secondary" onClick={() => navigate('/identity/verification')}>
              {t('gate.getVerified', 'Get verified')}
            </Button>
          </div>
        )}
      </Card>

      <div className={styles.trustSection}>
        <div className={styles.trustActions}>
          <Button
            variant="secondary"
            size="md"
            leftIcon={<IdCard size={18} />}
            onClick={() => setShowIdentityCard(true)}
          >
            {t('identityTrust.myIdCard', 'My member card')}
          </Button>
          <Button
            variant="secondary"
            size="md"
            leftIcon={<QrCode size={18} />}
            onClick={() => setShowQRScanner(true)}
          >
            {t('identityTrust.scanMember', 'Scan a member card')}
          </Button>
          {!isPilot && <Button
            variant="secondary"
            size="md"
            leftIcon={<Share2 size={18} />}
            onClick={() => setShowShare((v) => !v)}
          >
            {t('common.share', 'Share')}
          </Button>}
        </div>
        {showShare && (
          <div className={styles.shareEmbed}>
            <ErrorBoundary part>
              <Suspense fallback={<p>{t('common.loading', 'Loading…')}</p>}>
                <Share communityId={communityId} onCopy={onShareInvite} />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}
      </div>

      <ErrorBoundary part>
        <Suspense fallback={null}>
          <IdentityCardDialog
            isOpen={showIdentityCard}
            onClose={() => setShowIdentityCard(false)}
            communityId={communityId}
            communityName={communityName}
          />
          <QRScannerDialog
            isOpen={showQRScanner}
            onClose={() => setShowQRScanner(false)}
            communityId={communityId}
          />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
};

export default IdentityTrust;
