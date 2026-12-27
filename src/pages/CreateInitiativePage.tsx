import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { fetchCollaborations, fetchCommunityMembers } from '../store/slices/communitiesSlice';
import { createInitiative } from '../services/contracts/community';
import { isGlokiEngageCommunityContract } from '../services/contracts/glokiEngageCommunity';
import { createInitiativeOnChain } from '../services/contracts/glokiEngageInitiative';
import { afterIssueCreated } from '../services/push/onWrite';
import { checkProblem, EMPTY_PROBLEM, type ProblemCheck, type ProblemFormValue } from '../services/pathway/problemForm';
import { useI18n } from '../i18n';
import { Banner, Button, InfoDisclosure, StageStrip } from '../components/shared';
import ProblemFields from '../components/initiative/ProblemFields';
import { useOrganization } from '../hooks/useOrganization';
import { useDraft } from '../hooks/useDraft';
import { useVoteRuleNow } from '../hooks/useVoters';
import styles from './CreateInitiativePage.module.scss';
import { errorText } from '../services/errorText';
import { isDemoDataMode } from '../services/dataMode';
import { shareIssueLink } from '../components/initiative/nowNext/shareBasics';

// ─── Vocabulary (PLAN.md 3): the object is an "issue", its first step the
// problem. The single create verb is "Start" ("Start an issue"), never
// "Create". The five steps are Problem, Causes, Solutions, Vote, Mandate.

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The in-app address of an issue's page. */
const issuePath = (host: string, agent: string, communityId: string, issueId: string): string =>
  `/initiative/${encodeURIComponent(host)}/${encodeURIComponent(agent)}/${communityId}/${issueId}`;

/**
 * What happens to an issue, step by step (the (i) panel). These are W1-A's
 * step lines (PLAN.md 5.2), kept here in area `problem` until W1-A exports
 * its own; then the panel should use those.
 */
const StepLines: React.FC<{ communityId: string }> = ({ communityId }) => {
  const { t } = useI18n();
  // Who will vote on an issue started now; without an answer the Vote step says nothing of it.
  const voteRule = useVoteRuleNow(communityId);
  const lines: { id: string; name: string; line: string }[] = [
    {
      id: 'problem',
      name: t('stage.problem', 'Problem'),
      line: t('pathway.problem.howProblem', 'Members second it if they share the problem. It can move on when at least half of the members have seconded it.'),
    },
    {
      id: 'discussion',
      name: t('stage.discussion', 'Causes'),
      line: t('pathway.problem.howCauses', 'Members name what causes the problem and agree or disagree with each cause.'),
    },
    {
      id: 'proposals',
      name: t('stage.proposals', 'Solutions'),
      line: t('pathway.problem.howSolutions', 'Members add solutions and back the ones they want.'),
    },
    {
      id: 'vote',
      name: t('stage.vote', 'Vote'),
      line: voteRule === null
        ? ''
        : voteRule === 'verified'
        ? t('pathway.problem.howVoteVerified', 'Verified members give hearts to the solutions they want.')
        : t('pathway.problem.howVoteMembers', 'Members give hearts to the solutions they want.'),
    },
    {
      id: 'mandate',
      name: t('stage.mandate', 'Mandate'),
      line: t('pathway.problem.howMandate', "The solution with the most hearts becomes the community's mandate. If the vote is tied or nobody votes, there is no mandate."),
    },
  ];
  return (
    <>
      <ol className={styles.stepList}>
        {lines.map((l) => (
          <li key={l.id} className={styles.stepItem}>
            <span className={styles.stepName}>{l.name}</span>
            {l.line && <span className={styles.stepLine}>{l.line}</span>}
          </li>
        ))}
      </ol>
      <p className={styles.moverLine}>{t('pathway.problem.howMover', 'You will move it from one step to the next. It cannot go back a step.')}</p>
    </>
  );
};

const CreateInitiativePage: React.FC = () => {
  const { communityId = '' } = useParams<{ communityId: string }>();
  const [params] = useSearchParams();
  const fromId = params.get('from') ?? '';
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { t } = useI18n();
  const { isOrganization } = useOrganization();
  const { publicKey, serverUrl, contracts } = useAppSelector((s) => s.user);
  const community = contracts.find((c) => c.id === communityId);
  const isGlokiEngageCommunity = !!community && isGlokiEngageCommunityContract(community);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const membersLoading = useAppSelector((s) => !!s.communities.membersLoading[communityId]);
  const collaborations = useAppSelector((s) => s.communities.communityCollaborations[communityId]);
  // Null while the member list is not in: the form shows, and the button asks again before anything is sent.
  const isMember = Array.isArray(members) && publicKey ? members.some((m) => same(m, publicKey)) : Array.isArray(members) ? false : null;

  // Kept in this tab until the issue is started (a reload, a look elsewhere and back).
  const draft = useDraft<ProblemFormValue>(`community-${communityId}`, fromId ? `newIssue-${fromId}` : 'newIssue', EMPTY_PROBLEM);
  const [check, setCheck] = useState<ProblemCheck | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // `?from=<issue>`: a new issue from one whose vote had no winner (the mandate
  // page links it). Only an issue this community lists, and only into an empty form.
  const fromIssue = fromId ? collaborations?.find((c) => c.id === fromId && c.type === 'initiative') : undefined;
  useEffect(() => {
    if (!fromId || collaborations || !serverUrl || !publicKey || !communityId) return;
    void dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId }));
  }, [fromId, collaborations, serverUrl, publicKey, communityId, dispatch]);
  const prefilled = useRef('');
  useEffect(() => {
    if (!fromIssue || prefilled.current === fromIssue.id) return;
    prefilled.current = fromIssue.id;
    if (draft.hasText) return;
    const link = fromIssue.hostServer && fromIssue.hostAgent
      ? shareIssueLink({ server: fromIssue.hostServer, agent: fromIssue.hostAgent, communityId, issueId: fromIssue.id, demo: isDemoDataMode() })
      : '';
    draft.setValue({
      title: fromIssue.title ?? '',
      text: fromIssue.description ?? '',
      sources: link ? [link, ''] : [''],
      countries: [],
    });
  }, [fromIssue, draft, communityId]);

  /** The member list, read now if this page does not have it. Null when it cannot be read. */
  const memberList = async (): Promise<string[] | null> => {
    if (Array.isArray(members)) return members;
    if (!serverUrl || !publicKey) return null;
    const result = await dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
    return fetchCommunityMembers.fulfilled.match(result) && Array.isArray(result.payload.members) ? result.payload.members : null;
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);
    const checked = checkProblem(draft.value);
    setCheck(checked);
    setAttempt((n) => n + 1);
    if (!checked.value) return;
    if (!serverUrl || !publicKey || !communityId) {
      setError(t('common.notLoggedIn', 'Not logged in'));
      return;
    }

    setIsSubmitting(true);
    try {
      // A non-member's issue would be deployed and then refused by the community.
      const list = await memberList();
      if (!list) {
        setError(t('pathway.problem.memberCheckFailed', 'We could not check that you are a member of this community. Nothing was sent. Try again.'));
        return;
      }
      if (!list.some((m) => same(m, publicKey))) return; // The page now says to join first.

      let issueId: string;
      if (isGlokiEngageCommunity) {
        // The title is the contract's `description`, "why it matters" its `explanation`.
        issueId = await createInitiativeOnChain({ serverUrl, publicKey, communityId, details: checked.value });
        afterIssueCreated({ issueId, host: { server: serverUrl, agent: publicKey }, communityId });
      } else {
        issueId = await createInitiative(serverUrl, publicKey, communityId, {
          title: checked.value.description,
          description: checked.value.explanation,
          evidence: checked.value.links,
          countries: checked.value.countries,
        });
        // These communities send no events: the list is read again here.
        void dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId }));
      }
      draft.clear();
      // The new issue's own page; it was started by this person, on their node.
      navigate(issuePath(serverUrl, publicKey, communityId, issueId), { state: { issueStarted: true } });
    } catch (err) {
      console.error('[CreateInitiative] Submit failed:', err);
      setError(t('initiative.error.submitFailed', 'We could not confirm that your issue was posted. What you wrote is still here. {detail}', { detail: errorText(err, t) }));
    } finally {
      setIsSubmitting(false);
    }
  };

  // S33: an organisation does not start issues (see StageGate).
  if (isOrganization) {
    return (
      <div className={styles.page}>
        <Banner
          tone="info"
          title={t('gate.org.title', 'Organisations don’t take part here')}
          action={
            <Button size="sm" onClick={() => navigate('/organization')}>
              {t('gate.org.action', 'See finished mandates')}
            </Button>
          }
        >
          {t(
            'gate.org.body',
            'Discussing and voting are for people, each with an equal say. Organisations can read the communities that are open to anyone.',
          )}
        </Banner>
      </div>
    );
  }

  if (isMember === false && !membersLoading) {
    return (
      <div className={styles.page}>
        <Banner
          tone="info"
          action={
            <Button size="sm" onClick={() => navigate('/identity/join')}>
              {t('gate.join', 'Join in')}
            </Button>
          }
        >
          {t('pathway.problem.membersOnly', 'Only members can start an issue here. Join the community first.')}
        </Banner>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* The page title and back button are in the AppHeader. */}
      <StageStrip />

      <div className={styles.card}>
        <div className={styles.formTitleRow}>
          <h2>{t('initiative.formTitle', 'Your issue')}</h2>
          <InfoDisclosure
            className={styles.infoTrigger}
            size="md"
            label={t('initiative.howItWorks', 'What happens to an issue')}
          >
            <div className={styles.explainer}>
              <section className={styles.explainerSection}>
                <h3>{t('initiative.whatTitle', 'What is an issue?')}</h3>
                <p>
                  {t(
                    'initiative.whatBody',
                    'An issue starts with a problem you name. Members say if they share it, look for causes, suggest solutions and vote. The winning solution becomes a mandate.',
                  )}
                </p>
                <p>{t('initiative.whatBody2', 'Every member can follow each step.')}</p>
              </section>

              <section className={styles.explainerSection}>
                <h3>{t('pathway.problem.stepsTitle', 'What happens at each step')}</h3>
                <StepLines communityId={communityId} />
              </section>

              <section className={`${styles.explainerSection} ${styles.tips}`}>
                <h3>{t('initiative.tipsTitle', 'How to describe it well')}</h3>
                <p><strong>{t('initiative.tips.specific.lead', 'Be specific.')}</strong> {t('initiative.tips.specific.body', '"Climate change is bad" won\'t get traction. "Our neighbourhood lacks recycling infrastructure" will.')}</p>
                <p><strong>{t('initiative.tips.why.lead', 'Explain why it matters.')}</strong> {t('initiative.tips.why.body', 'Help your community understand the impact. Who is affected? What happens if nothing changes?')}</p>
                <p><strong>{t('initiative.tips.evidence.lead', 'Provide evidence.')}</strong> {t('initiative.tips.evidence.body', 'Link to articles, reports, data or first-hand accounts. They help people check what you say.')}</p>
                <p><strong>{t('initiative.tips.local.lead', 'Think locally.')}</strong> {t('initiative.tips.local.body', 'Choose something your community can act on.')}</p>
              </section>
            </div>
          </InfoDisclosure>
        </div>

        {fromIssue && (
          <p className={styles.fromLine}>{t('pathway.problem.fromNoWinner', 'Started from an issue whose vote had no winner.')}</p>
        )}

        <ProblemFields
          value={draft.value}
          onChange={draft.setValue}
          check={check}
          attempt={attempt}
          disabled={isSubmitting}
        />

        {error && <p className={styles.errorMessage} role="alert">{error}</p>}

        <Button
          size="lg"
          fullWidth
          className={styles.submit}
          loading={isSubmitting}
          onClick={() => void handleSubmit()}
        >
          {isSubmitting ? t('initiative.submitting', 'Submitting…') : t('initiative.start', 'Start an issue')}
        </Button>
      </div>
    </div>
  );
};

export default CreateInitiativePage;
