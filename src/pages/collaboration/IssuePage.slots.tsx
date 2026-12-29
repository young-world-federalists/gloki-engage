// The issue page's slots (PLAN.md 5.2 W1-A; WAVE1.md "The issue page's slots").
// Wave 2 (W2-1) fills them here, with the wave 1 components, and nowhere else:
//
//   box      W1-B NowNextBox (with its live notice, catch-up line and author row)
//   facts    W1-F IssueFacts: the page shows them with the problem text (folded
//            with it from Causes on)
//   notice   a notice about the whole issue (it was merged into another), after the box
//   stage    the step's own section: Problem W1-F, Causes W1-C (CausesSection, with
//            the section id "causes", so `/discussion` lands on its heading), Solutions
//            W1-D, Vote W1-E, Mandate W1-G
//   context  the earlier steps' rows ("Causes (4) · Show"), IssueSection with `contextRow`
//   counts   what the five steps' list says of the steps behind (IssueStepCounts)
//
// A short issue (docs/SHORT_PATHWAY.md) names its causes at the Problem step, under the
// people it matters to, and has no Causes step: `stage` is 'proposals' while its contract
// stands at `discussion`.
//
// A slot left empty renders nothing. The page renders the frame, the h1, the
// byline, the problem text, the steps, the status region and "About this issue".
//
// What the box says comes from the sections below it, never from a read of its
// own for them: the reader's answer to the problem from the Problem flow, a
// secret vote's numbers from the ballot's one useSecretVote (QVFlow), how the
// vote ended from the Mandate section. The box's buttons act through the
// sections: "Second it" answers through the Problem flow, "Add a cause" and
// "Add a solution" open the sections' own forms, "Go to the ballot" and "Back
// this mandate" move focus to them. Demo issues send no events: after the
// reader's own writes the page reads its snapshot again (never on real pages).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../../components/shared';
import type { IssueStepCounts } from '../../components/initiative/IssueSteps';
import IssueSection from '../../components/initiative/IssueSection';
import IssueFacts from '../../components/initiative/IssueFacts';
import AddToCalendar from '../../components/initiative/AddToCalendar';
import EditIssueSheet from '../../components/initiative/EditIssueSheet';
import CausesSection, { CauseSortControl, type CauseCounts } from '../../components/initiative/CausesSection';
import SolutionsSection from '../../components/initiative/SolutionsSection';
import MandateSection, { MANDATE_BACKING_ID, type ResultAnswer } from '../../components/initiative/MandateSection';
import SecretVoteChoice, { type SecretChoiceState } from '../../components/initiative/SecretVoteChoice';
import { VoteSendSlot } from '../../components/initiative/VoteBar';
import ProblemEngage from '../../components/initiative/stages/ProblemEngage';
import VoteEngage from '../../components/initiative/stages/VoteEngage';
import { NowNextBox, ShareMessageButton, type BoxFacts } from '../../components/initiative/nowNext';
import { useJoinPath } from '../../components/initiative/nowNext/join';
import { useIssueLink } from '../../components/initiative/nowNext/shareBasics';
import { usePast, useVotePlan } from '../../components/collaboration/flows/voting/QVFlow.plan';
import type { ProblemAnswer } from '../../components/collaboration/flows/voting/ProblemVoteFlow';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { useDemoLink } from '../../hooks/useDemoMode';
import { useIssueEditable } from '../../hooks/useIssueEditable';
import { useIssueMoverDetail } from '../../hooks/useIssueMovers';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import type { CommunityTrust } from '../../hooks/useCommunityTrust';
import type { LiveIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { isDemoDataMode } from '../../services/dataMode';
import { draftForms, hasText, readDraft } from '../../services/drafts';
import { keptWords, type KeptSolution } from '../../services/pathway/solutionDraft';
import type { Timetable } from '../../services/pathway/shortPath';
import type { MandateRecord } from '../../services/pathway/mandateRecord';
import type { ShareClose } from '../../services/pathway/messages';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import type { CauseSort } from '../../utils/causes';
import type { ActionId, ProgressInput, Step } from '../../types/pathway';
import styles from './IssuePage.module.scss';

/** What the page hands its slots. Read `stage` and the snapshot's stages only here: the page renders slots once it is ready. */
export interface IssueSlotContext {
  issueId: string;
  communityId: string;
  /** Where the issue is kept: the node and agent its reads go to (from the community's list when it has one). */
  host: string;
  agent: string;
  /**
   * The step the page shows: the snapshot's `shownStage`, held until the person chooses to see a
   * new one. A short issue at the contract's `discussion` reads 'proposals' (`pathStage`).
   */
  stage: Step;
  /** The issue's timetable when it follows the short pathway; null for the five steps. */
  short: Timetable | null;
  /** The page's own snapshot (`useIssueSnapshot(issueId, { page: true })`); pass it on, do not ask for another. */
  snapshot: LiveIssueSnapshot;
  /** The reader is on the community's member list; null while that list is read (and for a reader who does not hold the community: false). */
  isMember: boolean | null;
  /** The reader's node holds the community: where "Join" goes (`joinPath`). */
  holdsCommunity: boolean;
  /** The community is for its members only. */
  membersOnly: boolean;
  /** The community's name as the page knows it ('' while unknown); for a non-member, from its public copy. */
  communityName?: string;
  /** Opened as `/discussion?add=1`: open the cause composer once, then call `composerOpened`. */
  openComposer: boolean;
  composerOpened: () => void;
  /** The page's reading of the community's rules (one `useCommunityTrust`, so no second read of them). */
  trust: CommunityTrust;
  /** The page's "Share this issue". */
  share: () => Promise<void>;
}

export interface IssueSlots {
  box?: ReactNode;
  facts?: ReactNode;
  notice?: ReactNode;
  stage?: ReactNode;
  context?: ReactNode;
  counts?: IssueStepCounts;
}

/** The steps' counts the page has been told, kept while the visit lasts. */
interface KnownCounts {
  causes: number | null;
  solutions: number | null;
  /** At the Vote, as the box holds them (a secret vote: its voter list). */
  voted: { voters: number; couldVote: number } | null;
}

const NO_COUNTS: KnownCounts = { causes: null, solutions: null, voted: null };

const sameVoted = (a: KnownCounts['voted'], b: KnownCounts['voted']): boolean =>
  a === b || (!!a && !!b && a.voters === b.voters && a.couldVote === b.couldVote);

// The ballot's section (its heading id is `ballot-heading`).
const BALLOT_ID = 'ballot';

/** Scrolls a part of the page under the app bar and moves focus to it (or to its first control). */
function land(id: string, control = false): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  const target = control ? el.querySelector<HTMLElement>('button:not([disabled]):not([aria-disabled="true"])') : null;
  (target ?? el).focus({ preventScroll: true });
}

/** The slots' contents. A hook, so a slot may read what it needs (a count, a list) through its own hooks. */
export function useIssueSlots(context: IssueSlotContext): IssueSlots {
  const { issueId, communityId, host, agent, stage, short, snapshot, isMember, holdsCommunity, membersOnly, openComposer, composerOpened, trust, share, communityName: pageName } = context;
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const demoLink = useDemoLink();
  // Every "Join" on the page goes here: the box's, the ballot's, the Causes and Solutions notes'.
  const joinTo = useJoinPath(communityId, holdsCommunity);
  // As the page: before the properties are read it shows no section, and the address keeps its "add".
  const ready = snapshot.loadState === 'ready' && snapshot.propertiesKnown;
  const liveStage = ready ? snapshot.liveStage : undefined;
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const activeCount = useAppSelector((s) => s.communities.communityActiveMembers[communityId]);
  const nameRead: unknown = useAppSelector((s) => s.communities.communityProperties[communityId]?.name);
  const communityName = typeof nameRead === 'string' ? nameRead : '';
  const { roles, isMover } = useIssueMoverDetail(issueId);
  const registry = useVerificationRegistry();
  const memberCount = Array.isArray(members) ? members.length : 0;
  const activeMembers = typeof activeCount === 'number' && activeCount > 0 ? activeCount : memberCount;

  // Demo issues send no events: after the reader's own write, read the snapshot again (the box's
  // counts follow it). Stable, so passing it never starts a section's effects again.
  const refreshRef = useRef(snapshot.refresh);
  useEffect(() => {
    refreshRef.current = snapshot.refresh;
  });
  const demoWrote = useCallback(() => {
    if (isDemoDataMode()) void refreshRef.current();
  }, []);

  // What the sections tell the box and the steps.
  const [problem, setProblem] = useState<ProblemAnswer | null>(null);
  const [secretFacts, setSecretFacts] = useState<BoxFacts | null>(null);
  const [record, setRecord] = useState<MandateRecord | null>(null);
  const [counting, setCounting] = useState(false);
  // Hearts the reader left on an open ballot: kept while this page is open, for the Result it turns to.
  const [unsentHearts, setUnsentHearts] = useState(false);
  const [answer, setAnswer] = useState<ResultAnswer | null>(null);
  const [known, setKnown] = useState<KnownCounts>(NO_COUNTS);
  const learn = useCallback((next: Partial<KnownCounts>) => {
    setKnown((was) => {
      const causes = next.causes !== undefined ? next.causes : was.causes;
      const solutions = next.solutions !== undefined ? next.solutions : was.solutions;
      const voted = next.voted !== undefined ? next.voted : was.voted;
      if (causes === was.causes && solutions === was.solutions && sameVoted(voted, was.voted)) return was;
      return { causes, solutions, voted };
    });
  }, []);
  const onBoxCounts = useCallback(
    (c: ProgressInput['counts'] | null) => {
      if (!c) return;
      const next: Partial<KnownCounts> = {};
      if (c.causes !== null) next.causes = c.causes;
      if (c.solutions !== null) next.solutions = c.solutions;
      // A secret vote's voter list, else the people who could vote.
      const could = c.roll ?? c.canVote;
      if (stage === 'vote' && c.voters !== null && could !== null) next.voted = { voters: c.voters, couldVote: could };
      learn(next);
    },
    [learn, stage],
  );
  const onCauseCounts = useCallback((c: CauseCounts) => learn({ causes: c.causes }), [learn]);

  // The Causes section's order, chosen in its heading row (the section's first cause then starts
  // right under the heading).
  const [causeSort, setCauseSort] = useState<CauseSort>('top');

  // The box's primary actions, done by the sections.
  const [addCause, setAddCause] = useState(0);
  const [addSolution, setAddSolution] = useState(0);
  const onAction = useCallback(
    (action: ActionId, choice?: 'up' | 'down') => {
      switch (action) {
        case 'second':
          // The Problem flow answers; until it is ready, the person is taken to it.
          if (problem && choice) problem.answer(choice);
          else land('problem-heading');
          return;
        case 'addCause':
          setAddCause((n) => n + 1);
          return;
        case 'addSolution':
          setAddSolution((n) => n + 1);
          return;
        case 'toBallot':
          land(`${BALLOT_ID}-heading`);
          return;
        case 'backMandate':
          land(MANDATE_BACKING_ID, true);
          return;
        case 'getVerified':
          navigate(demoLink('/identity/verification'));
          return;
        case 'join':
          navigate(joinTo);
          return;
        case 'newIssueFrom':
          navigate(demoLink(`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`));
          return;
        default:
          return;
      }
    },
    [problem, navigate, demoLink, joinTo, communityId, issueId],
  );

  // "Edit the problem": for the people who move the issue on, at the Problem, while no one else answered.
  const editCheck = useIssueEditable(issueId, ready && stage === 'problem' && isMover);
  const [editing, setEditing] = useState(false);
  const openEdit = useCallback(() => setEditing(true), []);
  const closeEdit = useCallback(() => setEditing(false), []);

  // The secret set-up inside "Start the vote", at Solutions.
  const [secretChoice, setSecretChoice] = useState<SecretChoiceState | null>(null);

  // `/discussion?add=1`: the Causes list takes the flag from the address when it mounts (in this
  // commit), so the address forgets it right after. At Solutions the Causes row opens for it.
  const [causesOpen, setCausesOpen] = useState(openComposer);
  useEffect(() => {
    if (ready && openComposer) composerOpened();
  }, [ready, openComposer, composerOpened]);

  // Once solutions open, the causes are a closed row; once the vote starts, the solutions too. Someone who
  // was writing in one finds it: the row opens (the text itself is kept in the tab, CausesSection, SolutionsBoard).
  const [solutionsOpen, setSolutionsOpen] = useState(false);
  const [causesAt, setCausesAt] = useState<Step | null>(null);
  if (ready && causesAt !== stage) {
    setCausesAt(stage);
    const keepsWords = hasText(readDraft(issueId, 'cause')) || draftForms(issueId, 'reply.').length > 0;
    if ((stage === 'proposals' || stage === 'vote') && keepsWords) setCausesOpen(true);
    const solution = readDraft<KeptSolution>(issueId, 'solution');
    const keepsSolution = (!!solution && keptWords(solution) !== '') || draftForms(issueId, 'effects.').length > 0;
    if (stage === 'vote' && keepsSolution) setSolutionsOpen(true);
  }

  // A member the step's rule keeps out (it asks for verified people): "Get verified" in place of the
  // step's action, as the step's own gate says. Not while the rules or the verification list are read.
  const stepRule = trust.isReady ? trust.ruleFor(stage) : null;
  const registryKnown = !!registry.status || !!registry.error;
  const gated = isMember === true && stepRule === 'verified' && registryKnown && !trust.canCurrentUserParticipate(stage);
  const getVerified = (
    <Button type="button" variant="primary" size="lg" fullWidth onClick={() => onAction('getVerified')}>
      {t('gate.getVerified', 'Get verified')}
    </Button>
  );
  const closedNote = <p className={styles.boxNote}>{t('pathway.problem.closed', 'This step is closed. You can still read it.')}</p>;
  const problemClosed = stage === 'problem' && !!liveStage && liveStage !== 'problem';

  const actionSlot: Partial<Record<ActionId, ReactNode>> = {};
  if (stage === 'problem') {
    if (problemClosed) actionSlot.second = closedNote;
    else if (gated) actionSlot.second = getVerified;
  } else if (gated && stage === 'discussion') {
    actionSlot.addCause = getVerified;
  } else if (gated && stage === 'proposals') {
    actionSlot.addSolution = getVerified;
  }

  const facts = useMemo<BoxFacts>(() => {
    // The page's answer on membership and the community's name, at every step (fx2-1).
    const page: BoxFacts = { member: isMember, communityName: pageName };
    if (stage === 'problem') return problem ? { ...page, seconded: problem.mine } : page;
    if (stage === 'vote') return secretFacts ? { ...page, ...secretFacts } : page;
    if (stage === 'mandate' && counting) return { ...page, counting };
    if (stage === 'mandate' && record) return { ...page, ...answer, outcome: record.outcome === 'none' ? 'empty' : record.outcome };
    return page;
  }, [stage, problem, secretFacts, record, counting, answer, isMember, pageName]);

  const box = (
    <>
      <NowNextBox
        issueId={issueId}
        communityId={communityId}
        facts={facts}
        onAction={onAction}
        actionSlot={actionSlot}
        actionBusy={stage === 'problem' && !!problem?.busy}
        onEditProblem={stage === 'problem' && editCheck.editable ? openEdit : undefined}
        secretChoice={stage === 'proposals' ? <SecretVoteChoice issueId={issueId} communityId={communityId} onChange={setSecretChoice} /> : undefined}
        secretReady={secretChoice ? secretChoice.status === 'ready' : undefined}
        extra={stage === 'vote' ? <VoteSendSlot className={styles.sendSlot} /> : undefined}
        onCounts={onBoxCounts}
        onShare={share}
      />
      {stage === 'problem' && <EditIssueSheet open={editing} onClose={closeEdit} issueId={issueId} />}
    </>
  );

  // When the open vote closes, for "Add to calendar": an open vote's fixed time from the page's own
  // snapshot, a secret vote's from its ballot (secretFacts). Nothing is read for it.
  const votePlan = useVotePlan(issueId);
  const issueLink = useIssueLink(issueId, communityId);
  const fixedClose = votePlan.plan?.rules.close === 'fixed' ? votePlan.closesAt : null;
  const pollClose = secretFacts && !secretFacts.closed ? secretFacts.closesAt : null;
  const voteCloses = liveStage !== 'vote' ? null : (secretFacts || votePlan.secretSaid ? pollClose : fixedClose) ?? null;

  // An issue merged into another: say so after the box, with the way there.
  const mergedInto = roles?.status === 'merged_into' ? roles.mergedInto : null;
  const noticeSlot = mergedInto ? (
    <Banner
      tone="warning"
      title={t('dashboard.merged.title', 'This issue was merged into another one')}
      action={(
        <Button
          size="sm"
          variant="secondary"
          onClick={() => navigate(demoLink(`/initiative/${encodeURIComponent(host)}/${encodeURIComponent(agent)}/${communityId}/${mergedInto}`))}
        >
          {t('dashboard.merged.cta', 'Go to that issue')}
        </Button>
      )}
    >
      {t('dashboard.merged.body', 'The conversation carries on there.')}
    </Banner>
  ) : null;
  // The byline already says when it started.
  const factsSlot = <IssueFacts issueId={issueId} showStarted={false} />;

  // Steps that need other people: a member asks them from their own phone (the share sheet,
  // WhatsApp or a copy). Gloki sends nothing. "Ask someone to back it" is the Solutions board's.
  const askSeconders = useCallback(
    (missing: number) => (
      <ShareMessageButton
        kind="askSeconders"
        issueId={issueId}
        communityId={communityId}
        stage="problem"
        missing={missing}
        {...(short ? { label: t('council.p.page.askMatters', 'Ask others if it matters to them') } : {})}
      />
    ),
    [issueId, communityId, short, t],
  );
  // The Vote: any member, voted or not, while it is open (a secret vote's card never tells the two
  // apart, so neither does this). The message names the closing time and the turnout the box shows.
  // `voteCloses` is a time that ends voting (a fixed or secret close); a planned close does not.
  const closedByTime = usePast(voteCloses);
  // A vote chosen to be secret and not set up yet takes no ballots: nobody is asked to vote in it.
  const voteOpen = liveStage === 'vote' && !secretFacts?.closed && !closedByTime && !(votePlan.secretSaid && !secretFacts);
  const shareClose = useMemo<ShareClose | null>(
    () => (voteCloses ? { kind: 'fixed', date: pathwayFormat(locale, (s) => t(`stage.${s}`)).time(voteCloses) } : null),
    [voteCloses, locale, t],
  );
  const remindVoters = stage === 'vote' && voteOpen && isMember === true ? (
    <div className={styles.askOthers}>
      <ShareMessageButton
        kind="remindPeople"
        issueId={issueId}
        communityId={communityId}
        stage="vote"
        close={shareClose}
        turnout={known.voted ? { voted: known.voted.voters, of: known.voted.couldVote } : null}
        label={t('pathway.nowNext.askVoters', 'Ask others to vote')}
      />
    </div>
  ) : null;

  const secondedHeading = short ? t('council.p.page.mattersTo', 'Who it matters to') : t('pathway.issue.secondedHeading', 'Who seconded it');
  const causesHeading = short ? t('council.p.page.causesHeading', 'What causes it?') : t('stage.discussion', 'Causes');
  const starterId = roles?.author || snapshot.details?.author || '';
  const shortProblem = useMemo(() => (short ? { starterId } : null), [short, starterId]);
  const solutionsHeading = t('stage.proposals', 'Solutions');
  const seconded = snapshot.tally?.up ?? null;

  // The step's own section holds the causes: the Causes step, or a short issue's Problem.
  const causesInStep = stage === 'discussion' || (!!short && stage === 'problem');
  const causes = (
    <CausesSection
      issueId={issueId}
      communityId={communityId}
      stage={stage}
      liveStage={liveStage}
      addSignal={addCause || undefined}
      sort={causesInStep ? causeSort : undefined}
      short={!!short}
      onCounts={onCauseCounts}
      onWrote={demoWrote}
      member={isMember}
      holdsCommunity={holdsCommunity}
      communityName={communityName || pageName}
    />
  );
  const solutions = (
    <SolutionsSection
      issueId={issueId}
      communityId={communityId}
      stage={stage}
      communityName={communityName || pageName}
      askBackers={<ShareMessageButton kind="askBackers" issueId={issueId} communityId={communityId} stage={stage} />}
      openAdd={addSolution || undefined}
      onWrote={demoWrote}
      member={isMember}
      holdsCommunity={holdsCommunity}
    />
  );

  const causesStep = (
    <IssueSection
      id="causes"
      heading={causesHeading}
      count={known.causes ?? undefined}
      right={(known.causes ?? 0) >= 2 ? <CauseSortControl inRow sort={causeSort} onChange={setCauseSort} /> : undefined}
    >
      {short && liveStage !== 'vote' && liveStage !== 'mandate' && (
        <p className={styles.causesNote}>
          {t('council.p.page.causesNote', 'Agree with the causes that matter most. Each solution will say which cause it answers.')}
        </p>
      )}
      {causes}
    </IssueSection>
  );

  let stageSlot: ReactNode;
  switch (stage) {
    case 'problem': {
      const seconds = (
        <IssueSection id="problem" heading={secondedHeading}>
          <ProblemEngage
            initiativeId={issueId}
            communityId={communityId}
            communityMemberCount={activeMembers}
            closed={problemClosed}
            answerInBox
            onAnswer={setProblem}
            onWrote={demoWrote}
            askOthers={askSeconders}
            short={shortProblem}
          />
        </IssueSection>
      );
      stageSlot = short ? <div className={styles.twoSections}>{seconds}{causesStep}</div> : seconds;
      break;
    }
    case 'discussion':
      stageSlot = causesStep;
      break;
    case 'proposals':
      // "Main causes" is the board's own, at its top.
      stageSlot = (
        <IssueSection id="solutions" heading={solutionsHeading} count={known.solutions ?? undefined}>
          {solutions}
        </IssueSection>
      );
      break;
    case 'vote':
      stageSlot = (
        <IssueSection id={BALLOT_ID} heading={t('pathway.issue.ballotHeading', 'The ballot')}>
          <VoteEngage
            initiativeId={issueId}
            communityId={communityId}
            member={isMember}
            holdsCommunity={holdsCommunity}
            communityName={communityName || pageName}
            onSecretFacts={setSecretFacts}
            onDemoWrote={demoWrote}
            onUnsentHearts={setUnsentHearts}
          />
          {voteCloses && (
            <AddToCalendar issueId={issueId} closesAt={voteCloses} title={snapshot.details?.title ?? ''} link={issueLink} membersOnly={membersOnly} />
          )}
          {remindVoters}
        </IssueSection>
      );
      break;
    default:
      stageSlot = <MandateSection issueId={issueId} communityId={communityId} onRecord={setRecord} onCounting={setCounting} onAnswer={setAnswer} unsentHearts={unsentHearts} />;
  }

  // The earlier steps, each a row that opens its list in place (read only once its step closed).
  const rows: ReactNode[] = [];
  if (stage !== 'problem') {
    rows.push(
      <IssueSection key="problem" id="problem" contextRow heading={secondedHeading} count={seconded ?? undefined}>
        {/* Who seconded it and the rule; no buttons on a closed step. */}
        <ProblemEngage initiativeId={issueId} communityId={communityId} communityMemberCount={activeMembers} closed answerInBox short={shortProblem} />
      </IssueSection>,
    );
  }
  if (stage === 'proposals' || stage === 'vote' || stage === 'mandate') {
    rows.push(
      <IssueSection
        key="causes"
        id="causes"
        contextRow
        heading={causesHeading}
        count={known.causes ?? undefined}
        open={causesOpen}
        onToggle={() => setCausesOpen((was) => !was)}
      >
        {causes}
      </IssueSection>,
    );
  }
  if (stage === 'vote' || stage === 'mandate') {
    rows.push(
      <IssueSection
        key="solutions"
        id="solutions"
        contextRow
        heading={solutionsHeading}
        count={known.solutions ?? undefined}
        open={solutionsOpen}
        onToggle={() => setSolutionsOpen((was) => !was)}
      >
        {solutions}
      </IssueSection>,
    );
  }

  // The vote's step in the list: as recorded when it ended (the Mandate), else as the box holds it.
  const voted = stage === 'mandate' && record && record.eligible !== null
    ? { voters: record.voters, couldVote: record.eligible }
    : known.voted;

  return {
    box,
    facts: factsSlot,
    notice: noticeSlot,
    stage: stageSlot,
    context: rows.length > 0 ? rows : undefined,
    counts: { causes: known.causes, solutions: known.solutions, voted },
  };
}
