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
import NotFound from '../../pages/NotFound';
import LoadingState from '../shared/LoadingState';
import EmptyState from '../shared/EmptyState';
import ErrorState from '../shared/ErrorState';
import { useT } from '../../i18n';
import { useDemoMode } from '../../hooks/useDemoMode';
import { errorText } from '../../services/errorText';
import { useAppSelector } from '../../store/hooks';
import cs from '../../pages/Container.module.scss';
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
  // The mandate is an initiative contract on its creator's node; learn where
  // before any read (the URL doesn't carry the host).
  const hostReady = useInitiativeHostReady(communityId, mandateId);
  if (!hostReady) return <MandateLoading />;
  return <MandateIfFound communityId={communityId} mandateId={mandateId} />;
};

// Only a mandate found in the page's data layer renders (docs/DEMO_MODE.md):
// otherwise useMandate would fall back to the sample mandate for any id.
const MandateIfFound: React.FC<{ communityId?: string; mandateId?: string }> = ({ communityId, mandateId }) => {
  const found = useInitiativeFound(mandateId);
  if (found === 'missing') return <NotFound />;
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
    const tie = t('mandate.tied', 'Tied: {a} and {b}', { a: tiedWith.slice(0, -1).join(', '), b: tiedWith[tiedWith.length - 1] });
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

  // A saved PDF takes its name from the tab title. (After AppHeader's own effect, which runs first.)
  React.useEffect(() => {
    if (!mandate.title) return;
    document.title = `${mandate.title} | Gloki`;
    return () => {
      document.title = 'Gloki';
    };
  }, [mandate.title]);

  // Paper is light: print in the light theme whatever the app's theme, then put it back.
  React.useEffect(() => {
    const root = document.documentElement;
    let before: string | null | undefined;
    const toLight = () => {
      before = root.getAttribute('data-theme');
      root.setAttribute('data-theme', 'light');
    };
    const restore = () => {
      if (before === undefined) return;
      if (before === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', before);
      before = undefined;
    };
    window.addEventListener('beforeprint', toLight);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', toLight);
      window.removeEventListener('afterprint', restore);
      restore();
    };
  }, []);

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

  // A real page with nothing to show yet says so. It never fills the gap with a sample.
  if (state === 'loading' || state === 'noResult' || state === 'error') {
    return (
      <div className={cs.container}>
        <AppHeader showBack onBack={() => navigate(-1)} title={mandate.title || undefined} />
        <main id="main" tabIndex={-1} className={cs.content}>
          {state === 'loading' && <LoadingState className={styles.loading} />}
          {state === 'noResult' && (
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
