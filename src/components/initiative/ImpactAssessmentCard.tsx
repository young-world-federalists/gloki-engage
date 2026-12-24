import React from 'react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { displayNameFor } from '../../utils/displayName';
import { formatDateTime } from '../../utils/formatDateTime';
import { UserIdentity } from '../shared';
import type { ImpactAssessment, TargetsCause } from '../collaboration/flows/voting/approvalApi';
import type { TrustState } from '../../services/trustModel';
import styles from './ImpactAssessmentCard.module.scss';

interface ImpactAssessmentCardProps {
  assessment: ImpactAssessment;
  /** 1-based position among this solution's checks. Kept for the callers; the list's heading gives the count. */
  index: number;
  /** Kept for the callers (the most checks a solution takes). */
  max?: number;
  trustState?: TrustState;
}

/**
 * One "Check its effects" (an impact assessment): who checked and when, then
 * the seven answers under the questions they answer, in plain words. Used on
 * the Solutions board, the ballot, the vote preview and the mandate card.
 * Resolves the writer's name itself ("You" for the reader).
 */
const ImpactAssessmentCard: React.FC<ImpactAssessmentCardProps> = ({ assessment, trustState }) => {
  const { t, locale } = useI18n();
  const profiles = useAppSelector((s) => s.communities.profiles);
  const publicKey = useAppSelector((s) => s.user.publicKey);

  const authorName = displayNameFor(profiles[assessment.author], assessment.author, { readerId: publicKey ?? undefined, locale });

  const targets: Record<TargetsCause, string> = {
    cause: t('pathway.solutions.effectsTheCause', 'The cause'),
    symptom: t('pathway.solutions.effectsTheEffects', 'The effects'),
    both: t('pathway.solutions.effectsBoth', 'Both'),
  };
  const rows: [string, string][] = [
    [t('pathway.solutions.effectsRowTarget', 'What it tries to change'), assessment.target],
    [t('pathway.solutions.effectsRowCause', 'The cause, or only the effects'), targets[assessment.targetsCause] ?? assessment.targetsCause],
    [t('pathway.solutions.effectsRowHow', 'How it would work'), assessment.mechanism],
    [t('pathway.solutions.effectsRowElse', 'What else could change'), assessment.broaderEffects],
    [t('pathway.solutions.effectsRowWrong', 'What could go wrong'), assessment.risks],
    [t('pathway.solutions.effectsRowGiveUp', 'What we would give up'), assessment.opportunityCosts],
    [t('pathway.solutions.effectsRowWhen', 'How soon, and for how long'), assessment.timeHorizon],
  ];

  return (
    <div className={styles.card}>
      <p className={styles.header}>
        <UserIdentity name={authorName} countryCode={profiles[assessment.author]?.country} trustState={trustState} size="sm" />
        <span className={styles.timestamp}>{formatDateTime(assessment.timestamp, locale)}</span>
      </p>
      <dl className={styles.rows}>
        {rows.map(([label, answer]) => (
          <div key={label} className={styles.row}>
            <dt>{label}</dt>
            <dd>{answer}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

export default ImpactAssessmentCard;
