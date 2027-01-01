import React, { useState, useEffect } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import CollaborationFullView from '../../components/collaboration/CollaborationFullView';
import SuggestionDmView from '../../components/collaboration/SuggestionDmView';
import { useAppSelector } from '../../store/hooks';
import { getInitiative } from '../../services/contracts/initiative';
import { registerInitiativeHost, releaseInitiativeHost } from '../../services/contracts/glokiEngageInitiative';
import { useT } from '../../i18n';
import { isDemoDataMode } from '../../services/dataMode';
import type { InitiativeData } from '../../types/initiative';
import { TwoStatePage, DemoOnlyPage } from '../../components/shared';
import { useInitiativeFound } from '../../hooks/useInitiativeFound';
import NotFound from '../NotFound';
import PageUnreachable from '../PageUnreachable';
import IssuePage, { IssueLoading, IssueMembersOnly } from './IssuePage';
import { issueAccess, linkHost, type IssueAccess } from './IssuePage.access';
import { OpenJoinContext, openJoinPath, rememberOpenJoin } from '../../components/initiative/nowNext/join';

/** Renders the page only once the initiative is found in the page's data layer. */
const IfInitiativeFound: React.FC<{ initiativeId: string; loading?: React.ReactNode; children: React.ReactNode }> = ({
  initiativeId,
  loading,
  children,
}) => {
  // "Try again" starts the look-up over.
  const [attempt, setAttempt] = useState(0);
  return (
    <FoundGate key={attempt} initiativeId={initiativeId} retried={attempt > 0} loading={loading} onRetry={() => setAttempt((n) => n + 1)}>
      {children}
    </FoundGate>
  );
};

const FoundGate: React.FC<{
  initiativeId: string;
  retried: boolean;
  loading?: React.ReactNode;
  onRetry: () => void;
  children: React.ReactNode;
}> = ({
  initiativeId,
  retried,
  loading,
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
  if (found === 'loading') return <>{loading ?? null}</>;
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

/**
 * The issue page at its address: first who may read the issue and where it is
 * kept (IssuePage.access.ts: the community's list, then the link), then that it
 * exists, then the page. A stranger to a members-only community gets the
 * members-only screen; anyone may read an open community's issue.
 */
const IssueRoute: React.FC<{
  communityId: string;
  issueId: string;
  linkServer: string;
  linkAgent: string;
  focus?: 'causes';
  titleHint?: string;
}> = ({ communityId, issueId, linkServer, linkAgent, focus, titleHint }) => {
  // TwoStatePage has set the page's data layer.
  const demo = isDemoDataMode();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; access: IssueAccess } | null>(null);
  const key = [attempt, publicKey, communityId, issueId, linkServer, linkAgent].join(' ');

  useEffect(() => {
    if (demo || !publicKey) return undefined;
    let cancelled = false;
    void issueAccess(publicKey, communityId, issueId, linkHost(linkServer, linkAgent)).then((access) => {
      if (cancelled) {
        // Finding the issue also sent its calls to this community's node.
        releaseInitiativeHost(issueId, communityId);
        return;
      }
      // A kept answer: another community's page may have sent the issue's calls to its own node since.
      if (access.kind === 'open') registerInitiativeHost(issueId, access.host.server, access.host.agent, communityId);
      setAnswer({ key, access });
    });
    return () => {
      cancelled = true;
      releaseInitiativeHost(issueId, communityId);
    };
  }, [demo, publicKey, communityId, issueId, linkServer, linkAgent, key]);

  // A demo issue lives in the demo layer: nothing to look up.
  const access: IssueAccess | null = demo
    ? { kind: 'open', host: { server: linkServer, agent: linkAgent }, holdsCommunity: true, membersOnly: false }
    : answer?.key === key ? answer.access : null;

  // A reader of an open community's issue who has not joined it: every "Join" on the page, and on its
  // result's page, joins that community.
  const openJoin = access?.kind === 'open' && access.visitor ? openJoinPath(communityId, access.host, access.visitor) : null;
  useEffect(() => {
    if (openJoin) rememberOpenJoin(communityId, openJoin);
  }, [communityId, openJoin]);

  if (!access) return <IssueLoading communityId={communityId} />;
  if (access.kind === 'membersOnly') return <IssueMembersOnly communityId={communityId} />;
  if (access.kind === 'missing') return <NotFound />;
  if (access.kind === 'unreachable') return <PageUnreachable error={access.error} onRetry={() => setAttempt((n) => n + 1)} />;
  return (
    <OpenJoinContext.Provider value={openJoin}>
      <IfInitiativeFound
        initiativeId={issueId}
        loading={<IssueLoading communityId={communityId} title={titleHint} communityName={access.communityName} />}
      >
        <IssuePage
          // One page per issue: what the sections told the box never carries over to another issue.
          key={`${communityId}/${issueId}`}
          issueId={issueId}
          communityId={communityId}
          host={access.host.server}
          agent={access.host.agent}
          holdsCommunity={access.holdsCommunity}
          membersOnly={access.membersOnly}
          communityName={access.communityName}
          focus={focus}
          titleHint={titleHint}
          visitor={access.visitor}
        />
      </IfInitiativeFound>
    </OpenJoinContext.Provider>
  );
};

const InitiativeView: React.FC = () => {
  const { communityId = '', initiativeId = '', initiativeHostServer = '', initiativeHostAgent = '' } = useParams<{
    initiativeHostServer: string;
    initiativeHostAgent: string;
    communityId: string;
    initiativeId: string;
  }>();
  const location = useLocation();
  const state = location.state as { initiative?: InitiativeData; title?: string } | null;
  const initiative = state?.initiative;

  // Check if we're on a sub-route
  const isDiscussion = /\/discussion\/?$/.test(location.pathname);
  const isSuggest = location.pathname.endsWith('/suggest');
  const isCollaboration = location.pathname.endsWith('/collaboration');

  // Two states per URL (docs/DEMO_MODE.md): the issue page has both; suggest
  // and collaboration exist only as demos so far.
  if (isSuggest) {
    return (
      <DemoOnlyPage>
        <SuggestionDmView communityId={communityId} initiativeId={initiativeId} />
      </DemoOnlyPage>
    );
  }

  if (isCollaboration) {
    return (
      <DemoOnlyPage>
        <WithIssueWords initiativeId={initiativeId} from={initiative}>
          {(title) => (
            <CollaborationFullView
              title={title}
              collaborationId={initiativeId}
              communityId={communityId}
            />
          )}
        </WithIssueWords>
      </DemoOnlyPage>
    );
  }

  // The issue page; `/discussion` is the same page, landing on the Causes heading.
  return (
    <TwoStatePage>
      <IssueRoute
        key={`${communityId} ${initiativeId}`}
        communityId={communityId}
        issueId={initiativeId}
        linkServer={initiativeHostServer}
        linkAgent={initiativeHostAgent}
        focus={isDiscussion ? 'causes' : undefined}
        titleHint={state?.title || initiative?.title || undefined}
      />
    </TwoStatePage>
  );
};

export default InitiativeView;
