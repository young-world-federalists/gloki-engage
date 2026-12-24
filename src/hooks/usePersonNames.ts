// Names for a list of people, fetching the profiles this page does not have yet.
//
// A profile is read from the person's own node, and only the community's member
// list says where that is. So a missing name is fetched by reading that list
// (fetchCommunityMembers), which reads every profile not already held.
import { useCallback, useEffect } from 'react';
import { useI18n } from '../i18n';
import { isDemoDataMode } from '../services/dataMode';
import { fetchCommunityMembers } from '../store/slices/communitiesSlice';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { displayNameFor, type NameOptions } from '../utils/displayName';

/** A person's name; `midSentence` for "a member" and "you" inside a sentence. */
export type PersonName = (id: string, options?: Pick<NameOptions, 'midSentence'>) => string;

// Asked once for each data layer, reader, community and person, for the page's
// life: someone who has left, or whose profile does not answer, stays "A member".
const asked = new Set<string>();

export function usePersonNames(ids: readonly string[], communityId: string | undefined): PersonName {
  const { locale } = useI18n();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  // Which way the community is read depends on its entry in the reader's list.
  const listed = useAppSelector((s) => s.user.contracts.some((c) => c.id === communityId));
  const members = useAppSelector((s) => s.communities.communityMembers[communityId ?? '']);
  const reading = useAppSelector((s) => !!s.communities.membersLoading[communityId ?? '']);

  const missing = [...new Set(ids)].filter((id) => !!id && !profiles[id]).sort().join(' ');

  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId || !listed || reading || !missing) return;
    const prefix = [isDemoDataMode() ? 'demo' : 'real', serverUrl, publicKey, communityId].join(' ');
    // A member of a list already read has their profile on its way (or it failed).
    const wanted = missing.split(' ').filter((id) => !members?.includes(id) && !asked.has(`${prefix} ${id}`));
    if (wanted.length === 0) return;
    wanted.forEach((id) => asked.add(`${prefix} ${id}`));
    void dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
  }, [serverUrl, publicKey, communityId, listed, reading, missing, members, dispatch]);

  return useCallback<PersonName>(
    (id, options) => displayNameFor(profiles[id], id, { ...options, readerId: publicKey, locale }),
    [profiles, publicKey, locale],
  );
}
