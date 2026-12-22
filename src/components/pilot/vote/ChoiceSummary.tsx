import React from 'react';
import { useT } from '../../../i18n';
import { rules, type BallotKind, type Draft } from '../../../services/pilot';
import { creditsText, votesText } from './words';
import styles from './vote.module.scss';

interface ChoiceSummaryProps {
  kind: BallotKind;
  drafts: Draft[];
  approval: number[];
  quadratic: Record<number, number>;
  credits: number;
}

/** One ballot's choices in plain words. */
const ChoiceSummary: React.FC<ChoiceSummaryProps> = ({ kind, drafts, approval, quadratic, credits }) => {
  const t = useT();
  if (kind === 'approval') {
    const chosen = drafts.filter((d) => approval.includes(d.id));
    return (
      <>
        <p>{chosen.length === 0
          ? t('pilot.vote.summary.noApproval', 'You approve none of the drafts.')
          : t('pilot.vote.approval.tally', 'You approve {n} of {all}.', { n: chosen.length, all: drafts.length })}
        </p>
        {chosen.length > 0 && <ul className={styles.summary}>{chosen.map((d) => <li key={d.id}><bdi>{d.title}</bdi></li>)}</ul>}
      </>
    );
  }
  const chosen = drafts.filter((d) => (quadratic[d.id] ?? 0) > 0).sort((a, b) => quadratic[b.id] - quadratic[a.id]);
  const spent = rules.quadraticCost(quadratic);
  return (
    <>
      {chosen.length === 0 && <p>{t('pilot.vote.summary.noVotes', 'You give no votes to any draft.')}</p>}
      {chosen.length > 0 && (
        <>
          <p>{t('pilot.vote.summary.spent', 'You use {spent} of {credits} credits.', { spent, credits })}</p>
          <ul className={styles.summary}>
            {chosen.map((d) => (
              <li key={d.id}>
                <bdi>{d.title}</bdi>
                <span className={styles.summaryVotes}>{votesText(t, quadratic[d.id])}, {creditsText(t, quadratic[d.id] ** 2)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
};

export default ChoiceSummary;
