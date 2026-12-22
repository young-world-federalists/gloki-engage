import { useCallback, useEffect, useState } from 'react';
import { communityAccess } from '../services/contracts/glokiEngageCommunity';
import { ensureMyDoor } from '../services/contracts/communityDoor';

/**
 * The door an invitation to this community names (services/contracts/communityDoor.ts): only a
 * members-only community needs one, since only it refuses a newcomer. The door is found or made
 * quietly when the page opens, so a copy can happen inside the click. `prepare` makes it with the
 * person's approval when that is needed (someone who trusted the app before doors existed).
 */
export function useInvitationDoor(communityId: string, real: boolean): {
  door: string;
  needsDoor: boolean;
  prepare: () => Promise<string>;
} {
  const [state, setState] = useState<{ id: string; membersOnly: boolean; door: string } | null>(null);

  useEffect(() => {
    if (!real || !communityId) return;
    let current = true;
    communityAccess(communityId)
      .then(async (access) => {
        if (!current) return;
        setState({ id: communityId, membersOnly: access.membersOnly, door: '' });
        if (!access.membersOnly) return;
        const door = await ensureMyDoor({ quiet: true }).catch(() => '');
        if (current && door) setState({ id: communityId, membersOnly: true, door });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [communityId, real]);

  const mine = state?.id === communityId ? state : null;
  const prepare = useCallback(async () => {
    const door = await ensureMyDoor();
    setState({ id: communityId, membersOnly: true, door });
    return door;
  }, [communityId]);

  return { door: mine?.door ?? '', needsDoor: !!mine?.membersOnly && !mine.door, prepare };
}
