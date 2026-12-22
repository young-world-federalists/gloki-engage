import React from 'react';
import { Button, Card } from '../../shared';
import { useI18n } from '../../../i18n';
import { rules, type BallotKind, type Draft, type TwoBallotChoices } from '../../../services/pilot';
import { whenText } from '../shared';
import AloneWarning from './AloneWarning';
import BallotBadge from './BallotBadge';
import ChoiceSummary from './ChoiceSummary';
import { ballotName } from './words';
import { otherKind } from './visit';
import styles from './vote.module.scss';

interface ReviewStepProps {
  /** The ballots about to be sent, in the order they were filled in. */
  kinds: BallotKind[];
  /** The ones that can still be changed; a ballot that is made already cannot. */
  changeable: BallotKind[];
  decides: BallotKind;
  drafts: Draft[];
  choices: TwoBallotChoices;
  credits: number;
  closesAt: number;
  /** The close is so near that a ballot no longer waits for others. */
  alone: boolean;
  /** The line that says when time runs out; the warning takes its place at the end. */
  lastMinutes: React.ReactNode;
  onChange: (kind: BallotKind) => void;
  onSend: (kinds: BallotKind[]) => void;
}

const ReviewStep: React.FC<ReviewStepProps> = ({ kinds, changeable, decides, drafts, choices, credits, closesAt, alone, lastMinutes, onChange, onSend }) => {
  const { t, locale } = useI18n();
  const both = kinds.length === 2;
  const left = credits - rules.quadraticCost(choices.quadratic);
  const empty = (kind: BallotKind) => (kind === 'approval' ? choices.approval.length === 0 : left === credits);

  const note = (kind: BallotKind): string | null => {
    if (empty(kind)) {
      if (both && kind !== decides) return t('pilot.vote.review.emptyOther', 'If you do not mean to send it empty, change it, or send only the ballot that decides.');
      return t('pilot.vote.review.empty', 'That is allowed. Your ballot counts as cast and supports no draft. If you did not mean this, change it.');
    }
    if (kind === 'quadratic' && left > 0) return t('pilot.vote.review.unspent', 'You do not have to use them all.');
    return null;
  };

  return (
    <>
      {kinds.map((kind) => (
        <Card as="section" key={kind} className={styles.reviewCard} aria-label={ballotName(t, kind)}>
          <div className={styles.reviewHead}>
            <h3 className={styles.draftTitle}>{ballotName(t, kind)}</h3>
            <BallotBadge decides={kind === decides} />
          </div>
          <ChoiceSummary kind={kind} drafts={drafts} approval={choices.approval} quadratic={choices.quadratic} credits={credits} />
          {note(kind) && <p className={styles.quiet}>{note(kind)}</p>}
          {changeable.includes(kind) && (
            <Button
              variant="secondary"
              className={styles.change}
              aria-label={`${t('pilot.vote.review.change', 'Change')}, ${ballotName(t, kind)}`}
              onClick={() => onChange(kind)}
            >
              {t('pilot.vote.review.change', 'Change')}
            </Button>
          )}
        </Card>
      ))}
      <p className={styles.lead}>
        {t('pilot.vote.review.final', 'Once sent, a ballot cannot be changed.')}{' '}
        {t('pilot.vote.review.closes', 'Voting closes {when}.', { when: whenText(closesAt, locale) })}
      </p>
      {alone ? <AloneWarning /> : lastMinutes}
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={() => onSend(kinds)}>
          {both ? t('pilot.vote.review.sendBoth', 'Send both ballots') : t('pilot.vote.review.sendOne', 'Send this ballot')}
        </Button>
        {both && (
          <Button variant="ghost" fullWidth onClick={() => onSend(kinds.filter((k) => k !== otherKind(decides)))}>
            {t('pilot.vote.review.sendDeciding', 'Send only the ballot that decides')}
          </Button>
        )}
      </div>
    </>
  );
};

export default ReviewStep;
