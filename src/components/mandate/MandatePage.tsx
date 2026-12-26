import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppHeader from '../AppHeader';
import MandateCard from './MandateCard';
import AdoptionFramework from './AdoptionFramework';
import MandateDocument from './MandateDocument';
import FollowUps from './FollowUps';
import { useMandate } from '../../hooks/useMandate';
import { usePledges } from '../../hooks/usePledges';
import { useInitiativeHostReady } from '../../hooks/useInitiativeHostReady';
import { useInitiativeFound } from '../../hooks/useInitiativeFound';
import PageUnreachable from '../../pages/PageUnreachable';
import NotFound from '../../pages/NotFound';
import LiveStatusRegion from '../shared/LiveStatus';
import LoadingState from '../shared/LoadingState';
import EmptyState from '../shared/EmptyState';
import ErrorState from '../shared/ErrorState';
import { useI18n } from '../../i18n';
import { VOTERS, msgText } from '../../services/pathway/progressMessages';
import { isShortIssue } from '../../services/pathway/shortPath';
import { useDemoMode } from '../../hooks/useDemoMode';
import { useMembersOnly } from '../initiative/nowNext/shareBasics';
import { errorText } from '../../services/errorText';
import { useIssueMoverDetail } from '../../hooks/useIssueMovers';
import cs from '../../pages/Container.module.scss';
import styles from './MandatePage.module.scss';

/**
 * The result of an issue, routed at `/mandate/:communityId/:mandateId/*` (`:mandateId` is the
 * issue's contract id). One column, one document (MandateDocument, in its print order), on both data
 * layers. `useMandate` reads the issue once, its pledges among the comments; `usePledges` is held
 * here so that every part names the same people the same way. Reading deploys nothing.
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
  const { t, tn } = useI18n();
  const data = useMandate(mandateId, communityId);
  const { mandate, state, record, error } = data;
  const demo = useDemoMode();
  const short = isShortIssue(data.properties);
  const pledges = usePledges(mandateId ?? '', communityId ?? '', data);
  // The issue's authors may start a new issue from a vote that ended with no winner.
  const { isMover } = useIssueMoverDetail(mandateId ?? '');
  const membersOnly = useMembersOnly(communityId ?? '');

  // A saved PDF takes its name from the tab title. (After AppHeader's own effect, which runs first.)
  React.useEffect(() => {
    if (!mandate.title) return;
    document.title = `${mandate.title} | Gloki`;
    return () => {
      document.title = 'Gloki';
    };
  }, [mandate.title]);

  // Printing in the light theme is done once for the whole app (hooks/useTheme.ts, installPrintTheme).

  // A real page with nothing to show yet says so. It never fills the gap with a sample.
  if (state !== 'ready' || !record) {
    return (
      <div className={cs.container}>
        <AppHeader showBack onBack={() => navigate(-1)} title={mandate.title || undefined} />
        <main id="main" tabIndex={-1} className={cs.content}>
          {(state === 'loading' || state === 'sample' || (state === 'ready' && !record)) && <LoadingState className={styles.loading} />}
          {state === 'noResult' && (
            <EmptyState
              title={t('mandate.real.noResultTitle', 'No result yet')}
              message={t('mandate.real.noResult', 'This issue has no result yet. It shows here after the vote.')}
            />
          )}
          {state === 'noList' && (
            <ErrorState message={msgText(t, tn, VOTERS.unread())} onRetry={data.refresh} />
          )}
          {state === 'error' && (
            <ErrorState
              message={t('mandate.real.loadFailed', 'The result did not load. {detail}', { detail: errorText(error, t) })}
              onRetry={data.refresh}
            />
          )}
        </main>
      </div>
    );
  }

  // A vote with no winner (a tie, nobody voted, no hearts given): the document then says so and how
  // the vote went. Nothing to agree with, count or pledge.
  const won = record.outcome === 'winner';

  return (
    <div className={cs.container}>
      <AppHeader showBack onBack={() => navigate(-1)} />
      <main id="main" tabIndex={-1} className={cs.content}>
        <div className={styles.page}>
          <MandateDocument
            data={data}
            issueId={mandateId ?? ''}
            communityId={communityId ?? ''}
            pledges={pledges}
            share={(
              <MandateCard title={mandate.title} record={record} community={data.communityName} membersOnly={membersOnly} communityId={communityId ?? ''} mandateId={mandateId ?? ''} />
            )}
            canStartFrom={isMover}
          />
          {/* Off paper: the printed record is the vote's. With a winner it stands inside the document. */}
          {!won && mandateId && (
            <div className={styles.screenOnly}>
              <FollowUps issueId={mandateId} communityId={communityId ?? ''} level={2} />
            </div>
          )}
          {/* Designed, not built: the sample list of organisations, on the demo page of an older issue only. */}
          {won && demo && !short && mandateId && (
            <div className={styles.screenOnly}><AdoptionFramework mandateId={mandateId} /></div>
          )}
        </div>
        <LiveStatusRegion />
      </main>
    </div>
  );
};

export default MandatePage;
