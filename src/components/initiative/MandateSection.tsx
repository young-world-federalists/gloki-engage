import React, { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import AgreeWithResult from '../mandate/AgreeWithResult';
import ResultReach from '../mandate/ResultReach';
import SecretCount from '../mandate/SecretCount';
import { MissedBallot, NotRead, UnsentHearts } from '../mandate/SecretStanding';
import { unsentAtClose } from '../collaboration/flows/voting/openBallot';
import FollowUps from '../mandate/FollowUps';
import Button from '../shared/Button';
import { useI18n } from '../../i18n';
import { useMandate, useMandateWords } from '../../hooks/useMandate';
import { useAppSelector } from '../../store/hooks';
import { usePledges } from '../../hooks/usePledges';
import { useIssueMoverDetail } from '../../hooks/useIssueMovers';
import { VOTERS, msgText } from '../../services/pathway/progressMessages';
import { isStanding } from '../../services/pathway/pledges';
import type { MandateRecord } from '../../services/pathway/mandateRecord';
import {
  SECRET_PEOPLE,
  methodLine,
  noWinnerLine,
  optionLines,
  optionText,
} from '../../services/pathway/mandateRecord';
import styles from './MandateSection.module.scss';

interface MandateSectionProps {
  issueId: string;
  communityId: string;
  /** Told how the vote ended each time it is read (the issue page's box and steps say it too). */
  onRecord?: (record: MandateRecord | null) => void;
  /** Told whether a secret vote's ballots are still being opened. */
  onCounting?: (counting: boolean) => void;
  /** Hearts were left on the reader's open ballot, on this page, when voting closed. */
  unsentHearts?: boolean;
  /** Told what the reader did with the result, from what this section reads anyway. */
  onAnswer?: (answer: ResultAnswer) => void;
}

/** The reader's own answer to a result: they agree with it, and have an open pledge (null while not read). */
export interface ResultAnswer {
  agreed: boolean;
  pledged: boolean | null;
}

/** The id of the part where a reader agrees with the result: the box brings them here. */
export const MANDATE_BACKING_ID = 'mandate-backing';

/**
 * The issue page's Mandate section (PLAN.md 5.2 W1-G; W2-1 places it). Kept short: the
 * winning solution, its writer and how many voted, or, when the vote ended with no winner, the
 * line that says why. Then how far the result reaches (never folded), agreeing with it and how many
 * pledges are open (a winner only), every option's result behind "All results", and the way to the
 * result's own page, where pledging is. It names the winning writer, never a voter.
 *
 * The winning solution carries `data-pathway="first-item"` (tools/ui-check/pathway-layout.mjs).
 */
const MandateSection: React.FC<MandateSectionProps> = ({ issueId, communityId, onRecord, onCounting, onAnswer, unsentHearts = false }) => {
  const { t, tn } = useI18n();
  const data = useMandate(issueId, communityId);
  const shownRecord = data.state === 'ready' ? data.record : null;
  useEffect(() => {
    onRecord?.(shownRecord);
  }, [onRecord, shownRecord]);
  const counting = data.state === 'counting';
  useEffect(() => {
    onCounting?.(counting);
  }, [onCounting, counting]);
  const words = useMandateWords(data, issueId, communityId);
  const { isMover } = useIssueMoverDetail(issueId);
  const pledges = usePledges(issueId, communityId, data);
  const openPledges = pledges.pledges.filter(isStanding).length;
  const me = useAppSelector((s) => s.user.publicKey)?.toLowerCase();
  const pledged = pledges.ready ? pledges.pledges.some((p) => isStanding(p) && p.author.toLowerCase() === me) : null;
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    onAnswer?.({ agreed, pledged });
  }, [onAnswer, agreed, pledged]);
  const [open, setOpen] = useState(false);
  const resultsId = useId();
  const { record, winner, state, credits } = data;
  const say = (m: Parameters<typeof msgText>[2]) => msgText(t, tn, m);

  let body: React.ReactNode;
  if (state === 'error' || state === 'unread' || state === 'unusable') {
    body = <NotRead state={state} onRetry={data.refresh} />;
  } else if (state === 'noResult') {
    body = <p className={styles.note}>{t('mandate.real.noResult', 'This issue has no result yet. It shows here after the vote.')}</p>;
  } else if (state === 'counting') {
    body = (
      <p className={styles.note} role="status">
        {t('council.v.counting', 'The ballot boxes are opening the ballots. The result shows here by itself, nobody has to publish it.')}
      </p>
    );
  } else if (state === 'uncounted') {
    body = <p className={styles.note}>{t('council.v.uncounted', 'The ballot boxes did not open the ballots in time, so this vote has no result.')}</p>;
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
          <div className={styles.outcome}>
            <p className={styles.chosen} data-pathway="first-item">{winner.text}</p>
            {winner.author && (
              <p className={styles.meta}>{t('pathway.mandate.writtenBy', 'Written by {name}', { name: words.name(winner.author) })}</p>
            )}
            {/* Who voted and who could is said once, in "How far this result reaches" right below (26 Dec 2026). */}
          </div>
        ) : (
          <div className={styles.outcome}>
            {noWinner && <p className={styles.chosen} data-pathway="first-item">{say(noWinner)}</p>}
            {isMover && (
              <Link className={styles.link} to={`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`}>
                {t('pathway.mandate.newIssueFrom', 'Start a new issue from this one')}
              </Link>
            )}
          </div>
        )}

        <ResultReach record={record} community={words.community} communityId={communityId} verified={data.verifiedVoters} level={3} />

        <FollowUps issueId={issueId} communityId={communityId} level={3} />

        {won && (
          <div className={styles.respond} id={MANDATE_BACKING_ID} tabIndex={-1}>
            <h3 className={styles.subheading}>{t('council.r.respond.heading', 'What will you do with it?')}</h3>
            <AgreeWithResult issueId={issueId} communityId={communityId} brief onMine={setAgreed} />
            {openPledges > 0 && (
              <p className={styles.note}>{tn('council.r.pledges.open', openPledges, { one: '{n} open pledge', other: '{n} open pledges' })}</p>
            )}
          </div>
        )}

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
          {won ? t('council.r.result.read', 'Read the result, pledges and updates') : t('council.a.readRecord', 'Read how the vote went')}
        </Link>
        {/* The same foot line as on the result's own page (MandateDocument). */}
        <p className={styles.note}>
          {t('council.a.earlyNote', 'Gloki is the app. The Global Democracy Initiative is the volunteer team that makes it, a project of Young World Federalists. This is an early version. The software has not been audited.')}
        </p>
      </>
    );
  }

  return (
    <section id="mandate" className={styles.section} aria-labelledby="mandate-heading">
      <h2 id="mandate-heading" tabIndex={-1} className={styles.heading}>{t('council.a.resultHeading', 'The result')}</h2>
      {unsentAtClose(unsentHearts, data.readerVoted) && <UnsentHearts />}
      {body}
      {data.missedBallot && <MissedBallot />}
      {data.secretClosed && <SecretCount issueId={issueId} communityId={communityId} state={state} record={shownRecord} refresh={data.refresh} />}
    </section>
  );
};

export default MandateSection;
