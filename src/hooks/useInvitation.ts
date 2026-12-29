import { useCallback, useEffect, useState } from 'react';
import { communityAccess, communityEdition, makeInvitation, type CommunityEdition } from '../services/contracts/glokiEngageCommunity';
import { ensureMyDoor } from '../services/contracts/communityDoor';
import type { Invite } from '../utils/inviteMessage';

/** What an invitation carries besides who and where. */
type Extras = Pick<Invite, 'door' | 'edition' | 'key'>;

interface Known {
  id: string;
  membersOnly: boolean;
  edition: CommunityEdition;
  door: string;
}

const look = async (id: string, quiet = true): Promise<Known> => {
  const [access, edition] = await Promise.all([communityAccess(id), communityEdition(id)]);
  // Only a members-only community refuses a newcomer, so only its invitations name a door.
  const door = access.membersOnly ? await ensureMyDoor({ quiet }).catch(() => '') : '';
  return { id, membersOnly: access.membersOnly, edition, door };
};

/**
 * What an invitation to this community carries (utils/inviteMessage.ts). An open community takes
 * anyone, so its link carries nothing more. For a members-only one:
 * - each invitation has its own key, which lets in one person: making it is the member's approval,
 *   given on their node (`prepare`, called straight from the click);
 * - it also names the inviter's door (services/contracts/communityDoor.ts), for a second person who
 *   opens the same link. The door is found or made quietly when the page opens.
 * A community from before such invitations has the door alone, and `prepare` makes it when it is missing.
 */
export function useInvitation(communityId: string, real: boolean): {
  /** Ready to copy at once, inside the click; null when `prepare` has to run first. */
  ready: Extras | null;
  /** What a picture of the invitation (a QR code) can hold: never a key. */
  shown: Extras;
  /** Whether `shown` can be drawn: 'missing' when the community could not be read, or the member's door is not there. */
  picture: 'looking' | 'ready' | 'missing';
  /** Looks again, and makes the door: called from a press, because the member's node may ask them. */
  lookAgain: () => Promise<void>;
  prepare: () => Promise<Extras>;
} {
  const [known, setKnown] = useState<Known | null>(null);
  const [failedFor, setFailedFor] = useState('');

  useEffect(() => {
    if (!real || !communityId) return;
    let current = true;
    look(communityId).then((k) => current && setKnown(k), () => current && setFailedFor(communityId));
    return () => {
      current = false;
    };
  }, [communityId, real]);

  const mine = known?.id === communityId ? known : null;
  const shown: Extras = { door: mine?.door ?? '', edition: mine?.edition ?? 2, key: '' };

  const picture = mine && (!mine.membersOnly || mine.door) ? 'ready' : mine || failedFor === communityId ? 'missing' : 'looking';
  const lookAgain = useCallback(async (): Promise<void> => {
    setKnown(null);
    setFailedFor('');
    try {
      setKnown(await look(communityId, false));
    } catch (err) {
      console.warn('[Invitation] the community was not read:', err);
      setFailedFor(communityId);
    }
  }, [communityId]);

  const prepare = useCallback(async (): Promise<Extras> => {
    // With all of it known, the node's page opens in the click itself.
    const it = mine ?? (await look(communityId));
    if (it.membersOnly && it.edition === 2) {
      const key = await makeInvitation(communityId);
      return { door: it.door, edition: 2, key };
    }
    const door = it.membersOnly ? it.door || (await ensureMyDoor().catch(() => '')) : '';
    setKnown({ ...it, door });
    return { door, edition: it.edition, key: '' };
  }, [communityId, mine]);

  return { ready: mine && (!mine.membersOnly || (mine.edition === 1 && mine.door)) ? shown : null, shown, picture, lookAgain, prepare };
}
