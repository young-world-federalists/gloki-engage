// Another person's page, or your own as others see it (`/identity/person/:agent`).
// It reads their public profile and public card, and the reader's own copies of
// their communities. No verification badge, no date, no vote, no issue.
import React, { Suspense, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import { useAppSelector } from '../../store/hooks';
import { useI18n } from '../../i18n';
import { hasPeople } from '../../features';
import { communitiesForMode } from '../../services/dataMode';
import { getCommunityMembers } from '../../services/contracts/glokiEngageCommunity';
import { pointerOf, rememberPerson } from '../../services/people/pointers';
import { myCard, readCard } from '../../services/people/card';
import { readDigitalAgentProfile } from './agent/digitalAgentContract';
import { displayNameFor } from '../../utils/displayName';
import { Button, EmptyState, ErrorState, LoadingState } from '../shared';
import PersonView from './PersonView';
import styles from './PersonPage.module.scss';

const WriteToPerson = React.lazy(() => import('../messages/WriteToPerson'));

const AGENT = /^0x[0-9a-f]{40}$/i;

interface Shown {
  name: string;
  photo: string;
  country: string;
  about: string;
  links: string[];
}

type Page = { kind: 'loading' | 'unknown' | 'unreachable' } | { kind: 'ready'; person: Shown };

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

const Person: React.FC<{ agent: string }> = ({ agent }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const myProfile = useAppSelector((s) => s.user.digitalAgentContractId);
  const contracts = useAppSelector((s) => s.user.contracts);
  const properties = useAppSelector((s) => s.communities.communityProperties);
  const own = same(agent, me);
  const valid = AGENT.test(agent);
  const communityIds = communitiesForMode(contracts, false).map((c) => c.id).join(' ');

  const [page, setPage] = useState<Page>({ kind: 'loading' });
  const [shared, setShared] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!valid) return undefined;
    let cancelled = false;

    // The communities both are in, by the reader's own copies. Their member
    // lists also say where a person's profile is, after a reload forgot it.
    const findShared = async (): Promise<void> => {
      if (own) return;
      const found = await Promise.all(communityIds.split(' ').filter(Boolean).map(async (id) => {
        try {
          const members = await getCommunityMembers(id);
          const them = members.find((m) => same(m.agent, agent));
          if (!them || !members.some((m) => same(m.agent, me))) return null;
          if (them.address && them.profile) rememberPerson(them.agent, { node: them.address, profile: them.profile });
          return id;
        } catch {
          return null; // A community that does not answer names nobody.
        }
      }));
      if (!cancelled) setShared(found.filter((id): id is string => id !== null));
    };

    const load = async (): Promise<void> => {
      const looked = findShared();
      const mine = () => (serverUrl && myProfile ? { node: serverUrl, profile: myProfile } : null);
      let pointer = own ? mine() : pointerOf(agent);
      if (!pointer && !own) {
        await looked;
        pointer = pointerOf(agent);
      }
      if (!pointer) {
        if (!cancelled) setPage({ kind: 'unknown' });
        return;
      }
      try {
        const [profile, card] = await Promise.all([
          readDigitalAgentProfile({ serverUrl: pointer.node, publicKey: agent, contractId: pointer.profile }),
          own ? myCard() : readCard(agent),
        ]);
        if (cancelled) return;
        setPage({
          kind: 'ready',
          person: {
            name: displayNameFor({ displayName: profile?.displayName }, agent, { locale }),
            photo: profile?.photo ?? '',
            country: profile?.country ?? '',
            about: card?.about ?? '',
            links: card?.links ?? [],
          },
        });
      } catch (err) {
        console.error('[PersonPage] The page did not load:', err);
        if (!cancelled) setPage({ kind: 'unreachable' });
      }
    };

    void load();
    return () => { cancelled = true; };
  }, [agent, valid, own, me, serverUrl, myProfile, communityIds, locale, attempt]);

  if (!valid || page.kind === 'unknown') {
    return (
      <EmptyState
        icon={<UserRound size={32} aria-hidden />}
        title={t('people.person.unknownTitle', 'Gloki cannot find this person')}
        message={t('people.person.unknownBody', 'Open their page from their name in a community, the forum or a conversation.')}
      />
    );
  }
  if (page.kind === 'loading') return <LoadingState />;
  if (page.kind !== 'ready') {
    return (
      <ErrorState
        title={t('people.person.unreachable', 'Their server does not answer.')}
        onRetry={() => { setPage({ kind: 'loading' }); setAttempt((n) => n + 1); }}
      />
    );
  }

  const { person } = page;
  const empty = person.about.trim() === '' && person.links.length === 0;
  return (
    <>
      <PersonView {...person} />
      {empty && (
        <p className={styles.note}>
          {own
            ? t('people.person.ownEmpty', 'You show no extra lines or links.')
            : t('people.person.noPage', '{name} has not added a page, or has hidden it.', { name: person.name })}
        </p>
      )}
      {shared.length > 0 && (
        <ul className={styles.shared} role="list">
          {shared.map((id) => (
            <li key={id} className={styles.note}>
              {t('people.person.bothIn', 'You are both in {community}.', {
                community: properties[id]?.name || contracts.find((c) => c.id === id)?.name || t('people.person.aCommunity', 'a community'),
              })}
            </li>
          ))}
        </ul>
      )}
      {own && (
        <Button variant="secondary" className={styles.edit} onClick={() => navigate('/identity/profile/public')}>
          {t('people.person.edit', 'Change my public page')}
        </Button>
      )}
      {!own && hasPeople('messages') && (
        <Suspense fallback={<LoadingState />}>
          <WriteToPerson peer={agent} name={person.name} />
        </Suspense>
      )}
    </>
  );
};

const PersonPage: React.FC = () => {
  const { agent = '' } = useParams();
  // Keyed: another person starts again from loading.
  return (
    <div className={styles.page}>
      <Person key={agent} agent={agent} />
    </div>
  );
};

export default PersonPage;
