import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { communitiesForMode } from '../../services/dataMode';
import { getCommunityMembers } from '../../services/contracts/glokiEngageCommunity';
import { pointerOf, rememberPerson } from '../../services/people/pointers';
import { readDigitalAgentProfile, type DigitalAgentProfileFields } from '../identity/agent/digitalAgentContract';
import { knownNames, rememberName } from '../../services/messages';
import { displayNameFor, publicNameFor } from '../../utils/displayName';

// Profiles read for these screens, for the page's life.
const read = new Map<string, DigitalAgentProfileFields | null>();

/** Where a person is read: already noted, or in one of the reader's communities. */
async function find(agent: string, communityIds: string[]) {
  for (const id of communityIds) {
    if (pointerOf(agent)) break;
    const members = await getCommunityMembers(id).catch(() => []);
    for (const m of members) if (m.address && m.profile) rememberPerson(m.agent, { node: m.address, profile: m.profile });
  }
  return pointerOf(agent);
}

/**
 * Names for the people on a message screen: from the profiles the app already
 * holds, else read from each person's own node, else as they were named here last
 * (their node is away). Without one they are "A member".
 */
export function usePeerName(peers: readonly string[]): (agent: string) => string {
  const { locale } = useI18n();
  const profiles = useAppSelector((s) => s.communities.profiles);
  const reader = useAppSelector((s) => s.user.publicKey);
  const contracts = useAppSelector((s) => s.user.contracts);
  const [, setRead] = useState(0);
  const [before, setBefore] = useState<Record<string, string>>({});
  const communityIds = communitiesForMode(contracts, false).map((c) => c.id).join(' ');
  const wanted = [...new Set(peers.map((p) => p.toLowerCase()))].sort().join(' ');

  const held = useCallback(
    (agent: string) => {
      const lower = agent.toLowerCase();
      const key = profiles[agent] ? agent : Object.keys(profiles).find((k) => k.toLowerCase() === lower);
      return key ? profiles[key] : read.get(lower);
    },
    [profiles],
  );

  useEffect(() => {
    let cancelled = false;
    const missing = wanted.split(' ').filter((p) => p && !held(p));
    void Promise.all(
      missing.map(async (agent) => {
        try {
          const pointer = await find(agent, communityIds.split(' ').filter(Boolean));
          if (!pointer) return;
          read.set(agent, await readDigitalAgentProfile({ serverUrl: pointer.node, publicKey: agent, contractId: pointer.profile }));
          if (!cancelled) setRead((n) => n + 1);
        } catch {
          // Their node does not answer: they stay "A member".
        }
      }),
    );
    return () => {
      cancelled = true;
    };
  }, [wanted, communityIds, held]);

  useEffect(() => {
    let cancelled = false;
    void knownNames().then((names) => {
      if (!cancelled) setBefore(names);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reader]);
  // With each render: what was read since is noted once (rememberName writes only what is new).
  const named = JSON.stringify(wanted.split(' ').filter(Boolean).map((p) => [p, publicNameFor(held(p))]));
  useEffect(() => {
    void (async () => {
      for (const [person, name] of JSON.parse(named) as [string, string][]) await rememberName(person, name);
    })().catch(() => undefined);
  }, [named]);

  return useCallback(
    (agent) => {
      const profile = held(agent);
      const last = profile ? '' : before[agent.toLowerCase()];
      return last || displayNameFor(profile ?? undefined, agent, { readerId: reader, locale });
    },
    [held, before, reader, locale],
  );
}
