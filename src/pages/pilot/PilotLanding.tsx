import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { MailOpen } from 'lucide-react';
import { Banner, Button, Card, EmptyState } from '../../components/shared';
import RoundHeader from '../../components/pilot/shared/RoundHeader';
import { errorText, Section, useLoad } from '../../components/pilot/shared';
import InviteOnlyNote from '../../components/pilot/join/InviteOnlyNote';
import PasteLink from '../../components/identity/PasteLink';
import { isPilot } from '../../appMode';
import { useDemoMode } from '../../hooks/useDemoMode';
import { useT } from '../../i18n';
import { invite as invites, listRounds, paths, rules } from '../../services/pilot';
import { communitiesForMode } from '../../services/dataMode';
import { currentPlace } from '../../utils/homeScreen';
import { fetchGlokiEngageCommunityDetails } from '../../store/slices/communitiesSlice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import styles from './RoundPage.module.scss';

/**
 * Where a signed-in person lands in the pilot build (`/`), and "Your rounds"
 * in the full app (`/rounds`). One round and nothing else waiting: straight to
 * its home. Otherwise an invite that was opened and not finished (a card to
 * tap: it never opens by itself), the rounds, and the way to start one. The
 * menu's "Start a round" comes here with `?start=1`, which keeps the page open.
 */
const PilotLanding: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const demo = useDemoMode();
  const starting = useSearchParams()[0].get('start') === '1';
  const rounds = useLoad(() => listRounds(''), [demo]);
  const [code, setCode] = useState(() => invites.pendingInvite());
  const pending = invites.parseInvite(code);
  // The home screen icon: on an iPhone a tapped link opens the browser instead, so an invite comes in by paste.
  const [installed] = useState(() => currentPlace().kind === 'installed');
  const all = rounds.data;

  if (!all && rounds.error === undefined) {
    return (
      <Frame>
        <div className="loading-container" role="status">
          <div className="loading-spinner"></div>
          <p>{t('pilot.shared.rounds.loading', 'Looking for your round…')}</p>
        </div>
      </Frame>
    );
  }

  // An invite to a round this person is in already has nothing left to do.
  // The sample page never shows one: an invite is real.
  const invited = !demo && pending && !all?.some((r) => rules.sameAgent(r.ref.round, pending.round)) ? pending : null;
  if (all?.length === 1 && !invited && !starting) return <Navigate to={paths.roundPath(all[0].ref)} replace />;

  return (
    <Frame>
      {invited && (
        <Card as="section" className={styles.invite}>
          <h2 className={styles.listTitle} dir="auto">{invited.roundTitle || t('pilot.join.titleUnnamed', 'You are invited')}</h2>
          <p className={styles.listMeta}>
            {invited.inviterName
              ? t('pilot.home.start.invited', 'You opened an invite from {name} and have not joined yet.', { name: invited.inviterName })
              : t('pilot.home.start.invitedUnnamed', 'You opened an invite to this round and have not joined yet.')}
          </p>
          <div className={styles.row}>
            <Button onClick={() => navigate(`/invite?${invites.INVITE_PARAM}=${code}`)}>{t('pilot.home.start.openInvite', 'See the invite')}</Button>
            <Button variant="ghost" onClick={() => { invites.forgetInvite(); setCode(null); }}>{t('pilot.home.start.dropInvite', 'Remove it')}</Button>
          </div>
        </Card>
      )}
      {!all && (
        <Banner tone="error" title={t('pilot.home.start.unread', 'Your rounds could not be read')}>
          <p className={styles.bannerWords}>{errorText(t, rounds.error)}</p>
          <Button variant="secondary" onClick={rounds.reload}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
        </Banner>
      )}
      {all?.length === 0 && !invited && (
        <EmptyState
          compact
          icon={<MailOpen size={48} aria-hidden />}
          title={t('pilot.shared.rounds.none.title', 'You are not in a round yet')}
          message={t('pilot.shared.rounds.none.body', 'Open the invite link you were sent. It brings you to your round.')}
        />
      )}
      {isPilot && !demo && installed && !all?.length && !invited && <PasteLink />}
      {/* The pilot's own site: a person who signed in with no invite learns where they are. Not on the sample page. */}
      {isPilot && !demo && all?.length === 0 && !invited && <InviteOnlyNote />}
      {!!all?.length && (
        <ul className={styles.list}>
          {all.map((r) => (
            <Card as="li" key={`${r.ref.community}/${r.ref.round}`}>
              <h2 className={styles.listTitle}>{r.title}</h2>
              <p className={styles.listMeta}>{r.communityName}</p>
              <Button onClick={() => navigate(paths.roundPath(r.ref))}>{t('pilot.shared.rounds.open', 'Open')}</Button>
            </Card>
          ))}
        </ul>
      )}
      {/* Also when the rounds could not be read: one issue whose server is gone for good must not close this way. */}
      <StartRound withRound={starting || !all ? [] : all.map((r) => r.ref.community)} />
    </Frame>
  );
};

const Frame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useT();
  return (
    <>
      <RoundHeader title={t('pilot.shared.rounds.title', 'Your rounds')} />
      <main id="main" tabIndex={-1} className={styles.main}>
        <div className={styles.landing}>{children}</div>
      </main>
    </>
  );
};

/** Starting a round: in a community the person belongs to that has none, or in a new one. */
const StartRound: React.FC<{ withRound: string[] }> = ({ withRound }) => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { contracts, serverUrl, publicKey } = useAppSelector((s) => s.user);
  const properties = useAppSelector((s) => s.communities.communityProperties);
  // Starting a round is a real page, also when this list shows the sample round.
  const mine = useMemo(() => communitiesForMode(contracts, false), [contracts]);

  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    for (const c of mine) void dispatch(fetchGlokiEngageCommunityDetails({ serverUrl, publicKey, contractId: c.id }));
  }, [mine, serverUrl, publicKey, dispatch]);

  const free = mine.filter((c) => !withRound.some((id) => rules.sameAgent(id, c.id)));
  if (mine.length > 0 && free.length === 0) return null;
  return (
    <Section title={t('pilot.home.start.go', 'Start a round')}>
      {free.length === 0 ? (
        <>
          <p className={styles.words}>{t('pilot.home.start.needsCommunity', 'Do you want to organize a round? It needs a community for members only. Create the community, then start the round there.')}</p>
          <Button fullWidth variant="secondary" onClick={() => navigate('/create-community')}>{t('pilot.home.start.community', 'Create a community')}</Button>
        </>
      ) : (
        <>
          <p className={styles.words}>{t('pilot.home.start.body', 'Ask a question, set the dates, and invite people to write and vote.')}</p>
          <ul className={styles.list}>
            {free.map((c) => (
              <Card as="li" key={c.id}>
                <h3 className={styles.listTitle} dir="auto">{properties[c.id]?.name || t('community.fallbackName', 'Community')}</h3>
                <Button onClick={() => navigate(paths.createRoundPath(c.id))}>{t('pilot.home.start.go', 'Start a round')}</Button>
              </Card>
            ))}
          </ul>
          <Button variant="ghost" fullWidth onClick={() => navigate('/create-community')}>{t('pilot.home.start.another', 'Create another community')}</Button>
        </>
      )}
    </Section>
  );
};

export default PilotLanding;
