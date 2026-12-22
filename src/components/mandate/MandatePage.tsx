import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppHeader from '../AppHeader';
import MandateCard, { MANDATE_DOC_ANCHOR_ID } from './MandateCard';
import MandateDocument from './MandateDocument';
import AdoptionFramework from './AdoptionFramework';
import MandateBacking from './MandateBacking';
import RatificationPanel from './RatificationPanel';
import { useMandate } from '../../hooks/useMandate';
import { useLiveBackers } from '../../hooks/useLiveBackers';
import { useInitiativeHostReady } from '../../hooks/useInitiativeHostReady';
import { useInitiativeFound } from '../../hooks/useInitiativeFound';
import PageUnreachable from '../../pages/PageUnreachable';
import NotFound from '../../pages/NotFound';
import LoadingState from '../shared/LoadingState';
import EmptyState from '../shared/EmptyState';
import ErrorState from '../shared/ErrorState';
import { useT } from '../../i18n';
import { useDemoMode } from '../../hooks/useDemoMode';
import { errorText } from '../../services/errorText';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchInitiativeStage } from '../../store/slices/communitiesSlice';
import cs from '../../pages/Container.module.scss';
import { bareTitle } from '../../utils/bareTitle';
import styles from './MandatePage.module.scss';

/**
 * Lane E — Mandate & Impact. Routed at `/mandate/:communityId/:mandateId/*`.
 *
 * The published Mandate artifact (E1) + adoption framework (E2). `useMandate`
 * derives the articles/indicators from the winning solution's spine (S6 consume),
 * falling back to the hand-authored fixture. FOR OURI: `:mandateId` is the
 * initiative contract id; the derivation reads the same qv/approval contracts the
 * vote card uses (see useMandate).
 */
// The page while it waits: the header and one loading line, never a blank page.
const MandateLoading: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className={cs.container}>
      <AppHeader showBack onBack={() => navigate(-1)} />
      <main id="main" tabIndex={-1} className={cs.content}>
        <LoadingState className={styles.loading} />
      </main>
    </div>
  );
};

const MandatePage: React.FC = () => {
  const { communityId, mandateId } = useParams<{ communityId: string; mandateId: string }>();
  // "Try again" starts the whole look-up over (host, then the mandate itself).
  const [attempt, setAttempt] = React.useState(0);
  return (
    <MandateRoute
      key={attempt}
      communityId={communityId}
      mandateId={mandateId}
      retried={attempt > 0}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  );
};

interface MandateRouteProps {
  communityId?: string;
  mandateId?: string;
  retried: boolean;
  onRetry: () => void;
}

const MandateRoute: React.FC<MandateRouteProps> = (props) => {
  // The mandate is an initiative contract on its creator's node; learn where
  // before any read (the URL doesn't carry the host).
  const hostReady = useInitiativeHostReady(props.communityId, props.mandateId);
  if (!hostReady) return <MandateLoading />;
  return <MandateIfFound {...props} />;
};

// Only a mandate found in the page's data layer renders (docs/DEMO_MODE.md):
// otherwise useMandate would fall back to the sample mandate for any id.
const MandateIfFound: React.FC<MandateRouteProps> = ({ communityId, mandateId, retried, onRetry }) => {
  const { found, error } = useInitiativeFound(mandateId);
  // After "Try again" the pressed button is gone: keep focus in the page.
  React.useEffect(() => {
    if (retried) document.getElementById('main')?.focus({ preventScroll: true });
  }, [retried, found]);
  if (found === 'missing') return <NotFound />;
  // The node did not answer: not "Page not found", and there is a way to try again.
  if (found === 'error') return <PageUnreachable error={error} onRetry={onRetry} />;
  if (found === 'loading') return <MandateLoading />;
  return <MandatePageContent communityId={communityId} mandateId={mandateId} />;
};

const MandatePageContent: React.FC<{ communityId?: string; mandateId?: string }> = ({ communityId, mandateId }) => {
  const navigate = useNavigate();
  const [ratifyToken, setRatifyToken] = React.useState(0);
  const t = useT();
  const demo = useDemoMode();
  const { mandate: read, state, voteTied, tiedWith, error } = useMandate(mandateId, communityId, ratifyToken);
  // A tie has no winner: the decision row says so and names the solutions that share first place.
  const mandate = React.useMemo(() => {
    if (!voteTied || tiedWith.length < 2) return read;
    const tie = t('mandate.tied', 'Tied: {a} and {b}', { a: tiedWith.slice(0, -1).map(bareTitle).join(', '), b: bareTitle(tiedWith[tiedWith.length - 1]) });
    return { ...read, provenance: { ...read.provenance, voteWinner: tie } };
  }, [read, voteTied, tiedWith, t]);
  const [backingOpen, setBackingOpen] = React.useState(false);
  // One live read, shared by the hero card and the backing panel below it, so
  // the page can never show two different backer counts (S33 review).
  const liveBackers = useLiveBackers(mandateId, backingOpen ? 1 : 0);
  // The sample's own figure only on a demo page: a real page shows the live count or no row.
  const backers = liveBackers ?? (demo ? mandate.provenance.convictionBackers : undefined);
  // The community's name, from what the store already holds (no read of its own):
  // its properties, else the name on the signed-in person's own list.
  const communityName = useAppSelector(
    (s) => s.communities.communityProperties?.[communityId ?? '']?.name || s.user.contracts?.find((c) => c.id === communityId)?.name,
  ) as string | undefined;
  const backingRef = React.useRef<HTMLDivElement>(null);

  // Real layer: has the issue's vote ended? Read once when the page opens (the store may hold
  // a stage from before the author ended the vote). An empty result is "no mandate yet" while
  // the vote is on, and "no winner" once it has ended.
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const stage = useAppSelector((s) => s.communities.initiativeStages[mandateId ?? '']);
  const [stageRead, setStageRead] = React.useState(false);
  React.useEffect(() => {
    if (demo || !mandateId || !serverUrl || !publicKey) return;
    let cancelled = false;
    void dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: mandateId })).then(() => {
      if (!cancelled) setStageRead(true);
    });
    return () => {
      cancelled = true;
    };
  }, [demo, mandateId, serverUrl, publicKey, dispatch]);
  // A tie is read as a result, so it needs no stage; an empty result does.
  const noWinner = !demo && ((state === 'ready' && voteTied) || (state === 'noResult' && stageRead && stage === 'mandate'));
  const waitForStage = !demo && state === 'noResult' && !stageRead;

  // A saved PDF takes its name from the tab title. (After AppHeader's own effect, which runs first.)
  React.useEffect(() => {
    if (!mandate.title) return;
    document.title = `${mandate.title} | Gloki`;
    return () => {
      document.title = 'Gloki';
    };
  }, [mandate.title]);

  // Printing in the light theme is done once for the whole app (hooks/useTheme.ts, installPrintTheme).

  const onViewFull = () => {
    const el = document.getElementById(MANDATE_DOC_ANCHOR_ID);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // S33: backing happens HERE now. It used to navigate to the community page and
  // lean on the initiative card auto-expanding into MandateStage — the same
  // control, three screens away. The panel below resolves the same shared
  // conviction contract, so this is one surface moved, not a second copy.
  const onShowSupport = () => {
    setBackingOpen(true);
    // Let the panel render before scrolling to it.
    window.requestAnimationFrame(() => {
      backingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // A vote that ended with no winner published no mandate: say so plainly, in the recap's words.
  // Nothing to back, nothing to ratify.
  if (noWinner) {
    const tie = voteTied && tiedWith.length > 1
      ? t('mandate.tied', 'Tied: {a} and {b}', { a: tiedWith.slice(0, -1).map(bareTitle).join(', '), b: bareTitle(tiedWith[tiedWith.length - 1]) })
      : '';
    const why = voteTied
      ? `${t('pathway.mandate.recapTied', 'The vote was tied, so there is no mandate.')}${tie ? ` ${tie}` : ''}`
      : mandate.provenance.voters === 0
        ? t('pathway.mandate.recapEmpty', 'Nobody voted, so there is no mandate.')
        : t('pathway.mandate.recapNoWinner', 'No solution won, so there is no mandate.');
    return (
      <div className={cs.container}>
        <AppHeader showBack onBack={() => navigate(-1)} title={mandate.title || undefined} />
        <main id="main" tabIndex={-1} className={cs.content}>
          <EmptyState title={t('pathway.mandate.noWinnerTitle', 'The vote ended with no winner')} message={why} />
        </main>
      </div>
    );
  }

  // A real page with nothing to show yet says so. It never fills the gap with a sample.
  if (state === 'loading' || state === 'noResult' || state === 'error') {
    return (
      <div className={cs.container}>
        <AppHeader showBack onBack={() => navigate(-1)} title={mandate.title || undefined} />
        <main id="main" tabIndex={-1} className={cs.content}>
          {(state === 'loading' || waitForStage) && <LoadingState className={styles.loading} />}
          {state === 'noResult' && !waitForStage && (
            <EmptyState
              title={t('mandate.real.noResultTitle', 'No mandate yet')}
              message={t('mandate.real.noResult', 'This issue has no result yet. The mandate shows here after the vote.')}
            />
          )}
          {state === 'error' && (
            <ErrorState
              message={t('mandate.real.loadFailed', 'The mandate did not load. {detail}', { detail: errorText(error, t) })}
              onRetry={() => setRatifyToken((n) => n + 1)}
            />
          )}
        </main>
      </div>
    );
  }

  return (
    <div className={`${cs.container} ${styles.wide}`}>
      <AppHeader showBack onBack={() => navigate(-1)} />

      <main id="main" tabIndex={-1} className={cs.content}>
        <div className={cs.main}>
          <div className={styles.page}>
            <div className={styles.aside}>
            <MandateCard mandate={mandate} communityId={communityId ?? ''} mandateId={mandateId ?? ''} communityName={communityName || undefined} backers={backers} onShowSupport={onShowSupport} onViewFull={onViewFull} />
            {mandateId && (
              <div ref={backingRef} className={styles.backingAnchor}>
                <MandateBacking
                  mandateId={mandateId}
                  communityId={communityId ?? ''}
                  backers={backers}
                  expanded={backingOpen}
                  onToggle={() => setBackingOpen((v) => !v)}
                />
              </div>
            )}
            </div>
            <div className={styles.body}>
            {mandateId && (
              <RatificationPanel
                initiativeId={mandateId}
                mandate={mandate}
                onSaved={() => setRatifyToken((n) => n + 1)}
              />
            )}
            <div id={MANDATE_DOC_ANCHOR_ID} className={styles.docAnchor}>
              <MandateDocument mandate={mandate} />
            </div>
            <AdoptionFramework mandateId={demo ? mandate.id : (mandateId ?? '')} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default MandatePage;
