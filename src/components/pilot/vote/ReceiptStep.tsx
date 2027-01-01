import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleCheck } from 'lucide-react';
import { Banner, Button, Card } from '../../shared';
import { useI18n } from '../../../i18n';
import { paths, type BallotKind, type BallotReceipt, type Draft, type RoundRef } from '../../../services/pilot';
import { ballotCheckText, Section, whenText } from '../shared';
import SurveyBlock from '../reflect/SurveyBlock';
import BoxInfo from './BoxInfo';
import PasteCodes from './PasteCodes';
import ChoiceSummary from './ChoiceSummary';
import { ballotName } from './words';
import styles from './vote.module.scss';

interface ReceiptStepProps {
  roundRef: RoundRef;
  receipts: BallotReceipt[];
  /** Ballots that did not arrive before the vote closed. */
  lost: BallotKind[];
  drafts: Draft[] | null;
  credits: number;
  closesAt: number;
  closed: boolean;
  /** Offered while the comparison ballot can still be added. */
  onAdd?: () => void;
  /** Sends these ballots again: offered while voting is open, for ballots that should have been on the ledger by now. */
  onAgain?: (kinds: BallotKind[]) => void;
  /** The boxes said that voting has closed, before this page read it so: nothing can be sent any more. */
  tooLate?: boolean;
  /** Sending again was just tried and did not reach both boxes. */
  stillAway?: boolean;
  /** The last Send met ballots this device had sent before. */
  before?: boolean;
}

const ReceiptStep: React.FC<ReceiptStepProps> = ({ roundRef, receipts, lost, drafts, credits, closesAt, closed, onAdd, onAgain, tooLate, stillAway, before }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [shown, setShown] = useState(false);
  const when = whenText(closesAt, locale);
  // Overdue: the boxes named a time, it has passed, and the ledger as last read does not show the ballot.
  const overdue = receipts.filter((r) => r.onLedger === false);
  const status = ({ onLedger }: BallotReceipt): string => {
    if (onLedger) return t('pilot.vote.receipt.onLedger', 'Received and on the public record');
    if (onLedger === null) return t('pilot.vote.receipt.withBoxes', 'Received and on its way. The ballot boxes put ballots on the public record in groups, and at once in the last minutes before voting closes.');
    return closed ? t('pilot.vote.receipt.notCounted', 'Not counted') : t('pilot.vote.receipt.notThere', 'Received, but not on the public record yet');
  };

  return (
    <>
      {!(closed && overdue.length === receipts.length) && (
        <div className={styles.arrived}>
          <CircleCheck size={28} aria-hidden />
          <p>
            {closed
              ? t('pilot.vote.receipt.secretClosed', 'No name is attached to a ballot. Voting has closed, and anyone can check the count.')
              : t('pilot.vote.receipt.secret', 'No name is attached to a ballot. Ballots stay sealed until voting closes, and then anyone can check the count. The result opens {when}.', { when })}
            {ballotCheckText(t) && <span className={styles.aside}>{ballotCheckText(t)}</span>}
          </p>
        </div>
      )}
      {before && (
        <Banner tone="info">
          {t('pilot.vote.receipt.before', 'This device had already sent a ballot, perhaps from another tab. A sent ballot cannot change, so the choices you made just now were not used where one was in the box already.')}
        </Banner>
      )}
      {lost.map((kind) => (
        <Banner key={kind} tone="warning">
          {t('pilot.vote.receipt.lost', 'As far as this device knows, this one did not arrive before voting closed, so it is not counted: {ballot}.', { ballot: ballotName(t, kind) })}
        </Banner>
      ))}
      {closed && overdue.map(({ kind, receiptCode }) => (
        <Banner key={kind} tone="error" title={t('pilot.vote.receipt.goneTitle', 'Not counted: {ballot}.', { ballot: ballotName(t, kind) })}>
          <p className={styles.reason}>
            {t('pilot.vote.receipt.gone', 'A ballot box took it, but it did not reach the public record before voting closed. Please tell the organizer and give the receipt code {code}. The code notes that this device handed the ballot in. It says nothing about your choices.', { code: receiptCode })}
          </p>
        </Banner>
      ))}
      {!closed && overdue.length > 0 && (
        <Banner tone="warning">
          <p className={styles.reason}>
            {tooLate
              ? t('pilot.vote.receipt.tooLate', 'Voting closed before a ballot could be sent again. A ballot box took it earlier, so it may still be counted. This page will say so once it has read the closed vote.')
              : stillAway
              ? t('pilot.vote.receipt.stillAway', 'Sending again did not reach both ballot boxes. Wait a minute, then try once more. It cannot count twice.')
              : t('pilot.vote.receipt.late', 'A ballot should have reached the public record by now and has not. Send it again before voting closes. It cannot count twice.')}
          </p>
          {onAgain && <Button variant="secondary" onClick={() => onAgain(overdue.map((r) => r.kind))}>{t('pilot.vote.failed.again', 'Send again')}</Button>}
        </Banner>
      )}
      {!closed && !tooLate && <PasteCodes roundRef={roundRef} kinds={overdue.map((r) => r.kind)} />}

      <Card className={styles.receipts}>
        <ul className={styles.codes}>
          {receipts.map((r) => (
            <li key={r.kind}>
              <span className={styles.codeName}>{ballotName(t, r.kind)}</span>
              <span className={styles.code}>{r.receiptCode}</span>
              <span className={styles.quiet}>
                {status(r)}
              </span>
            </li>
          ))}
        </ul>
        <p className={styles.quiet}>{t('pilot.vote.receipt.codeMeans', 'A receipt code only shows that a ballot was handed in. It says nothing about your choices.')}</p>
        <BoxInfo />
      </Card>

      <div className={styles.actions}>
        <Button
          size="lg"
          fullWidth
          onClick={() => navigate(paths.roundPath(roundRef, closed ? 'result' : ''))}
        >
          {closed ? t('pilot.vote.toResult', 'Go to the result') : t('pilot.vote.toHome', 'Back to the round')}
        </Button>
        {onAdd && (
          <Button variant="secondary" fullWidth onClick={onAdd}>
            {t('pilot.vote.receipt.add', 'Add the comparison ballot')}
          </Button>
        )}
        {drafts && (
          <Button variant="ghost" fullWidth aria-expanded={shown} onClick={() => setShown(!shown)}>
            {shown ? t('pilot.vote.receipt.hide', 'Hide my choices') : t('pilot.vote.receipt.show', 'Show my choices on this device')}
          </Button>
        )}
      </div>

      {shown && drafts && (
        <p className={styles.quiet}>{t('pilot.vote.receipt.kept', 'Your choices are kept in this browser. Anyone who uses it on this device can open them here.')}</p>
      )}
      {shown && drafts && receipts.map((r) => (
        <Section key={r.kind} level={3} title={ballotName(t, r.kind)} className={styles.mine}>
          <ChoiceSummary kind={r.kind} drafts={drafts} approval={r.approval ?? []} quadratic={r.quadratic ?? {}} credits={credits} />
        </Section>
      ))}

      <SurveyBlock moment="after-sending" />
    </>
  );
};

export default ReceiptStep;
