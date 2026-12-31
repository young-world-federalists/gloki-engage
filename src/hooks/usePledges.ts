// The pledges of a result, for the pages that show them: what they say now, how each
// pledger is named, whether the reader follows up, and the writes.
//
// `data` is the page's own `useMandate` answer: the pledges are in the comments it
// already read, so nothing is read again here. What counts as an update or a change is
// settled in services/pathway/pledges.ts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useAppSelector } from '../store/hooks';
import { isDemoDataMode } from '../services/dataMode';
import { coded } from '../services/errorText';
import { deviceStorage, seenScope } from '../services/lastSeen';
import { keepPledgeDue } from '../services/pledgeDue';
import { communityAccess } from '../services/contracts/glokiEngageCommunity';
import { readIssueComments, sendPledge, sendPledgeChange, sendPledgeUpdate } from '../services/contracts/pledges';
import { clearDraft, readDraft, writeDraft } from '../services/drafts';
import { sendOnce, type Sent } from '../services/sendOnce';
import { PLEDGE, PLEDGE_CHANGE, PLEDGE_UPDATE, byMembership, dayOf, idsSaying, myNextDue, pledgeForms, pledgesOf, type Pledge, type PledgeCategory } from '../services/pathway/pledges';
import { publicNameFor } from '../utils/displayName';
import { useIssueMoverDetail } from './useIssueMovers';
import { usePersonNames, type PersonName } from './usePersonNames';
import type { UseMandateResult } from './useMandate';

const NO_PLEDGES: Pledge[] = [];
/** How often an open page looks whether a new day has begun. */
const DAY_CHECK_MS = 60_000;

export interface UsePledges {
  /** Oldest first; empty until `ready`. Members' pledges alone, once the community's member list is known. */
  pledges: Pledge[];
  /** Pledges of accounts that are not on that list: shown apart, and counted nowhere. Empty while it is not known. */
  outside: Pledge[];
  /** The comments and the issue's roles are read: a logged update cannot be judged without the roles. */
  ready: boolean;
  /** The page is read, but its comments could not be. */
  failed: boolean;
  /** A moment of today, on this device. */
  now: number;
  /** The reader is the starter or a co-author: they may log an update given to them. */
  isMover: boolean;
  /** Whether an id is the starter or a co-author: what a record says it was written by can be anyone. */
  movesIssue: (id: string) => boolean;
  /** The starter's name, for inside a sentence ("the issue's author" without a name). */
  starter: string;
  /** The same, to open a sentence with. */
  starterOpening: string;
  starterIsMe: boolean;
  /** Whether only the community's members can read the issue; null when the community has not said. */
  membersOnly: boolean | null;
  /** The pledger, as they chose to be shown. The same everywhere a pledge is named. */
  nameOf: (p: Pledge, o?: { midSentence?: boolean }) => string;
  /** Anyone else the pledges name (who logged an update). */
  personName: PersonName;
  /**
   * Each resolves once it is written and the page has been asked to read again; rejects with `NotSent`
   * when that is not known. The same words pressed again after a lost answer are looked for, never sent twice.
   */
  send: (value: string) => Promise<void>;
  sendUpdate: (pledgeId: string, value: string) => Promise<void>;
  sendChange: (pledgeId: string, value: string) => Promise<void>;
}

const same = (a: string, b: string): boolean => !!a && a.toLowerCase() === b.toLowerCase();

/** Now, moved on when the day changes: only the day matters to a pledge. */
function useToday(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const look = () => setNow((was) => (dayOf(was) === dayOf(Date.now()) ? was : Date.now()));
    const timer = setInterval(look, DAY_CHECK_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return now;
}

/**
 * Whether the community is members-only, for the sentence that says who sees a pledge. A
 * community that does not answer stays null: the form must then not promise that only members
 * see it. (`useMembersOnly` answers true for it, which suits a message, not a promise.)
 * The answer is shared with every other screen that asks.
 */
function useWhoReads(communityId: string): boolean | null {
  const demo = isDemoDataMode();
  const [known, setKnown] = useState<{ id: string; value: boolean } | null>(null);
  useEffect(() => {
    if (demo || !communityId) return;
    let cancelled = false;
    communityAccess(communityId).then(
      (a) => { if (!cancelled) setKnown({ id: communityId, value: a.membersOnly }); },
      () => undefined,
    );
    return () => { cancelled = true; };
  }, [communityId, demo]);
  if (demo) return false;
  return known?.id === communityId ? known.value : null;
}

export function usePledges(issueId: string, communityId: string, data: UseMandateResult): UsePledges {
  const { t, locale } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const { roles, isMover: moves, loaded } = useIssueMoverDetail(issueId);
  const now = useToday();
  const membersOnly = useWhoReads(communityId);
  const me = publicKey ?? '';

  const { comments, details, refresh } = data;
  const pageReady = data.state === 'ready';
  // Roles that could not be read come back empty: the issue's own author then.
  const starterId = roles?.author || details?.author || '';
  const isMover = moves || same(starterId, me);
  const ready = pageReady && loaded && comments !== null;
  const failed = pageReady && comments === null;

  const movers = useMemo(() => [starterId, ...(roles?.coAuthors ?? [])].filter(Boolean), [starterId, roles]);
  const movesIssue = useCallback((id: string) => movers.some((m) => same(m, id)), [movers]);
  const all = useMemo(
    () => (ready && comments ? pledgesOf(comments, { movers, now }) : NO_PLEDGES),
    [ready, comments, movers, now],
  );
  // The list as the app holds it: the gate in front of the pledge button reads it (StageGate), so
  // nothing is asked for here. Not read, it is not known, and nobody is called an outsider.
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const { pledges, outside } = useMemo(() => byMembership(all, Array.isArray(members) ? members : null), [all, members]);

  // Whoever chose "A member" is not asked for: their profile is not read to show a pledge.
  const ids = useMemo(
    () => [
      starterId,
      me,
      ...all.filter((p) => p.show !== 'member').map((p) => p.author),
      ...all.flatMap((p) => p.updates.filter((u) => u.logged).map((u) => u.by)),
    ].filter(Boolean),
    [all, starterId, me],
  );
  const personName = usePersonNames(ids, communityId);

  const nameOf = useCallback((p: Pledge, o: { midSentence?: boolean } = {}): string => {
    const name = p.show === 'member' ? '' : publicNameFor(profiles[p.author]);
    // The first word of the name the person shows, never the first name in their profile: that
    // would name someone who goes by a pseudonym.
    if (name) return p.show === 'first' ? name.split(/\s+/)[0] : name;
    if (outside.some((other) => other.id === p.id)) {
      const words = t('council.r.pledge.notMember', 'someone who is not a member');
      return o.midSentence ? words : words.charAt(0).toLocaleUpperCase(locale) + words.slice(1);
    }
    return o.midSentence ? t('pathway.shared.aMemberInline', 'a member') : t('pathway.shared.aMember', 'A member');
  }, [profiles, outside, t, locale]);

  const starterName = publicNameFor(profiles[starterId]);
  const starter = starterName || t('pathway.shared.starterFallback', "the issue's author");
  // Only our own words get a capital: a name stays as its owner writes it.
  const starterOpening = starterName || starter.charAt(0).toLocaleUpperCase(locale) + starter.slice(1);

  // Home shows the reader's next day from here, and asks no node for it (services/pledgeDue.ts).
  const due = ready ? myNextDue(pledges, me) : null;
  useEffect(() => {
    if (!ready || !me) return;
    keepPledgeDue(seenScope(isDemoDataMode(), me), { issueId, communityId, due }, deviceStorage());
  }, [ready, me, issueId, communityId, due]);

  const write = useCallback(async (
    { form, category, parentId, value }: { form: string; category: PledgeCategory; parentId: string | null; value: string },
    act: (server: string, key: string) => Promise<void>,
  ) => {
    if (!serverUrl || !publicKey) throw coded('Not signed in', 'signed-out');
    const same = (all: Parameters<typeof idsSaying>[0]) => idsSaying(all, { by: publicKey, category, parentId, value });
    // Kept in the tab beside the form's draft: the sheet is closed to look at the list, and opened again.
    const kept = pledgeForms.sent(form);
    try {
      await sendOnce({
        value,
        kept: readDraft<Sent>(issueId, kept),
        keep: (sent) => (sent ? writeDraft(issueId, kept, sent) : clearDraft(issueId, kept)),
        onPage: () => same(comments ?? []),
        read: async () => same(await readIssueComments(serverUrl, publicKey, issueId)),
        send: () => act(serverUrl, publicKey),
      });
    } finally {
      // Read again on both layers: the demo sends no events, and a person whose node held
      // nothing before gets none for their own first write. After a failure too, since the
      // write may have gone through and the form tells the person to look.
      refresh();
    }
  }, [serverUrl, publicKey, issueId, comments, refresh]);

  return {
    pledges,
    outside,
    ready,
    failed,
    now,
    isMover,
    movesIssue,
    starter,
    starterOpening,
    starterIsMe: same(starterId, me),
    membersOnly,
    nameOf,
    personName,
    send: useCallback((value) => write({ form: pledgeForms.pledge, category: PLEDGE, parentId: null, value }, (s, k) => sendPledge(s, k, issueId, value)), [write, issueId]),
    sendUpdate: useCallback((id, value) => write({ form: pledgeForms.update(id), category: PLEDGE_UPDATE, parentId: id, value }, (s, k) => sendPledgeUpdate(s, k, issueId, id, value)), [write, issueId]),
    sendChange: useCallback((id, value) => write({ form: pledgeForms.change(id), category: PLEDGE_CHANGE, parentId: id, value }, (s, k) => sendPledgeChange(s, k, issueId, id, value)), [write, issueId]),
  };
}
