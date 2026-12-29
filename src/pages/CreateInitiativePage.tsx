import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { fetchCollaborations, fetchCommunityMembers } from '../store/slices/communitiesSlice';
import { createInitiative } from '../services/contracts/community';
import { isGlokiEngageCommunityContract } from '../services/contracts/glokiEngageCommunity';
import { createInitiativeOnChain, IssueNotStarted, IssueStartedBefore } from '../services/contracts/glokiEngageInitiative';
import { afterIssueCreated } from '../services/push/onWrite';
import { checkProblem, EMPTY_PROBLEM, type ProblemCheck, type ProblemFormValue } from '../services/pathway/problemForm';
import { addTimetable, TimetableRefused } from '../services/contracts/timetable';
import type { Timetable } from '../services/pathway/shortPath';
import { forgetPendingTimetable, keepPendingTimetable } from '../services/pathway/pendingTimetable';
import { clearDraft } from '../services/drafts';
import { useI18n } from '../i18n';
import { attachForm, isPosting, startPosting, watchPostings } from '../services/issuePosting';
import { failureText } from '../services/lostAnswer';
import { Banner, Button, InfoDisclosure, StageStrip, useToast } from '../components/shared';
import { RESULT_LABEL } from '../components/community/stageMeta';
import ProblemFields from '../components/initiative/ProblemFields';
import TimetableFields from '../components/initiative/TimetableFields';
import { EMPTY_TIMETABLE, timetableFrom, type TimetableFormValue, type TimetableRefusal } from '../components/initiative/timetableForm';
import { useOrganization } from '../hooks/useOrganization';
import { useDraft } from '../hooks/useDraft';
import { useVoteRuleNow } from '../hooks/useVoters';
import styles from './CreateInitiativePage.module.scss';
import { errorText } from '../services/errorText';
import { isDemoDataMode } from '../services/dataMode';
import { shareIssueLink } from '../components/initiative/nowNext/shareBasics';

// ─── Vocabulary (PLAN.md 3): the object is an "issue", its first step the
// problem. The single create verb is "Start" ("Start an issue"), never
// "Create". Every issue started here gets a timetable, so it has three steps
// (Problem, Solutions, Vote) and a Result (docs/SHORT_PATHWAY.md).

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The in-app address of an issue's page. */
const issuePath = (host: string, agent: string, communityId: string, issueId: string): string =>
  `/initiative/${encodeURIComponent(host)}/${encodeURIComponent(agent)}/${communityId}/${issueId}`;

/**
 * What happens to an issue, step by step (the (i) panel): the three steps of a
 * short issue, which every issue started here is, then its result.
 */
const StepLines: React.FC<{ communityId: string }> = ({ communityId }) => {
  const { t } = useI18n();
  // Who will vote on an issue started now; without an answer the Vote step says nothing of it.
  const voteRule = useVoteRuleNow(communityId);
  const lines: { id: string; name: string; line: string }[] = [
    {
      id: 'problem',
      name: t('stage.problem', 'Problem'),
      line: t('council.p.step.problem', 'Members say if the problem matters to them and name its causes. Solutions can open once one in five members, and at least two, besides the person who started it, say it matters.'),
    },
    {
      id: 'proposals',
      name: t('stage.proposals', 'Solutions'),
      line: t('council.p.step.solutions', 'Members add solutions and back the ones they want.'),
    },
    {
      id: 'vote',
      name: t('stage.vote', 'Vote'),
      line: voteRule === null
        ? ''
        : voteRule === 'verified'
        ? t('council.p.step.voteVerified', 'Verified members give hearts to the solutions they want.')
        : t('council.p.step.vote', 'Members give hearts to the solutions they want.'),
    },
    {
      id: 'mandate',
      name: t(RESULT_LABEL.labelKey, RESULT_LABEL.labelDefault),
      line: t('council.p.step.result.line', 'Everyone sees which solution got the most hearts and who will do what. If the vote is tied or nobody votes, no solution wins.'),
    },
  ];
  return (
    <>
      <ol className={styles.stepList}>
        {lines.map((l) => (
          <li key={l.id} className={l.id === 'mandate' ? `${styles.stepItem} ${styles.resultItem}` : styles.stepItem}>
            <span className={styles.stepName}>{l.name}</span>
            {l.line && <span className={styles.stepLine}>{l.line}</span>}
          </li>
        ))}
      </ol>
      <p className={styles.moverLine}>{t('pathway.problem.howMover', 'You will move it from one step to the next. It cannot go back a step.')}</p>
    </>
  );
};

/** An issue that is posted while its dates are not saved. */
interface Undated {
  issueId: string;
  timetable: Timetable;
  /** The last try's reason, for the reader; '' before a second try. */
  error: string;
  /** Someone moved the issue on: no dates can be added any more. */
  leftProblem: boolean;
}

/** How a posting ended: for the form if it is on screen, else for a toast. */
type PostingEnd =
  | { state: 'posted'; issueId: string }
  | { state: 'undated'; undated: Undated }
  /** An earlier try had posted it, with other words. Nothing was sent now. */
  | { state: 'before'; issueId: string }
  | { state: 'notMember' }
  | { state: 'failed'; error: string };

/**
 * In place of the form once the issue is posted and its dates were not saved.
 * Nothing here can start an issue: the only ways on are saving the dates of the
 * one that exists, and going to it.
 */
const DatesUnsaved: React.FC<{ undated: Undated; saving: boolean; onSave: () => void; onGo: () => void }> = ({ undated, saving, onSave, onGo }) => {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  // The form and its pressed button are gone: the focus goes to what happened, and again when dates are no longer possible.
  useEffect(() => {
    heading.current?.focus();
  }, [undated.leftProblem]);
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <h2 ref={heading} tabIndex={-1} className={styles.unsavedTitle}>
          {t('council.p.create.unsavedTitle', 'Your issue is posted, but its dates were not saved')}
        </h2>
        <p className={styles.unsavedBody}>
          {undated.leftProblem
            ? t('council.p.create.leftProblem', 'The issue has moved on, so dates can no longer be added.')
            : t('council.p.create.unsavedBody', 'Try again to save them. Without dates, the issue has five steps and no timetable, and dates cannot be added after it leaves the Problem step.')}
        </p>
        {/* Kept in the page, so a second failure is read out. */}
        <div role="alert">
          {undated.error && !undated.leftProblem && !saving && <p className={styles.errorMessage}>{undated.error}</p>}
        </div>
        <div className={styles.unsavedActions}>
          {!undated.leftProblem && (
            <Button size="lg" fullWidth loading={saving} onClick={onSave}>
              {t('council.p.create.retry', 'Save the dates')}
            </Button>
          )}
          <Button size="lg" fullWidth variant={undated.leftProblem ? 'primary' : 'secondary'} disabled={saving} onClick={onGo}>
            {t('council.p.create.without', 'Go on without dates')}
          </Button>
        </div>
      </div>
    </div>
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
  const draftOf = `community-${communityId}`;
  const issueForm = fromId ? `newIssue-${fromId}` : 'newIssue';
  const draft = useDraft<ProblemFormValue>(draftOf, issueForm, EMPTY_PROBLEM);
  const datesForm = fromId ? `timetable-${fromId}` : 'timetable';
  // Its own form: an issue's text alone says whether the form is empty (`prefilled` below).
  const dates = useDraft<TimetableFormValue>(draftOf, datesForm, EMPTY_TIMETABLE);
  const [check, setCheck] = useState<ProblemCheck | null>(null);
  const [datesRefusal, setDatesRefusal] = useState<TimetableRefusal | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Not this component's own: the form may be left and opened again while its issue is posted (issuePosting.ts).
  const postingKey = [publicKey, communityId, issueForm].join(' ').toLowerCase();
  const isSubmitting = useSyncExternalStore(watchPostings, () => isPosting(postingKey));
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  // The issue is posted and its dates are not: this takes the form's place for good.
  const [undated, setUndated] = useState<Undated | null>(null);
  // An earlier try had posted the issue with other words: its id, to open it.
  const [postedBefore, setPostedBefore] = useState<string | null>(null);

  // `?from=<issue>`: a new issue from an earlier one (a vote with no winner, or a
  // result whose review day has come). Only an issue this community lists, and only into an empty form.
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

  /** To the issue's own page; it was started by this person, on their node. */
  const goToIssue = (issueId: string) => {
    if (!serverUrl || !publicKey) return;
    navigate(issuePath(serverUrl, publicKey, communityId, issueId), { state: { issueStarted: true } });
  };

  /** Gives the posted issue its dates. */
  const saveDates = async (issueId: string, timetable: Timetable, again: boolean): Promise<PostingEnd> => {
    if (!serverUrl || !publicKey) return { state: 'posted', issueId };
    // Kept in this browser until the dates are saved: after a reload the issue's page offers them again.
    keepPendingTimetable(publicKey, issueId, timetable);
    try {
      await addTimetable(serverUrl, publicKey, issueId, timetable);
      forgetPendingTimetable(publicKey, issueId);
      return { state: 'posted', issueId };
    } catch (err) {
      console.error('[CreateInitiative] The timetable was not saved:', err);
      return {
        state: 'undated',
        undated: {
          issueId,
          timetable,
          error: again ? errorText(err, t) : '',
          leftProblem: err instanceof TimetableRefused && err.why === 'leftProblem',
        },
      };
    }
  };

  /** On without dates, on purpose (or because none can be added any more): the issue's page does not ask again. */
  const goWithoutDates = (issueId: string) => {
    if (publicKey) forgetPendingTimetable(publicKey, issueId);
    goToIssue(issueId);
  };

  const postedBeforeWords = t(
    'council.p.create.postedBefore',
    'Your issue was already posted by an earlier try, with the words you had then. Open it to edit them. To post what is written here as another issue, press "Start an issue" again.',
  );

  /** The end of a posting while this form is on screen, also of one started before it was left and opened again. */
  const onEnd = (end: PostingEnd) => {
    if (end.state === 'failed') setError(end.error);
    if (end.state === 'before') setPostedBefore(end.issueId);
    if (end.state === 'undated') setUndated(end.undated);
    if (end.state === 'posted') goToIssue(end.issueId);
    if (end.state === 'posted' || end.state === 'undated') {
      draft.clear();
      dates.clear();
    }
  };
  const onEndNow = useRef(onEnd);
  useEffect(() => {
    onEndNow.current = onEnd;
  });
  useEffect(() => attachForm<PostingEnd>(postingKey, (end) => onEndNow.current(end)), [postingKey]);

  /** Its end once the person has gone elsewhere: said there, and nobody is taken anywhere. */
  const sayAway = (end: PostingEnd) => {
    const failed = end.state === 'failed' || end.state === 'notMember';
    toast.show({
      tone: failed ? 'error' : end.state === 'posted' ? 'success' : 'info',
      ...(end.state === 'before' ? { durationMs: 12_000 } : {}),
      message:
        end.state === 'failed' ? end.error
        : end.state === 'notMember' ? t('pathway.problem.membersOnly', 'Only members can start an issue here. Join the community first.')
        : end.state === 'before' ? postedBeforeWords
        : end.state === 'undated' ? t('council.p.create.unsavedTitle', 'Your issue is posted, but its dates were not saved')
        : t('council.p.create.startedShort', 'Your issue is posted. Members can say if it matters to them now.'),
    });
  };

  const handleRetry = () => {
    if (!undated) return;
    const { issueId, timetable } = undated;
    startPosting(postingKey, () => saveDates(issueId, timetable, true), sayAway);
  };

  const handleSubmit = () => {
    if (isPosting(postingKey) || undated) return;
    setError(null);
    setPostedBefore(null);
    const checked = checkProblem(draft.value);
    const planned = timetableFrom(dates.value, Date.now());
    setCheck(checked);
    setDatesRefusal(planned.ok ? null : planned.why);
    setAttempt((n) => n + 1);
    const details = checked.value;
    if (!details || !planned.ok) return;
    if (!serverUrl || !publicKey || !communityId) {
      setError(t('common.notLoggedIn', 'Not logged in'));
      return;
    }

    const post = async (): Promise<PostingEnd> => {
      // A non-member's issue would be deployed and then refused by the community.
      const list = await memberList();
      if (!list) {
        return { state: 'failed', error: t('pathway.problem.memberCheckFailed', 'We could not check that you are a member of this community. Nothing was sent. Try again.') };
      }
      if (!list.some((m) => same(m, publicKey))) return { state: 'notMember' }; // The page now says to join first.

      let issueId: string;
      if (isGlokiEngageCommunity) {
        // The title is the contract's `description`, "why it matters" its `explanation`.
        issueId = await createInitiativeOnChain({ serverUrl, publicKey, communityId, details, form: issueForm });
        afterIssueCreated({ issueId, host: { server: serverUrl, agent: publicKey }, communityId });
      } else {
        issueId = await createInitiative(serverUrl, publicKey, communityId, {
          title: details.description,
          description: details.explanation,
          evidence: details.links,
          countries: details.countries,
        });
        // These communities send no events: the list is read again here.
        void dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId }));
      }
      // The issue exists: a reload from here on must not bring its text back into an empty form.
      clearDraft(draftOf, issueForm);
      // A fixed length counts from now, when the issue is there. Picked dates were checked before the
      // send and stay as picked, also when the first has passed while the issue was being posted.
      const made = timetableFrom(dates.value, Date.now());
      const end = await saveDates(issueId, made.ok ? made.timetable : planned.timetable, false);
      clearDraft(draftOf, datesForm);
      return end;
    };

    startPosting(postingKey, () => post().catch((err: unknown): PostingEnd => {
      console.error('[CreateInitiative] Submit failed:', err);
      if (err instanceof IssueStartedBefore) {
        // It is posted and has no dates: its own page offers these.
        keepPendingTimetable(publicKey, err.issueId, planned.timetable);
        afterIssueCreated({ issueId: err.issueId, host: { server: serverUrl, agent: publicKey }, communityId });
        return { state: 'before', issueId: err.issueId };
      }
      // Pressing again is safe after a lost answer: it looks for the issue first.
      const detail = err instanceof IssueNotStarted && err.settled.state === 'notSaved'
        ? failureText(err.settled, err.cause, t)
        : err instanceof IssueNotStarted
        ? t('error.unsure', 'We did not get an answer. Look before you send it again.')
        : errorText(err, t);
      return { state: 'failed', error: t('initiative.error.submitFailed', 'We could not confirm that your issue was posted. What you wrote is still here. {detail}', { detail }) };
    }), sayAway);
  };

  // Before every other answer: whatever is read again meanwhile, the posted issue is not forgotten.
  if (undated) {
    return <DatesUnsaved undated={undated} saving={isSubmitting} onSave={handleRetry} onGo={() => goWithoutDates(undated.issueId)} />;
  }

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
      <StageStrip short />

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
                    'council.p.create.what',
                    'An issue starts with a problem you name. Members say if it matters to them, name causes, suggest solutions and vote. The result shows what most voters want and who will do what.',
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

        {fromIssue?.title && (
          <p className={styles.fromLine}>{t('pathway.problem.fromEarlier', 'Started from an earlier issue: {title}', { title: fromIssue.title })}</p>
        )}

        <ProblemFields
          value={draft.value}
          onChange={draft.setValue}
          check={check}
          attempt={attempt}
          disabled={isSubmitting}
        />
        <TimetableFields
          value={dates.value}
          onChange={(next) => {
            dates.setValue(next);
            // From the first press on, the refusal follows what is picked.
            if (attempt > 0) {
              const planned = timetableFrom(next, Date.now());
              setDatesRefusal(planned.ok ? null : planned.why);
            }
          }}
          refusal={datesRefusal}
          attempt={attempt}
          takeFocus={!!check?.value}
          disabled={isSubmitting}
        />

        {error && <p className={styles.errorMessage} role="alert">{error}</p>}
        {postedBefore && (
          <div className={styles.postedBefore} role="alert">
            <p>{postedBeforeWords}</p>
            <Button size="sm" variant="secondary" onClick={() => goToIssue(postedBefore)}>
              {t('council.p.create.openPosted', 'Open your issue')}
            </Button>
          </div>
        )}

        <Button
          size="lg"
          fullWidth
          className={styles.submit}
          loading={isSubmitting}
          onClick={handleSubmit}
        >
          {isSubmitting ? t('initiative.submitting', 'Submitting…') : t('initiative.start', 'Start an issue')}
        </Button>
      </div>
    </div>
  );
};

export default CreateInitiativePage;
