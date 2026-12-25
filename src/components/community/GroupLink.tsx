import React, { useEffect, useState } from 'react';
import { Copy, DoorOpen, Share2 } from 'lucide-react';
import { useAppSelector } from '../../store/hooks';
import { useT } from '../../i18n';
import { Banner, Button, useToast } from '../shared';
import { communityEdition, type CommunityEdition } from '../../services/contracts/glokiEngageCommunity';
import { ensureMyDoor } from '../../services/contracts/communityDoor';
import { errorKind, errorText, reportError } from '../../services/errorText';
import { inviteLink } from '../../utils/inviteMessage';
import styles from './GettingIn.module.scss';

interface GroupLinkProps {
  communityId: string;
}

interface Ready {
  id: string;
  edition: CommunityEdition;
  /** The member's door; '' when their node would ask them before making one. */
  door: string;
}

/**
 * One link a member can send to a whole group, on a members-only community's
 * member page. It names the member's door and never holds a key: whoever opens
 * it and presses Join knocks, and waits until a member lets them in
 * (WaitingList.tsx). An invitation that lets one person in by itself is made
 * elsewhere (useInvitation), and never here.
 */
const GroupLink: React.FC<GroupLinkProps> = ({ communityId }) => {
  const t = useT();
  const toast = useToast();
  const { publicKey, serverUrl } = useAppSelector((s) => s.user);
  const name = useAppSelector((s) => s.communities.communityProperties[communityId]?.name) ?? '';
  const by = useAppSelector((s) => s.user.digitalAgentProfile?.displayName?.trim().split(/\s+/)[0] ?? '');
  const [ready, setReady] = useState<Ready | null>(null);
  const [looked, setLooked] = useState('');
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let current = true;
    Promise.all([communityEdition(communityId), ensureMyDoor({ quiet: true }).catch(() => '')])
      .then(([edition, door]) => current && setReady({ id: communityId, edition, door }), () => undefined)
      .finally(() => current && setLooked(communityId));
    return () => {
      current = false;
    };
  }, [communityId]);

  const mine = ready?.id === communityId ? ready : null;
  const looking = looked !== communityId;

  // The member's node may ask them about their door: its page opens from this press.
  const handleMake = async () => {
    setMaking(true);
    setProblem('');
    try {
      const door = await ensureMyDoor();
      setReady({ id: communityId, edition: mine?.edition ?? (await communityEdition(communityId)), door });
    } catch (err) {
      reportError('GroupLink', err);
      // A window closed early: nobody knows whether the door was made, and the sentence says so.
      setProblem(errorKind(err) === 'windowClosed'
        ? errorText(err, t)
        : t('council.b.group.failed', 'Your group link was not made. {error}', { error: errorText(err, t) }));
    } finally {
      setMaking(false);
    }
  };

  const message = (edition: CommunityEdition, door: string): string => {
    const link = inviteLink({ server: serverUrl ?? '', agent: publicKey ?? '', contract: communityId, name, by, door, edition, key: '' });
    const words = by
      ? t('council.b.group.message', '{by} invites you to {community} on Gloki. Open the link and press Join. I let you in after that.', { by, community: name })
      : t('council.b.group.messageUnnamed', 'You are invited to {community} on Gloki. Open the link and press Join. I let you in after that.', { community: name });
    return `${words}\n${link}`;
  };

  const handleCopy = async (text: string) => {
    setProblem('');
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ tone: 'success', message: t('join.askIn.copied', 'Copied') });
    } catch (err) {
      reportError('GroupLink.copy', err);
      setProblem(t('council.b.group.copyFailed', 'The message was not copied. Try again.'));
    }
  };

  const handleShare = async (text: string) => {
    setProblem('');
    try {
      await navigator.share({ text });
    } catch (err) {
      // Closing the phone's share sheet is a choice, not a failure.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      reportError('GroupLink.share', err);
      setProblem(t('council.b.group.shareFailed', 'The message was not shared. Copy it instead.'));
    }
  };

  const text = mine?.door ? message(mine.edition, mine.door) : '';

  return (
    <section className={styles.block} aria-labelledby="groupLinkTitle">
      <h2 id="groupLinkTitle" className={styles.title}>{t('council.b.group.title', 'A link for your group')}</h2>
      <p className={styles.help}>
        {t('council.b.group.body', 'Anyone with this link can ask to join. You decide who comes in. Do not post it in public: a door takes 500 requests in all.')}
      </p>
      <div className={styles.actions}>
        {text ? (
          <>
            {typeof navigator.share === 'function' && (
              <Button variant="secondary" leftIcon={<Share2 size={16} aria-hidden />} onClick={() => void handleShare(text)}>
                {t('common.share', 'Share')}
              </Button>
            )}
            <Button variant="secondary" leftIcon={<Copy size={16} aria-hidden />} onClick={() => void handleCopy(text)}>
              {t('council.b.group.copy', 'Copy the message')}
            </Button>
          </>
        ) : (
          <Button variant="secondary" leftIcon={<DoorOpen size={16} aria-hidden />} loading={looking || making} onClick={() => void handleMake()}>
            {t('council.b.group.make', 'Make my group link')}
          </Button>
        )}
      </div>
      {problem && <Banner tone="error" className={styles.outcome}>{problem}</Banner>}
    </section>
  );
};

export default GroupLink;
