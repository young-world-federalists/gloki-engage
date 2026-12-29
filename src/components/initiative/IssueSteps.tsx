// Where an issue stands among its five steps (PLAN.md 5.2 W1-A, O1-layout 2.2).
//
// Phones: one row, "Step 2 of 5 · Causes", five segments and a chevron. The
// whole row is a button that opens the five steps in place, one line each,
// with what was done in the steps behind. Wider (the step's own width, from
// 36rem): "Step 4 of 5" and the five names, the current one in ink. The browse
// bar and the rail keep their four stages; this is the issue's own five.
//
// A short issue (`timetable`, docs/SHORT_PATHWAY.md) has three numbered steps and then its
// result, which has no number: "Step 1 of 3 · Problem", three segments, and one line under
// the steps with the planned dates still ahead.
import React, { useEffect, useId, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useI18n } from '../../i18n';
import { ISSUE_STEPS, stageLabel, stepNumberOf } from '../community/stageMeta';
import { pathwayFormat, plannedDays } from '../../services/pathway/progressMessages';
import { SHORT_STEPS, datesAhead, shortStepNumber, type Timetable } from '../../services/pathway/shortPath';
import type { Step } from '../../types/pathway';
import styles from './IssueSteps.module.scss';

/** Counts for the lines of the steps behind. A count that is not known (null or absent) leaves "Done." alone. */
export interface IssueStepCounts {
  /** People who seconded the problem. */
  seconded?: number | null;
  /** Causes named. */
  causes?: number | null;
  /** Solutions added. */
  solutions?: number | null;
  /** People who voted, and the people who could vote (for a secret vote: the voter list). */
  voted?: { voters: number; couldVote: number } | null;
}

interface IssueStepsProps {
  /** The step the page shows (the snapshot's `shownStage`; a short issue's `discussion` reads 'proposals'). */
  stage: Step;
  /** Who can move the issue on, ready for a sentence ("Amina Wanjiru and Ben Otieno"); '' until known. */
  movers?: string;
  /** Who gives hearts in this issue's vote. Default 'verified'; null while not known: no line about it. */
  voteRule?: 'members' | 'verified' | null;
  counts?: IssueStepCounts;
  /** The issue's dates when it follows the short pathway: three steps and a result. Absent or null: five steps. */
  timetable?: Timetable | null;
  /** Short issues: the community's members, when known. Under three, the rule's "at least two" is not true and is not said. */
  members?: number | null;
  /** At the Vote: its result shows by itself at the close (a kept closing time, or a secret vote), so nobody moves the issue on. */
  endsByItself?: boolean;
  className?: string;
}

/** A short issue's list: its three steps, then the result (the contract's last stage). */
const SHORT_LIST: readonly Step[] = [...SHORT_STEPS, 'mandate'];
const TICK_MS = 60_000;

const known = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** The planned dates still ahead, each as a day in the reader's zone (with its time when two share a day); a date that passes while the page is open goes. */
const PlannedDates: React.FC<{ timetable: Timetable; stage: Step }> = ({ timetable, stage }) => {
  const { t, locale } = useI18n();
  const format = useMemo(() => pathwayFormat(locale), [locale]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  const ahead = datesAhead(timetable, stage, now);
  if (!ahead) return null;
  const { agreeBy, solutionsUntil, voteUntil } = timetable;
  const shown = plannedDays(ahead === 'all' ? [agreeBy, solutionsUntil, voteUntil] : [solutionsUntil, voteUntil], format);
  const [b, close] = shown.slice(-2);
  // It ends the sentence: an abbreviation's own dot ("janv.") merges with the full stop.
  const c = close.replace(/\.$/, '');
  return (
    <p className={styles.dates}>
      {ahead === 'all'
        ? t('council.p.step.datesAll', 'Planned: solutions from {a}, vote from {b}, vote closes {c}.', { a: shown[0], b, c })
        : t('council.p.step.datesVote', 'Planned: vote from {b}, vote closes {c}.', { b, c })}
    </p>
  );
};

const IssueSteps: React.FC<IssueStepsProps> = ({ stage, movers = '', voteRule = 'verified', counts, timetable, members, endsByItself = false, className }) => {
  const { t, tn } = useI18n();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const short = !!timetable;
  const steps = short ? SHORT_LIST : ISSUE_STEPS;
  const at = short ? steps.indexOf(stage) + 1 : stepNumberOf(stage);
  const nameOf = (step: Step): string => stageLabel(step, short, t);
  // A short issue's result has no number: its name stands alone.
  const atResult = short && shortStepNumber(stage) === null;
  const stepOf = atResult
    ? nameOf(stage)
    : short
      ? t('council.p.step.of', 'Step {n} of 3', { n: at })
      : t('pathway.issue.stepOf', 'Step {n} of 5', { n: at });

  const shortLine = (step: Step): string => {
    switch (step) {
      case 'problem':
        return typeof members === 'number' && members > 0 && members < 3
          ? t('council.p.step.problemAny', 'Members say if the problem matters to them and name its causes.')
          : t('council.p.step.problem', 'Members say if the problem matters to them and name its causes. Solutions can open once one in five members, and at least two, besides the person who started it, say it matters.');
      case 'vote':
        if (voteRule === null) return '';
        return voteRule === 'members'
          ? t('council.p.step.vote', 'Members give hearts to the solutions they want.')
          : t('council.p.step.voteVerified', 'Verified members give hearts to the solutions they want.');
      case 'mandate':
        return t('council.p.step.result.line', 'Everyone sees which solution got the most hearts and who will do what. If the vote is tied or nobody votes, no solution wins.');
      default:
        return t('council.p.step.solutions', 'Members add solutions and back the ones they want.');
    }
  };

  const line = (step: Step): string => {
    if (short) return shortLine(step);
    switch (step) {
      case 'problem':
        return t('pathway.issue.line.problem', 'Members second it if they share the problem. It can move on when at least half of the members have seconded it.');
      case 'discussion':
        return t('pathway.issue.line.discussion', 'Members name what causes the problem and agree or disagree with each cause.');
      case 'proposals':
        return t('pathway.issue.line.proposals', 'Members add solutions and back the ones they want.');
      case 'vote':
        if (voteRule === null) return '';
        return voteRule === 'members'
          ? t('pathway.issue.line.voteMembers', 'Members give hearts to the solutions they want.')
          : t('pathway.issue.line.vote', 'Verified members give hearts to the solutions they want.');
      case 'mandate':
        return t('pathway.issue.line.mandate', "The solution with the most hearts becomes the community's mandate. If the vote is tied or nobody votes, there is no mandate.");
    }
  };

  // What a step behind left, from counts the page already holds; "Done." when one is not known.
  const doneLine = (step: Step): string => {
    const c = counts ?? {};
    switch (step) {
      case 'problem':
        if (short && known(c.seconded)) return tn('council.p.step.doneMatters', c.seconded, { one: 'Done. It matters to 1 member.', other: 'Done. It matters to {n} members.' });
        if (known(c.seconded)) return tn('pathway.issue.doneSeconded', c.seconded, { one: 'Done. Seconded by 1 member.', other: 'Done. Seconded by {n} members.' });
        break;
      case 'discussion':
        if (known(c.causes)) return tn('pathway.issue.doneCauses', c.causes, { one: 'Done. 1 cause named.', other: 'Done. {n} causes named.' });
        break;
      case 'proposals':
        if (known(c.solutions)) return tn('pathway.issue.doneSolutions', c.solutions, { one: 'Done. 1 solution added.', other: 'Done. {n} solutions added.' });
        break;
      case 'vote':
        if (c.voted && known(c.voted.voters) && known(c.voted.couldVote) && c.voted.couldVote > 0) {
          return tn(
            'pathway.issue.doneVoted',
            c.voted.couldVote,
            { one: 'Done. {n} of the 1 member who could vote voted.', other: 'Done. {n} of the {v} members who could vote voted.' },
            { n: c.voted.voters, v: c.voted.couldVote },
          );
        }
        break;
      default:
        break;
    }
    return t('pathway.issue.done', 'Done.');
  };

  const statusOf = (i: number): 'done' | 'now' | 'up' => (i + 1 < at ? 'done' : i + 1 === at ? 'now' : 'up');

  return (
    <nav
      className={clsx(styles.steps, className)}
      aria-label={t('pathway.issue.stepsLabel', 'Steps of this issue')}
      data-pathway="steps"
    >
      {/* Phones: the row, and the five steps in place under it. */}
      <div className={styles.compact}>
        <button
          type="button"
          className={styles.row}
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((was) => !was)}
        >
          <span className={styles.rowLabel}>
            {stepOf}
            {!atResult && (
              <>
                <span aria-hidden="true"> · </span>
                {nameOf(stage)}
              </>
            )}
          </span>
          <span className={clsx(styles.segments, short && styles.segmentsShort)} aria-hidden="true">
            {(short ? SHORT_STEPS : ISSUE_STEPS).map((step, i) => (
              <span key={step} className={clsx(styles.segment, statusOf(i) !== 'up' && styles.segmentOn)} />
            ))}
          </span>
          {open
            ? <ChevronUp size={20} aria-hidden="true" className={styles.chevron} />
            : <ChevronDown size={20} aria-hidden="true" className={styles.chevron} />}
        </button>
        <div id={listId} hidden={!open} className={styles.expanded}>
          <ol className={styles.list}>
            {steps.map((step, i) => {
              const status = statusOf(i);
              const text = status === 'done'
                ? doneLine(step)
                : status === 'now'
                  ? `${t('pathway.issue.now', 'Now.')} ${line(step)}`
                  : i + 1 === at + 1
                    ? `${t('pathway.issue.next', 'Next.')} ${line(step)}`
                    : line(step);
              return (
                <li key={step} className={clsx(styles.item, styles[status])} aria-current={status === 'now' ? 'step' : undefined}>
                  <span className={styles.marker} aria-hidden="true" />
                  <div className={styles.itemText}>
                    <p className={styles.itemName}>{short && step === 'mandate' ? nameOf(step) : `${i + 1}. ${nameOf(step)}`}</p>
                    <p className={styles.itemLine}>{text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          {stage !== 'mandate' && !(stage === 'vote' && endsByItself) && movers && (
            <p className={styles.rule}>
              {t('pathway.issue.onlyMover', 'Only {mover} can move the issue to the next step. It cannot go back a step.', { mover: movers })}
            </p>
          )}
        </div>
      </div>

      {/* Wider: the five names, the current one in ink. Nothing to open: every name shows. */}
      <div className={styles.wide}>
        <p className={styles.wideLabel}>{stepOf}</p>
        <ol className={clsx(styles.names, short && styles.namesShort)}>
          {steps.map((step, i) => {
            const status = statusOf(i);
            const name = nameOf(step);
            return (
              <li key={step} className={clsx(styles.name, styles[status])} aria-current={status === 'now' ? 'step' : undefined}>
                <span
                  className={clsx(styles.segment, short && step === 'mandate' ? styles.segmentNone : status !== 'up' && styles.segmentOn)}
                  aria-hidden="true"
                />
                {status === 'done' ? (
                  <>
                    <span aria-hidden="true">{name}</span>
                    <span className={styles.srOnly}>{t('pathway.issue.stepDoneName', '{label}, done', { label: name })}</span>
                  </>
                ) : (
                  <span>{name}</span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      {timetable && <PlannedDates timetable={timetable} stage={stage} />}
    </nav>
  );
};

export default IssueSteps;
