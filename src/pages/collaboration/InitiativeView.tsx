import React, { useState, useEffect } from 'react';
import { useParams, useLocation, Navigate } from 'react-router-dom';
import DiscussionStageView from '../../components/collaboration/DiscussionStageView';
import CollaborationFullView from '../../components/collaboration/CollaborationFullView';
import SuggestionDmView from '../../components/collaboration/SuggestionDmView';
import { useAppSelector } from '../../store/hooks';
import { getInitiative } from '../../services/contracts/initiative';
import { useT } from '../../i18n';
import { registerInitiativeHost } from '../../services/contracts/glokiEngageInitiative';
import type { InitiativeData } from '../../types/initiative';
import { TwoStatePage, DemoOnlyPage } from '../../components/shared';
import { useInitiativeFound } from '../../hooks/useInitiativeFound';
import NotFound from '../NotFound';
import PageUnreachable from '../PageUnreachable';

/** Renders the page only once the initiative is found in the page's data layer. */
const IfInitiativeFound: React.FC<{ initiativeId: string; children: React.ReactNode }> = ({ initiativeId, children }) => {
  // "Try again" starts the look-up over.
  const [attempt, setAttempt] = useState(0);
  return (
    <FoundGate key={attempt} initiativeId={initiativeId} retried={attempt > 0} onRetry={() => setAttempt((n) => n + 1)}>
      {children}
    </FoundGate>
  );
};

const FoundGate: React.FC<{ initiativeId: string; retried: boolean; onRetry: () => void; children: React.ReactNode }> = ({
  initiativeId,
  retried,
  onRetry,
  children,
}) => {
  const { found, error } = useInitiativeFound(initiativeId);
  // After "Try again" the pressed button is gone: keep focus in the page.
  useEffect(() => {
    if (retried) document.getElementById('main')?.focus({ preventScroll: true });
  }, [retried, found]);
  if (found === 'missing') return <NotFound />;
  // The node did not answer: not "Page not found", and there is a way to try again.
  if (found === 'error') return <PageUnreachable error={error} onRetry={onRetry} />;
  if (found === 'loading') return null;
  return <>{children}</>;
};

/** The issue's own title and text, for the page that shows them. Until they are
 *  read: what the link that led here carried, else "Loading the issue…". */
const WithIssueWords: React.FC<{
  initiativeId: string;
  from?: InitiativeData;
  children: (title: string, description: string) => React.ReactNode;
}> = ({ initiativeId, from, children }) => {
  const t = useT();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [words, setWords] = useState<{ id: string; title?: string; description?: string } | null>(null);

  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    let cancelled = false;
    // Maps the contract's `description` (the title) and `explanation` (the text).
    getInitiative(serverUrl, publicKey, initiativeId)
      .then((result) => {
        const d = result as { title?: unknown; description?: unknown };
        if (cancelled) return;
        setWords({
          id: initiativeId,
          title: typeof d.title === 'string' ? d.title : undefined,
          description: typeof d.description === 'string' ? d.description : undefined,
        });
      })
      .catch((err) => console.error('Failed to read the issue:', err));
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, initiativeId]);

  const read = words?.id === initiativeId ? words : null;
  const title = read?.title || from?.title || t('pathway.issue.loading', 'Loading the issue…');
  return <>{children(title, read?.description ?? from?.description ?? '')}</>;
};

const InitiativeView: React.FC = () => {
  const { communityId, initiativeId, initiativeHostServer, initiativeHostAgent } = useParams<{
    initiativeHostServer: string;
    initiativeHostAgent: string;
    communityId: string;
    initiativeId: string;
  }>();
  // Before any child reads the initiative: route every call to it through its
  // creator's node and agent (members don't join it). Idempotent, so safe in render.
  if (initiativeId && initiativeHostServer && initiativeHostAgent) {
    registerInitiativeHost(initiativeId, initiativeHostServer, initiativeHostAgent, communityId);
  }
  const location = useLocation();
  const initiative = (location.state as { initiative?: InitiativeData })?.initiative;

  // Check if we're on a sub-route
  const isDiscussion = location.pathname.endsWith('/discussion');
  const isSuggest = location.pathname.endsWith('/suggest');
  const isCollaboration = location.pathname.endsWith('/collaboration');

  // Two states per URL (docs/DEMO_MODE.md): the discussion has both; suggest
  // and collaboration exist only as demos so far.
  if (isSuggest) {
    return (
      <DemoOnlyPage>
        <SuggestionDmView communityId={communityId!} initiativeId={initiativeId!} />
      </DemoOnlyPage>
    );
  }

  if (isDiscussion) {
    return (
      <TwoStatePage>
        <IfInitiativeFound initiativeId={initiativeId!}>
          <WithIssueWords initiativeId={initiativeId!} from={initiative}>
            {(title, description) => (
              <DiscussionStageView
                key={initiativeId}
                title={title}
                description={description}
                communityId={communityId!}
                initiativeId={initiativeId!}
              />
            )}
          </WithIssueWords>
        </IfInitiativeFound>
      </TwoStatePage>
    );
  }

  if (isCollaboration) {
    return (
      <DemoOnlyPage>
        <WithIssueWords initiativeId={initiativeId!} from={initiative}>
          {(title) => (
            <CollaborationFullView
              title={title}
              collaborationId={initiativeId!}
              communityId={communityId!}
            />
          )}
        </WithIssueWords>
      </DemoOnlyPage>
    );
  }

  // Default / roadmap route → community page with card auto-expanded
  return (
    <Navigate
      to={`/community/${communityId}?initiative=${initiativeId}`}
      replace
    />
  );
};

export default InitiativeView;
