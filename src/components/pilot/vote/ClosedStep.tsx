import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../../shared';
import { useT } from '../../../i18n';
import { paths, type BallotKind, type BallotReceipt, type RoundRef } from '../../../services/pilot';
import { ballotName } from './words';
import styles from './vote.module.scss';

interface ClosedStepProps {
  roundRef: RoundRef;
  /** The ballots that voting closed on. */
  missing: BallotKind[];
  /** The ballots that were refused before that, because the paper was used on another device for example: these may be counted. */
  refused: BallotKind[];
  /** The ballots a box took: arrived, but for one whose receipt says that the ledger should show it by now and does not. */
  arrived: BallotReceipt[];
  decides: BallotKind;
}

/**
 * Voting closed while a ballot was on its way: the boxes said so, and this page
 * has not read the vote as closed yet. Nothing here sends again, and nothing is
 * read: once the closing time has come, the page reads the vote like everyone's.
 */
const ClosedStep: React.FC<ClosedStepProps> = ({ roundRef, missing, refused, arrived, decides }) => {
  const t = useT();
  const navigate = useNavigate();
  // Overdue: a box took it, but the ledger as last read does not show it, so nobody may say that it arrived.
  const there = arrived.filter((r) => r.onLedger !== false);
  const overdue = arrived.filter((r) => r.onLedger === false);
  return (
    <>
      {missing.length > 0 && (
        <Banner
          tone="warning"
          title={missing.length === 2
            ? t('pilot.vote.late.both', 'Voting closed before your two ballots arrived.')
            : t('pilot.vote.late.one', 'Voting closed before this ballot arrived: {ballot}.', { ballot: ballotName(t, missing[0]) })}
        >
          <p className={styles.reason}>
            {missing.length === 2
              ? t('pilot.vote.late.bothBody', 'The ballot boxes take no more ballots for this vote. As far as this device knows, neither ballot is counted. Sending them again would not change that.')
              : t('pilot.vote.late.oneBody', 'The ballot boxes take no more ballots for this vote. As far as this device knows, this ballot is not counted. Sending it again would not change that.')}
          </p>
          {missing.length === 1 && (missing[0] === decides ? arrived.length > 0 : there.length > 0) && (
            <p className={styles.reason}>
              {missing[0] === decides
                ? t('pilot.vote.late.deciding', 'It is the ballot that decides.')
                : t('pilot.vote.late.comparison', 'It is only for comparison. Your ballot that decides arrived.')}
            </p>
          )}
        </Banner>
      )}
      {refused.map((kind) => (
        <Banner key={kind} tone="warning">
          {t('pilot.vote.late.refused', 'The vote did not take this one from this device: {ballot}. If you voted on another device, that ballot may still be counted.', { ballot: ballotName(t, kind) })}
        </Banner>
      ))}
      {overdue.map(({ kind, receiptCode }) => (
        <Banner key={kind} tone="warning" title={ballotName(t, kind)}>
          <p className={styles.reason}>
            {t('pilot.vote.receipt.tooLate', 'Voting closed before a ballot could be sent again. A ballot box took it earlier, so it may still be counted. This page will say so once it has read the closed vote.')}
          </p>
          <span className={styles.code}>{receiptCode}</span>
        </Banner>
      ))}
      {there.map(({ kind, receiptCode }) => (
        <Banner key={kind} tone="success">
          {t('pilot.vote.failed.arrived', 'This one arrived: {ballot}, receipt code {code}. You do not have to send it again.', { ballot: ballotName(t, kind), code: receiptCode })}
        </Banner>
      ))}
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={() => navigate(paths.roundPath(roundRef))}>{t('pilot.vote.toHome', 'Back to the round')}</Button>
      </div>
    </>
  );
};

export default ClosedStep;
