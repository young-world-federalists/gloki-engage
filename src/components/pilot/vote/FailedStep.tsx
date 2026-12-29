import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../../shared';
import { useT, type TFunction } from '../../../i18n';
import { paths, type BallotReceipt, type RoundRef } from '../../../services/pilot';
import BoxInfo from './BoxInfo';
import PasteCodes from './PasteCodes';
import { ballotName } from './words';
import type { Failure } from './visit';
import styles from './vote.module.scss';

/** Every reason after which sending again can work. What met the close of voting has a screen of its own (ClosedStep). */
type Reason = Exclude<Failure['reason'], 'closed' | 'closed-here'>;

interface FailedStepProps {
  roundRef: RoundRef;
  /**
   * The ballots that are not with both boxes. `reason` is missing after a
   * reload: only that they wait here is known. `made`: the ballot itself
   * exists and is kept on the device; otherwise only the choices are, in this tab.
   */
  missing: { kind: Failure['kind']; made: boolean; reason?: Reason; madeBefore?: boolean }[];
  /** The ballots that did arrive. */
  arrived: BallotReceipt[];
  onAgain: () => void;
}

const why = (t: TFunction, reason: Reason | undefined): string => {
  switch (reason) {
    case 'network': return t('pilot.vote.failed.network', 'The connection was lost on the way. Check that you are online, then send again.');
    case 'box': return t('pilot.vote.failed.box', 'A ballot box did not answer, and a ballot needs both boxes. Wait a minute, then send again.');
    case 'refused': return t('pilot.vote.failed.refused', 'The vote did not take it from this device. Send again. If it is refused once more, tell the organizer.');
    case 'unknown': return t('pilot.vote.failed.unknown', 'Something went wrong on this device. Send again. If it happens once more, tell the organizer.');
    default: return t('pilot.vote.failed.waiting', 'It is ready and waits on this device. As far as this device knows, the two ballot boxes do not both have it yet.');
  }
};

const FailedStep: React.FC<FailedStepProps> = ({ roundRef, missing, arrived, onAgain }) => {
  const t = useT();
  const navigate = useNavigate();
  const madeBefore = missing.some((m) => m.madeBefore);
  const reasons = [...new Set(missing.filter((m) => !m.madeBefore).map((m) => m.reason))];
  return (
    <>
      <Banner
        tone="error"
        title={missing.length === 2
          ? t('pilot.vote.failed.both', 'Neither ballot has reached both ballot boxes yet.')
          : t('pilot.vote.failed.one', 'Not with both ballot boxes yet: {ballot}.', { ballot: ballotName(t, missing[0].kind) })}
      >
        {reasons.map((reason) => <p key={reason ?? 'waiting'} className={styles.reason}>{why(t, reason)}</p>)}
        {madeBefore && (
          <p className={styles.reason}>
            {t('pilot.vote.failed.madeBefore', 'This device had already made a ballot with other choices. A ballot that is made cannot change, so sending again sends that one.')}
          </p>
        )}
      </Banner>
      {arrived.map(({ kind, receiptCode }) => (
        <Banner key={kind} tone="success">
          {t('pilot.vote.failed.arrived', 'This one arrived: {ballot}, receipt code {code}. You do not have to send it again.', { ballot: ballotName(t, kind), code: receiptCode })}
        </Banner>
      ))}
      <p className={styles.lead}>
        {madeBefore
          ? t('pilot.vote.failed.twice', 'Nothing is counted twice.')
          : missing.every((m) => m.made)
            ? t('pilot.vote.failed.kept', 'Your choices are kept on this device, also if you close this tab. Sending again sends the same choices, and nothing is counted twice.')
            : t('pilot.vote.failed.keptTab', 'Your choices are kept in this tab, so keep it open. Sending again sends the same choices, and nothing is counted twice.')}
      </p>
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={onAgain}>{t('pilot.vote.failed.again', 'Send again')}</Button>
        {arrived.length > 0 && (
          <Button variant="ghost" fullWidth onClick={() => navigate(paths.roundPath(roundRef))}>{t('pilot.vote.toHome', 'Back to the round')}</Button>
        )}
      </div>
      <BoxInfo />
      <PasteCodes roundRef={roundRef} kinds={missing.map((m) => m.kind)} />
    </>
  );
};

export default FailedStep;
