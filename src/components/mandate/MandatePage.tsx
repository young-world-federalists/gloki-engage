import React from 'react';
import { useParams } from 'react-router-dom';
import AppHeader from '../AppHeader';
import MandateCard from './MandateCard';
import MandateDocument from './MandateDocument';
import FollowUps from './FollowUps';
import SecretCount from './SecretCount';
import { MissedBallot, NotRead } from './SecretStanding';
import { useMandate } from '../../hooks/useMandate';
import { usePledges } from '../../hooks/usePledges';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { useIssueBack } from '../../hooks/useIssueBack';
import { useInitiativeHostReady } from '../../hooks/useInitiativeHostReady';
import { useInitiativeFound } from '../../hooks/useInitiativeFound';
import PageUnreachable from '../../pages/PageUnreachable';
import NotFound from '../../pages/NotFound';
import LiveStatusRegion from '../shared/LiveStatus';
import LoadingState from '../shared/LoadingState';
import EmptyState from '../shared/EmptyState';
import ErrorState from '../shared/ErrorState';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { isDemoDataMode } from '../../services/dataMode';
import { VOTERS, msgText } from '../../services/pathway/progressMessages';
import { useMembersOnly } from '../initiative/nowNext/shareBasics';
import { errorText } from '../../services/errorText';
import { useIssueMoverDetail } from '../../hooks/useIssueMovers';
import cs from '../../pages/Container.module.scss';
import styles from './MandatePage.module.scss';

/** Back as on the issue page: a result opened from a link goes to its community, or home for a reader who does not hold it. */
const useBack = (communityId = ''): (() => void) => {
  const held = useAppSelector((s) => !!communityId
    && (isDemoDataMode() || s.user.contracts.some((c) => c.id.toLowerCase() === communityId.toLowerCase())));
  return useIssueBack(communityId, held);
};

/**
 * The result of an issue, routed at `/mandate/:communityId/:mandateId/*` (`:mandateId` is the
 * issue's contract id). One column, one document (MandateDocument, in its print order), on both data
 * layers. `useMandate` reads the issue once, its pledges among the comments; `usePledges` is held
 * here so that every part names the same people the same way. Reading deploys nothing.
 */
// The page while it waits: the header and one loading line, never a blank page.
const MandateLoading: React.FC<{ communityId?: string }> = ({ communityId }) => {
  const back = useBack(communityId);
  return (
    <div className={cs.container}>
      <AppHeader showBack onBack={back} />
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
  const { ready, listError } = useInitiativeHostReady(props.communityId, props.mandateId);
  if (!ready) return <MandateLoading communityId={props.communityId} />;
  return <MandateIfFound {...props} listError={listError} />;
};

// Only a mandate found in the page's data layer renders (docs/DEMO_MODE.md):
// otherwise useMandate would fall back to the sample mandate for any id.
const MandateIfFound: React.FC<MandateRouteProps & { listError: unknown }> = ({ communityId, mandateId, retried, onRetry, listError }) => {
  const { t } = useI18n();
  const { found, error } = useInitiativeFound(mandateId);
  // The address holds no node, so a result is found only through a community the reader is in. Their
  // list of communities is in the app already; one that was not read says nothing.
  const notJoined = useAppSelector((s) => !isDemoDataMode() && !!communityId && s.user.digitalAgentProfileChecked && !s.user.error
    && !s.user.contracts.some((c) => c.id.toLowerCase() === communityId.toLowerCase()));
  // After "Try again" the pressed button is gone: keep focus in the page.
  React.useEffect(() => {
    if (retried) document.getElementById('main')?.focus({ preventScroll: true });
  }, [retried, found]);
  if (found === 'missing') {
    return notJoined ? (
      <NotFound
        title={t('council.r.missing.title', 'We could not open this result')}
        // A result's address names no node: only a community the reader is in says where it is kept.
        body={t('council.r.notIn.body', "It is from a community you have not joined, and this link alone cannot find it. Ask the person who sent it for the link to the issue: anyone can read an open community's issue and join from there. If the community is for members only, ask a member for an invitation.")}
      />
    ) : listError ? (
      // The community's list was not read, so nobody knows whether it holds this result.
      <PageUnreachable error={listError} onRetry={onRetry} />
    ) : <NotFound />;
  }
  // The node did not answer: not "Page not found", and there is a way to try again.
  if (found === 'error') return <PageUnreachable error={error} onRetry={onRetry} />;
  if (found === 'loading') return <MandateLoading communityId={communityId} />;
  return <MandatePageContent communityId={communityId} mandateId={mandateId} />;
};

const MandatePageContent: React.FC<{ communityId?: string; mandateId?: string }> = ({ communityId, mandateId }) => {
  const back = useBack(communityId);
  const { t, tn } = useI18n();
  const data = useMandate(mandateId, communityId);
  // The issue's own page on screen, like IssuePage: its shared snapshot (the news below the result) catches
  // up after lost events, and a reader whose node gets none has the page read again every minute.
  useIssueSnapshot(mandateId ?? '', { page: true });
  const { mandate, state, record, error } = data;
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

  // Under the result, or in its place while there is none (a secret vote only).
  const ofBallot = data.secretClosed && mandateId && (
    <div className={styles.screenOnly}>
      {data.missedBallot && <MissedBallot />}
      <SecretCount issueId={mandateId} communityId={communityId ?? ''} state={state} record={state === 'ready' ? record : null} refresh={data.refresh} />
    </div>
  );

  // A real page with nothing to show yet says so. It never fills the gap with a sample.
  if (state !== 'ready' || !record) {
    return (
      <div className={cs.container}>
        <AppHeader showBack onBack={back} title={mandate.title || undefined} />
        <main id="main" tabIndex={-1} className={cs.content}>
          {(state === 'loading' || state === 'sample' || (state === 'ready' && !record)) && <LoadingState className={styles.loading} />}
          {state === 'noResult' && (
            <EmptyState
              title={t('mandate.real.noResultTitle', 'No result yet')}
              message={t('mandate.real.noResult', 'This issue has no result yet. It shows here after the vote.')}
            />
          )}
          {state === 'counting' && (
            <EmptyState
              title={t('council.v.countingTitle', 'Voting has closed')}
              message={t('council.v.counting', 'The ballot boxes are opening the ballots. The result shows here by itself, nobody has to publish it.')}
            />
          )}
          {state === 'uncounted' && (
            <EmptyState
              title={t('council.v.countingTitle', 'Voting has closed')}
              message={t('council.v.uncounted', 'The ballot boxes did not open the ballots in time, so this vote has no result.')}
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
          {(state === 'unread' || state === 'unusable') && <NotRead state={state} onRetry={data.refresh} />}
          {ofBallot}
        </main>
      </div>
    );
  }

  // A vote with no winner (a tie, nobody voted, no hearts given): the document then says so and how
  // the vote went. Nothing to agree with, count or pledge.
  const won = record.outcome === 'winner';

  return (
    <div className={cs.container}>
      <AppHeader showBack onBack={back} />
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
          {ofBallot}
          {/* Off paper: the printed record is the vote's. With a winner it stands inside the document. */}
          {!won && mandateId && (
            <div className={styles.screenOnly}>
              <FollowUps issueId={mandateId} communityId={communityId ?? ''} level={2} />
            </div>
          )}
        </div>
        <LiveStatusRegion />
      </main>
    </div>
  );
};

export default MandatePage;
