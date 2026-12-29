import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Inbox, Lock, MonitorSmartphone, OctagonX, TriangleAlert, WifiOff } from 'lucide-react';
import { Button } from '../../shared';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import {
  checkBoxes, listDrafts, myReceipts, paths, research, rules, sendBallots, unsentChoices,
  type BallotKind, type BallotReceipt, type BoxCheck, type Draft, type PollState, type SendProgress, type TwoBallotState,
} from '../../../services/pilot';
import { useAppSelector } from '../../../store/hooks';
import { fromIcon } from '../join/fromIcon';
import { LoadState, useLoad, whenText } from '../shared';
import ApprovalBallot from './ApprovalBallot';
import BallotBadge from './BallotBadge';
import BoxInfo from './BoxInfo';
import ClosedStep from './ClosedStep';
import FailedStep from './FailedStep';
import Notice from './Notice';
import QuadraticBallot from './QuadraticBallot';
import ReceiptStep from './ReceiptStep';
import ReviewStep from './ReviewStep';
import SendingStep from './SendingStep';
import StartStep from './StartStep';
import StepFrame from './StepFrame';
import { useClosing } from './useClosing';
import { NEW_VISIT, keepVisit, otherKind, readVisit, type Failure, type Step, type Visit } from './visit';
import { ballotName } from './words';
import styles from './vote.module.scss';

/** How long the round's ballots may take to be read before the page offers to try again. */
const PATIENCE_MS = 12_000;

/** The ballot visit: two ballots in the drawn order, one review, one Send, the receipt. */
const BallotVisit: React.FC = () => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const demo = useDemoMode();
  const me = useAppSelector((s) => s.user.publicKey);
  const { ref, round, ballots, reloadBallots } = useRound();

  if (!round.ballot) {
    return (
      <Notice
        icon={<CalendarClock size={48} />}
        title={t('pilot.vote.notOpen.title', 'Voting has not opened yet')}
        actions={<Button onClick={() => navigate(paths.roundPath(ref, 'write'))}>{t('pilot.vote.notOpen.action', 'Read the drafts')}</Button>}
      >
        <p>{t('pilot.vote.notOpen.body', 'Writing ends {when}. After that the organizer opens voting, and both ballots appear on this page.', { when: whenText(round.settings.joinBy, locale) })}</p>
        <p>{t('pilot.vote.notOpen.meanwhile', 'Until then you can read the drafts and co-sign the ones you want on the ballot.')}</p>
      </Notice>
    );
  }
  if (!ballots || ballots.status === 'none') return <Waiting onAgain={reloadBallots} />;
  const { approval, quadratic } = ballots;
  if (ballots.status === 'unusable' || !approval || !quadratic) return <Unusable cause={ballots.cause} onAgain={reloadBallots} />;
  // A visit belongs to one person and one ballot: another one starts afresh.
  const key = `gloki.pilot.vote.${demo ? 'demo' : 'real'}.${me ?? ''}.${ref.round}.${approval.labels.join(',')}`;
  return <OpenVisit key={key} storeKey={key} ballots={ballots} approval={approval} quadratic={quadratic} />;
};

/** The round has a ballot and the layout is reading it. A failed read is silent there, so this says it. */
const Waiting: React.FC<{ onAgain: () => Promise<void> }> = ({ onAgain }) => {
  const { t } = useI18n();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (late) return;
    const timer = window.setTimeout(() => setLate(true), PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, [late]);
  if (!late) return <Busy words={t('pilot.vote.reading', 'Getting your ballots…')} />;
  return (
    <Notice
      icon={<WifiOff size={48} />}
      title={t('pilot.vote.unread.title', 'Your ballots did not load')}
      actions={<Button onClick={() => { setLate(false); void onAgain(); }}>{t('pilot.vote.again', 'Try again')}</Button>}
    >
      <p>{t('pilot.vote.unread.body', 'The round’s server may be slow or your connection may be weak. Nothing was sent.')}</p>
    </Notice>
  );
};

const Busy: React.FC<{ words: string }> = ({ words }) => (
  <div className={styles.busy} role="status">
    <span className="loading-spinner-small" aria-hidden />
    <span>{words}</span>
  </div>
);

const Unusable: React.FC<{ cause?: TwoBallotState['cause']; onAgain: () => Promise<void> | void }> = ({ cause, onAgain }) => {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <Notice
      icon={<TriangleAlert size={48} />}
      title={cause === 'voter-list'
        ? t('pilot.vote.badList.title', 'The voter list of this round cannot be trusted')
        : cause === 'voter-unknown'
        ? t('pilot.vote.unknownVoter.title', 'This device cannot check the voter list yet')
        : t('pilot.vote.unusable.title', 'This vote cannot be used on this device right now')}
      actions={
        <Button variant="secondary" loading={busy} onClick={() => { setBusy(true); void Promise.resolve(onAgain()).finally(() => setBusy(false)); }}>
          {t('pilot.vote.unusable.again', 'Check again')}
        </Button>
      }
    >
      {cause === 'voter-list' ? (
        <>
          <p>{t('pilot.vote.badList.body', 'The list this device was given holds the same voter twice. So this device makes no ballot.')}</p>
          <p>{t('pilot.vote.badList.next', 'Please tell the organizer that you see this page, and do not vote for now.')}</p>
        </>
      ) : cause === 'voter-unknown' ? (
        <>
          <p>{t('pilot.vote.unknownVoter.body', 'The list holds a voter this device does not know. Its copy of the community may be behind.')}</p>
          <p>{t('pilot.vote.unknownVoter.next', 'Check again in a few minutes. If this stays, tell the organizer, and do not vote until it is gone.')}</p>
        </>
      ) : (
        <>
          <p>{t('pilot.vote.unusable.body', 'The app checks the vote before it shows a ballot, and this time something did not match. So that your vote is not misused, it offers no ballot here.')}</p>
          <p>{t('pilot.vote.unusable.next', 'Please tell the organizer that you see this page.')}</p>
        </>
      )}
    </Notice>
  );
};

/** The ballot's drafts in ballot order, or null when a text is missing or is not the one its label was made for. */
function draftsOnBallot(all: Draft[], polls: PollState[]): Draft[] | null {
  const byId = new Map(all.map((d) => [d.id, d]));
  for (const poll of polls) {
    if (poll.labels.length === 0 || poll.labels.length !== poll.draftIds.length) return null;
    const matches = poll.draftIds.every((id, i) => {
      const draft = byId.get(id);
      return !!draft && rules.checkLabel(poll.labels[i], { id, title: draft.title, body: draft.body });
    });
    if (!matches) return null;
  }
  return polls[0].draftIds.map((id) => byId.get(id)!);
}

interface OpenVisitProps {
  storeKey: string;
  ballots: TwoBallotState;
  approval: PollState;
  quadratic: PollState;
}

const OpenVisit: React.FC<OpenVisitProps> = ({ storeKey, ballots, approval, quadratic }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const { ref, phase, reloadBallots } = useRound();
  const open = ballots.status === 'open';
  const decides: BallotKind = approval.deciding ? 'approval' : 'quadratic';
  const compares = otherKind(decides);
  const { closesAt } = approval;
  const { credits } = quadratic;
  const closing = useClosing(closesAt);

  const [visit, setVisit] = useState<Visit>(() => readVisit(storeKey, approval.draftIds));
  const [moved, setMoved] = useState(false);
  const [check, setCheck] = useState<BoxCheck>('checking');
  const [sending, setSending] = useState<{ progress: SendProgress; kinds: BallotKind[] } | null>(null);
  // What the last Send answered, until the layout has read the ballots again.
  const [answered, setAnswered] = useState<{ over: TwoBallotState; receipts: BallotReceipt[] } | null>(null);
  // The last Send met a ballot that this device had sent before: another tab, or an older page.
  const [sentBefore, setSentBefore] = useState(false);

  // Read for everyone who opens this page, voter or not; never because someone voted.
  const drafts = useLoad(() => listDrafts(ref), [ref, storeKey]);

  const askBoxes = () => {
    checkBoxes(ref)
      .then((answer) => {
        setCheck(answer);
        // Nothing to ask about: the vote has closed since it was read.
        if (answer === 'unknown') void reloadBallots();
      })
      .catch((error: unknown) => {
        console.error('[Pilot] could not ask the ballot boxes', error);
        setCheck('unreachable');
      });
  };
  useEffect(() => {
    if (open) askBoxes();
    // Once for the open vote, whoever looks at it (CLAUDE.md, secret ballot).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ref]);

  // This device's clock says the vote is over: ask, rather than trust it. What was chosen stays.
  const busy = sending !== null;
  useEffect(() => {
    if (open && phase !== 'voting' && !busy) void reloadBallots();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase, busy]);

  const change = (part: Partial<Visit>) => {
    const next = { ...visit, ...part };
    setVisit(next);
    keepVisit(storeKey, next);
  };
  const go = (step: Step, part: Partial<Visit> = {}) => {
    setMoved(true);
    change({ ...part, step, reviewed: visit.reviewed || step === 'review' });
  };

  // ─── What this device knows about each ballot ─────────────────────────────
  const fresh = answered?.over === ballots ? answered.receipts : [];
  const receiptFor = (kind: BallotKind) =>
    (kind === 'approval' ? approval : quadratic).myReceipt ?? fresh.find((r) => r.kind === kind) ?? null;
  const receipts = [decides, compares].map(receiptFor).filter((r): r is BallotReceipt => r !== null);
  const sent = (kind: BallotKind) => receiptFor(kind) !== null;
  // A made ballot is final: these choices win over anything kept in the tab.
  const made = unsentChoices(ref);
  /** Whether this device had made that ballot with choices other than the ones on this page. */
  const madeOther = (kind: BallotKind) => {
    const words = (choice: number[] | Record<number, number>) =>
      Array.isArray(choice) ? [...choice].sort((a, b) => a - b).join() : approval.draftIds.map((id) => choice[id] ?? 0).join();
    const kept = made[kind];
    return kept !== undefined && words(kept) !== words(visit[kind]);
  };
  // What only this device's clock called closed counts for nothing once the vote is read as open: the clock was put right.
  const failures = open ? visit.failed.filter((f) => f.reason !== 'closed-here') : visit.failed;
  /** The boxes said at the last Send that voting has closed: nothing goes again, whatever this page's clock says. */
  const tooLate = failures.some((f) => f.reason === 'closed');
  const missing = ([decides, compares] as BallotKind[])
    .filter((kind) => !sent(kind) && (made[kind] !== undefined || failures.some((f) => f.kind === kind)))
    .map((kind) => {
      const reason = failures.find((f) => f.kind === kind)?.reason;
      return {
        kind,
        made: made[kind] !== undefined,
        reason: reason === 'closed' || reason === 'closed-here' ? undefined : reason,
        madeBefore: reason === 'refused' && madeOther(kind),
      };
    });
  const isMissing = (kind: BallotKind) => missing.some((m) => m.kind === kind);
  /** The ballots still to be filled in. */
  const needed = ([decides, compares] as BallotKind[]).filter((kind) => !sent(kind) && !isMissing(kind));
  const choices = {
    approval: receiptFor('approval')?.approval ?? made.approval ?? visit.approval,
    quadratic: receiptFor('quadratic')?.quadratic ?? made.quadratic ?? visit.quadratic,
  };

  const send = async (kinds: BallotKind[]) => {
    setMoved(true);
    setSending({ kinds, progress: { step: 'checking', fraction: 0 } });
    let failed: Failure[];
    let arrived: BallotReceipt[] = [];
    let before = false;
    try {
      const outcome = await sendBallots(ref, choices, (progress) => setSending({ kinds, progress }), { decidingOnly: !kinds.includes(compares) });
      failed = outcome.failed;
      arrived = outcome.receipts;
      if (outcome.sent.length > 0) research.noteTiming(ref, { what: 'sent' });
    } catch (error) {
      console.error('[Pilot] sending failed', error);
      failed = kinds.map((kind) => ({ kind, reason: 'unknown' }));
    }
    const reached = arrived.map((r) => r.kind);
    if (kinds.some((kind) => !reached.includes(kind) && failed.every((f) => f.kind !== kind || f.reason === 'refused'))) {
      // Refused, or left out without a word: this device may have sent that ballot earlier. What a box has counts, not this page.
      try {
        await reloadBallots();
        const known = (await myReceipts(ref)).filter((r) => !reached.includes(r.kind));
        before = known.some((r) => kinds.includes(r.kind));
        arrived = [...arrived, ...known];
        failed = failed.filter((f) => !known.some((r) => r.kind === f.kind));
      } catch (error) {
        console.error('[Pilot] could not look for ballots sent before', error);
      }
    }
    setSentBefore(before);
    // A ballot that was filled in and left out of this Send keeps its choices: it can still be added.
    const left = ([decides, compares] as BallotKind[])
      .find((kind) => !kinds.includes(kind) && !sent(kind) && arrived.every((r) => r.kind !== kind) && Object.keys(visit[kind]).length > 0);
    const done: Visit = left ? { ...NEW_VISIT, [left]: visit[left] } : NEW_VISIT;
    const next: Visit = failed.length === 0 ? done : { ...visit, ...choices, failed };
    // Written here and not in an effect: the person may have left the page meanwhile.
    keepVisit(storeKey, next);
    setVisit(next);
    setAnswered({ over: ballots, receipts: arrived });
    await reloadBallots();
    setSending(null);
  };

  // ─── Screens ──────────────────────────────────────────────────────────────
  if (sending) {
    return (
      <StepFrame key="sending" arrive title={sending.kinds.length === 2 ? t('pilot.vote.sending.title', 'Sending your ballots') : t('pilot.vote.sending.titleOne', 'Sending your ballot')}>
        <SendingStep {...sending} />
      </StepFrame>
    );
  }

  const onBallot = drafts.data ? draftsOnBallot(drafts.data, [approval, quadratic]) : null;

  const receipt = (
    <StepFrame
      key="receipt"
      arrive={moved}
      title={!open && receipts.some((r) => r.onLedger === false)
        ? t('pilot.vote.receipt.goneHead', 'Not every ballot of yours is counted')
        : receipts.length === 2
          ? t('pilot.vote.receipt.both', 'Both ballots are in the box')
          : t('pilot.vote.receipt.one', 'Your ballot is in the box')}
    >
      <ReceiptStep
        roundRef={ref}
        receipts={receipts}
        lost={open ? [] : missing.map((m) => m.kind)}
        drafts={onBallot}
        credits={credits}
        closesAt={closesAt}
        closed={!open}
        before={sentBefore}
        onAdd={open && !tooLate && needed.length === 1 && sent(decides) ? () => go('first', { adding: true }) : undefined}
        tooLate={tooLate}
        onAgain={open && !tooLate && check !== 'differ' ? (kinds) => void send(kinds) : undefined}
        stillAway={failures.some((f) => receipts.some((r) => r.kind === f.kind && r.onLedger === false))}
      />
    </StepFrame>
  );

  if (!open) {
    if (receipts.length > 0) return receipt;
    const begun = missing.length > 0 || visit.step !== 'start';
    return (
      <Notice
        icon={<Lock size={48} />}
        title={t('pilot.vote.closed.title', 'Voting has closed')}
        actions={<Button onClick={() => navigate(paths.roundPath(ref, 'result'))}>{t('pilot.vote.toResult', 'Go to the result')}</Button>}
      >
        <p>{t('pilot.vote.closed.body', 'Voting ended {when}. This device has no ballot of yours in the box.', { when: whenText(closesAt, locale) })}</p>
        {begun && <p>{t('pilot.vote.closed.begun', 'What you had chosen here did not arrive in time, as far as this device knows, so it is not counted.')}</p>}
      </Notice>
    );
  }

  if (tooLate) {
    if (missing.length === 0) return receipt;
    return (
      <StepFrame key="late" arrive={moved} title={t('pilot.vote.closed.title', 'Voting has closed')}>
        <ClosedStep
          roundRef={ref}
          missing={missing.filter((m) => m.reason !== 'refused').map((m) => m.kind)}
          refused={missing.filter((m) => m.reason === 'refused').map((m) => m.kind)}
          arrived={receipts}
          decides={decides}
        />
      </StepFrame>
    );
  }

  if (sent(decides) && missing.length === 0 && !(visit.adding && needed.length > 0)) return receipt;

  if (ballots.onRoll === false && receipts.length === 0 && missing.length === 0) {
    return (
      <Notice
        icon={<MonitorSmartphone size={48} />}
        title={t('pilot.vote.noPaper.title', 'This device has no ballot for this round')}
        actions={<Button onClick={() => navigate(paths.roundPath(ref))}>{t('pilot.vote.toHome', 'Back to the round')}</Button>}
      >
        {fromIcon(t) && <p>{fromIcon(t)}</p>}
        <p>{t('pilot.vote.noPaper.other', 'If you joined on another device or in another browser, your ballot paper is there. Vote from the device and browser you joined with.')}</p>
        <p>{t('pilot.vote.noPaper.late', 'If you joined after voting opened, you cannot vote in this round. The list of voters was fixed when voting opened. You can still follow the round and see the result.')}</p>
        <p>{t('pilot.vote.noPaper.neither', 'If neither is true, tell the organizer. You may be missing from the list of voters.')}</p>
      </Notice>
    );
  }

  const failedStep = (
    <StepFrame key="failed" arrive={moved} title={missing.length === 2 ? t('pilot.vote.failed.title', 'Your ballots are not sent yet') : t('pilot.vote.failed.titleOne', 'One ballot is not sent yet')}>
      <FailedStep roundRef={ref} missing={missing} arrived={receipts} onAgain={() => void send(missing.map((m) => m.kind))} />
    </StepFrame>
  );
  /** Something did not arrive, and the ballot that decides is not still to be filled in: that would come first. */
  const waiting = missing.length > 0 && !needed.includes(decides);
  // Ballots that are made need no new answer of the boxes: straight to "Send again", in a new tab and with a box away too.
  if (waiting && check !== 'differ' && missing.every((m) => m.made)) return failedStep;

  if (check === 'checking') return <Busy words={t('pilot.vote.checking', 'Checking with the ballot boxes that this vote is the right one…')} />;
  if (check === 'differ') {
    return (
      <Notice
        icon={<OctagonX size={48} />}
        title={t('pilot.vote.differ.title', 'Please do not vote right now')}
        actions={<Button variant="secondary" onClick={() => navigate(paths.roundPath(ref))}>{t('pilot.vote.toHome', 'Back to the round')}</Button>}
      >
        <p>{t('pilot.vote.differ.body', 'A ballot box sees a different vote than this device does. Until that is cleared up, no ballot is offered here.')}</p>
        <BoxInfo />
        <p>{t('pilot.vote.unusable.next', 'Please tell the organizer that you see this page.')}</p>
      </Notice>
    );
  }
  if (check !== 'agree') {
    return (
      <Notice
        icon={<Inbox size={48} />}
        title={t('pilot.vote.unreachable.title', 'A ballot box is not answering')}
        actions={<Button onClick={() => { setCheck('checking'); askBoxes(); }}>{t('pilot.vote.again', 'Try again')}</Button>}
      >
        <p>{t('pilot.vote.unreachable.body', 'Before you vote, both ballot boxes have to confirm the vote. This is normal just after voting opens. Wait a few seconds, then try again.')}</p>
        <BoxInfo />
        {(missing.length > 0 || visit.step !== 'start') && <p>{t('pilot.vote.unreachable.kept', 'Your choices are kept in this tab.')}</p>}
      </Notice>
    );
  }

  if (!drafts.data) return <LoadState state={drafts} message={t('pilot.vote.reading', 'Getting your ballots…')} />;
  if (!onBallot) return <Unusable onAgain={() => { drafts.reload(); return reloadBallots(); }} />;

  if (waiting) return failedStep;

  const both = needed.length === 2;
  const total = needed.length + 2;
  const progress = (n: number) => (visit.adding ? undefined : t('pilot.vote.step', 'Step {n} of {total}', { n, total }));

  if (visit.step === 'start') {
    return (
      <StepFrame key="start" arrive={moved} progress={progress(1)} title={t('pilot.vote.start.title', 'Before you start')}>
        <StartStep drafts={onBallot.length} decides={decides} closesAt={closesAt} absent={ballots.absent ?? 0} alone={closing === 'alone'} onStart={() => go('first')} />
      </StepFrame>
    );
  }

  // Drawn once and kept, and only now: from here the ballots are shown.
  const order: BallotKind[] = !both ? needed
    : research.ballotOrder(ref) === 'approval-first' ? ['approval', 'quadratic'] : ['quadratic', 'approval'];
  const index = visit.step === 'first' ? 0 : visit.step === 'second' ? 1 : order.length;

  // Said once, when the time comes, on whichever of these steps the person is.
  const lastMinutes = (
    <p className={closing === 'far' ? styles.srOnly : styles.lastMinutes} role="status">
      {closing !== 'far' && t('pilot.vote.lastMinutes', 'Voting closes in less than 15 minutes.')}
    </p>
  );

  if (index >= order.length) {
    const toSend = both ? order : [...needed, ...missing.map((m) => m.kind)];
    return (
      <StepFrame key="review" arrive={moved} progress={progress(total)} title={t('pilot.vote.review.title', 'Check, then send')}>
        <Shown key="review" onShown={() => research.noteTiming(ref, { what: 'review-shown' })} />
        <ReviewStep
          kinds={toSend}
          changeable={needed}
          decides={decides}
          drafts={onBallot}
          choices={choices}
          credits={credits}
          closesAt={closesAt}
          alone={closing === 'alone'}
          lastMinutes={lastMinutes}
          onChange={(kind) => go(order.indexOf(kind) === 0 ? 'first' : 'second')}
          onSend={(kinds) => void send(kinds)}
        />
      </StepFrame>
    );
  }

  const kind = order[index];
  const last = index === order.length - 1;
  const leave = (step: Step) => {
    research.noteTiming(ref, { what: 'ballot-done', kind });
    go(step);
  };
  const changed = (part: Partial<Visit>) => {
    research.noteTiming(ref, { what: 'choice-changed', kind });
    change(part);
  };
  return (
    <StepFrame
      key={kind}
      arrive={moved}
      progress={progress(index + 2)}
      ballot={<><span>{ballotName(t, kind)}</span> <BallotBadge decides={kind === decides} /></>}
      title={kind === 'approval'
        ? t('pilot.vote.approval.title', 'Approve every draft you could support')
        : t('pilot.vote.quadratic.title', 'Share out your {credits} credits', { credits })}
    >
      <p className={styles.quiet}>
        {both
          ? t('pilot.vote.keepOpen', 'Keep this tab open until you have sent both ballots. Your choices are kept nowhere else before that.')
          : t('pilot.vote.keepOpenOne', 'Keep this tab open until you have sent this ballot. Your choices are kept nowhere else before that.')}
      </p>
      <Shown key={kind} onShown={() => research.noteTiming(ref, { what: 'ballot-shown', kind })} />
      {kind === 'approval'
        ? <ApprovalBallot drafts={onBallot} approved={visit.approval} onChange={(approval) => changed({ approval })} />
        : (
          <QuadraticBallot
            drafts={onBallot}
            credits={credits}
            votes={visit.quadratic}
            onChange={(quadratic) => changed({ quadratic })}
            onExplain={() => research.noteTiming(ref, { what: 'explainer-opened' })}
          />
        )}
      {lastMinutes}
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={() => leave(visit.reviewed || last ? 'review' : 'second')}>
          {visit.reviewed || last ? t('pilot.vote.toReview', 'Check your choices') : t('pilot.vote.toSecond', 'Go to the second ballot')}
        </Button>
        {!visit.reviewed && !visit.adding && (
          <Button variant="ghost" fullWidth onClick={() => leave(index === 0 ? 'start' : 'first')}>{t('pilot.vote.back', 'Back')}</Button>
        )}
      </div>
    </StepFrame>
  );
};

/** Tells the research part that a screen is on show. Renders nothing. */
const Shown: React.FC<{ onShown: () => void }> = ({ onShown }) => {
  useEffect(() => {
    onShown();
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
};

export default BallotVisit;
