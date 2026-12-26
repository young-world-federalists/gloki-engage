import React, { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import ErrorBoundary from '../shared/ErrorBoundary';
import StageGate from '../community/StageGate';
import ResultReach from '../mandate/ResultReach';
import FollowUps from '../mandate/FollowUps';
import Button from '../shared/Button';
import ConvictionStaking from '../collaboration/flows/voting/ConvictionStaking';
import { useI18n } from '../../i18n';
import { useMandate, useMandateWords } from '../../hooks/useMandate';
import { useMandateBacking } from '../../hooks/useMandateBacking';
import { useIssueMoverDetail } from '../../hooks/useIssueMovers';
import { isDemoDataMode } from '../../services/dataMode';
import { VOTERS, msgText } from '../../services/pathway/progressMessages';
import type { MandateRecord } from '../../services/pathway/mandateRecord';
import {
  BACKERS,
  BACKING_RULE,
  SECRET_PEOPLE,
  methodLine,
  noWinnerLine,
  optionLines,
  optionText,
  votedLines,
} from '../../services/pathway/mandateRecord';
import styles from './MandateSection.module.scss';

interface MandateSectionProps {
  issueId: string;
  communityId: string;
  /** Told how the vote ended each time it is read (the issue page's box and steps say it too). */
  onRecord?: (record: MandateRecord | null) => void;
}

/** The backing part's id: the box's "Back this mandate" brings the reader here. */
export const MANDATE_BACKING_ID = 'mandate-backing';

/**
 * The issue page's Mandate section (PLAN.md 5.2 W1-G; W2-1 places it). First the decision: the
 * winning solution, its writer and how many voted, or, when the vote ended with no winner, the
 * line that says why. Then how far the result reaches (never folded), backing (a winner only), every option's result behind "All results",
 * and the way to the mandate's own page. It names the winning writer, never a voter.
 *
 * The decision carries `data-pathway="first-item"` (tools/ui-check/pathway-layout.mjs).
 */
const MandateSection: React.FC<MandateSectionProps> = ({ issueId, communityId, onRecord }) => {
  const { t, tn } = useI18n();
  const data = useMandate(issueId, communityId);
  const shownRecord = data.state === 'ready' ? data.record : null;
  useEffect(() => {
    onRecord?.(shownRecord);
  }, [onRecord, shownRecord]);
  const words = useMandateWords(data, issueId, communityId);
  const { isMover } = useIssueMoverDetail(issueId);
  const [open, setOpen] = useState(false);
  const resultsId = useId();
  const { record, winner, state, credits } = data;
  const say = (m: Parameters<typeof msgText>[2]) => msgText(t, tn, m);

  let body: React.ReactNode;
  if (state === 'error') {
    body = <p className={styles.note}>{t('pathway.mandate.sectionFailed', 'The result did not load. Reload the page to try again.')}</p>;
  } else if (state === 'noResult') {
    body = <p className={styles.note}>{t('mandate.real.noResult', 'This issue has no result yet. The mandate shows here after the vote.')}</p>;
  } else if (state === 'noList') {
    body = (
      <>
        <p className={styles.note}>{say(VOTERS.unread())}</p>
        <Button size="sm" variant="secondary" onClick={data.refresh}>{t('common.retry', 'Try again')}</Button>
      </>
    );
  } else if (!record) {
    body = <p className={styles.note} role="status">{t('common.loading', 'Loading…')}</p>;
  } else {
    const won = record.outcome === 'winner' && !!winner;
    const noWinner = noWinnerLine(record, words.fmt);
    body = (
      <>
        {won ? (
          <div className={styles.decision}>
            <p className={styles.chosen} data-pathway="first-item">{winner.text}</p>
            {winner.author && (
              <p className={styles.meta}>{t('pathway.mandate.writtenBy', 'Written by {name}', { name: words.name(winner.author) })}</p>
            )}
            {votedLines(record, words).map((m, i) => <p key={i} className={styles.note}>{say(m)}</p>)}
          </div>
        ) : (
          <div className={styles.decision}>
            {noWinner && <p className={styles.chosen} data-pathway="first-item">{say(noWinner)}</p>}
            {votedLines(record, words).map((m, i) => <p key={i} className={styles.note}>{say(m)}</p>)}
            {isMover && (
              <Link className={styles.link} to={`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`}>
                {t('pathway.mandate.newIssueFrom', 'Start a new issue from this one')}
              </Link>
            )}
          </div>
        )}

        <ResultReach record={record} community={words.community} level={3} />

        <FollowUps issueId={issueId} communityId={communityId} level={3} />

        {won && <SectionBacking issueId={issueId} communityId={communityId} />}

        {record.options.length > 0 && (
          <div className={styles.results}>
            <button
              type="button"
              className={styles.fold}
              aria-expanded={open}
              aria-controls={open ? resultsId : undefined}
              onClick={() => setOpen((v) => !v)}
            >
              {t('pathway.mandate.allResults', 'All results')}
              {open ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
            </button>
            {open && (
              <div id={resultsId} className={styles.resultsBody}>
                <p className={styles.note}>{say(methodLine(credits))}</p>
                <ul className={styles.options}>
                  {optionLines(record).map((line) => (
                    <li key={line.id} className={styles.option}>{optionText(t, tn, line, words.fmt)}</li>
                  ))}
                </ul>
                {record.secret && <p className={styles.note}>{say(SECRET_PEOPLE())}</p>}
              </div>
            )}
          </div>
        )}

        <Link className={styles.link} to={`/mandate/${communityId}/${issueId}`}>
          {won ? t('pathway.mandate.read', 'Read the mandate') : t('council.a.readRecord', 'Read how the vote went')}
        </Link>
      </>
    );
  }

  return (
    <section id="mandate" className={styles.section} aria-labelledby="mandate-heading">
      <h2 id="mandate-heading" tabIndex={-1} className={styles.heading}>{t('council.a.resultHeading', 'The result')}</h2>
      {body}
    </section>
  );
};

/** Backing, under the result: a plain count on a real page, the conviction control in the demo. */
const SectionBacking: React.FC<Omit<MandateSectionProps, 'onRecord'>> = ({ issueId, communityId }) => {
  const { t, tn } = useI18n();
  const demo = isDemoDataMode();
  // The count is for everyone who can read the issue; the button sits behind the stage's gate.
  const { backing } = useMandateBacking(demo ? null : issueId);
  return (
    <div className={styles.backing} id={MANDATE_BACKING_ID}>
      <h3 className={styles.subheading} tabIndex={-1}>{t('pathway.mandate.backingHeading', 'Backing')}</h3>
      {!demo && backing && <p className={styles.body}>{msgText(t, tn, BACKERS(backing.count))}</p>}
      {!demo && <p className={styles.note}>{msgText(t, tn, BACKING_RULE())}</p>}
      <ErrorBoundary fallbackMessage={t('mandate.stakeError', 'Backing did not load. This error does not change what you saved before.')}>
        <StageGate communityId={communityId} issueId={issueId} stage="mandate" pathway>
          <ConvictionStaking
            instanceId={`${issueId}_conviction`}
            parentContractId={issueId}
            stageKey="convictionContractId"
            summary={false}
            compact
          />
        </StageGate>
      </ErrorBoundary>
    </div>
  );
};

export default MandateSection;
