// The names a notice may show, taken from what the app already holds (no read is made for them).
// The device keeps them for the service worker, and only while notifications are on.
import type { RootState } from '../../store';
import { communitiesForMode } from '../../services/dataMode';

export interface NoticeNames {
  communities: Record<string, string>;
  issues: Record<string, string>;
}

export function namesFrom(state: RootState): NoticeNames {
  const communities: Record<string, string> = {};
  const issues: Record<string, string> = {};
  for (const contract of communitiesForMode(state.user.contracts ?? [], false)) {
    const name = String(state.communities.communityProperties[contract.id]?.name || contract.name || '');
    if (name) communities[contract.id] = name;
    for (const item of state.communities.communityCollaborations[contract.id] ?? []) {
      if (item.type === 'initiative' && item.title) issues[item.id] = item.title;
    }
  }
  return { communities, issues };
}

/** The ids of the person's real communities. device.ts itself leaves out the open ones. */
export const communityIdsFrom = (state: RootState): string[] =>
  communitiesForMode(state.user.contracts ?? [], false).map((c) => c.id);
