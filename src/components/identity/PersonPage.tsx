// Another person's page, or your own as others see it (`/identity/person/:agent`).
// It reads their public profile and public card. No community, no verification
// badge, no date, no vote, no issue.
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
import { errorKind, errorText } from '../../services/errorText';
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

/** `offline`: the reader's own side gave no answer (`why`). `unreachable`: the person's server. */
type Page = { kind: 'loading' | 'unknown' | 'unreachable' } | { kind: 'offline'; why: unknown } | { kind: 'ready'; person: Shown };

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

const Person: React.FC<{ agent: string }> = ({ agent }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const myProfile = useAppSelector((s) => s.user.digitalAgentContractId);
  const contracts = useAppSelector((s) => s.user.contracts);
  const own = same(agent, me);
  const valid = AGENT.test(agent);
  const communityIds = communitiesForMode(contracts, false).map((c) => c.id).join(' ');

  const [page, setPage] = useState<Page>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!valid) return undefined;
    let cancelled = false;

    // After a reload forgot it, the member lists of the reader's communities say
    // where a person's profile is. The page names none of them. When one of
    // them gave no answer (what went wrong comes back): then not finding the person says nothing.
    const findPointer = async (): Promise<unknown> => {
      let unanswered: unknown = null;
      await Promise.all(communityIds.split(' ').filter(Boolean).map(async (id) => {
        try {
          const them = (await getCommunityMembers(id)).find((m) => same(m.agent, agent));
          if (them?.address && them.profile) rememberPerson(them.agent, { node: them.address, profile: them.profile });
        } catch (err) {
          if (['network', 'generic', 'clock'].includes(errorKind(err))) unanswered = err;
        }
      }));
      return unanswered;
    };

    const load = async (): Promise<void> => {
      const mine = () => (serverUrl && myProfile ? { node: serverUrl, profile: myProfile } : null);
      let pointer = own ? mine() : pointerOf(agent);
      let unanswered: unknown = null;
      if (!pointer && !own) {
        unanswered = await findPointer();
        pointer = pointerOf(agent);
      }
      if (!pointer) {
        if (!cancelled) setPage(unanswered ? { kind: 'offline', why: unanswered } : { kind: 'unknown' });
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
        if (!cancelled) setPage(own || errorKind(err) === 'clock' ? { kind: 'offline', why: err } : { kind: 'unreachable' });
      }
    };

    void load();
    return () => { cancelled = true; };
  }, [agent, valid, own, serverUrl, myProfile, communityIds, locale, attempt]);

  if (!valid || page.kind === 'unknown') {
    return (
      <EmptyState
        icon={<UserRound size={32} aria-hidden />}
        title={t('people.person.unknownTitle', 'Gloki cannot find this person')}
        message={t('people.person.unknownBody', 'Open their page from their name in a community or a conversation.')}
      />
    );
  }
  if (page.kind === 'loading') return <LoadingState />;
  if (page.kind !== 'ready') {
    return (
      <ErrorState
        title={page.kind === 'unreachable' ? t('people.person.unreachable', 'Their server does not answer.') : undefined}
        message={page.kind !== 'offline' ? undefined : errorKind(page.why) === 'clock' ? errorText(page.why, t) : t('error.network', 'Check your connection and try again.')}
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
