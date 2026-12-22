import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { useT, type TFunction } from '../../../i18n';
import { pastePage, paths, type BallotReceipt, type RoundRef } from '../../../services/pilot';
import { CopyBox } from '../shared';
import BoxInfo from './BoxInfo';
import { ballotName } from './words';
import type { Failure } from './visit';
import styles from './vote.module.scss';

interface FailedStepProps {
  roundRef: RoundRef;
  /** The ballots no box has. `reason` is missing after a reload: only that they wait here is known. */
  missing: (Pick<Failure, 'kind' | 'pasteCode'> & { reason?: Failure['reason']; madeBefore?: boolean })[];
  /** The ballots that did arrive. */
  arrived: BallotReceipt[];
  onAgain: () => void;
}

const why = (t: TFunction, reason: Failure['reason'] | undefined): string => {
  switch (reason) {
    case 'network': return t('pilot.vote.failed.network', 'The connection was lost on the way. Check that you are online, then send again.');
    case 'box': return t('pilot.vote.failed.box', 'The ballot box did not answer. Wait a minute, then send again.');
    case 'refused': return t('pilot.vote.failed.refused', 'The vote did not take it from this phone. Send again. If it is refused once more, tell the organizer.');
    case 'unknown': return t('pilot.vote.failed.unknown', 'Something went wrong on this phone. Send again. If it happens once more, tell the organizer.');
    default: return t('pilot.vote.failed.waiting', 'It is ready and waits on this phone. As far as this phone knows, no ballot box has it yet.');
  }
};

const FailedStep: React.FC<FailedStepProps> = ({ roundRef, missing, arrived, onAgain }) => {
  const t = useT();
  const navigate = useNavigate();
  const codes = missing.filter((m) => m.pasteCode);
  const madeBefore = missing.some((m) => m.madeBefore);
  const reasons = [...new Set(missing.filter((m) => !m.madeBefore).map((m) => m.reason))];
  return (
    <>
      <Banner
        tone="error"
        title={missing.length === 2
          ? t('pilot.vote.failed.both', 'Neither ballot has reached a ballot box yet.')
          : t('pilot.vote.failed.one', 'Not in the box yet: {ballot}.', { ballot: ballotName(t, missing[0].kind) })}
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
          : t('pilot.vote.failed.kept', 'Your choices are kept on this phone. Sending again sends the same choices, and nothing is counted twice.')}
      </p>
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={onAgain}>{t('pilot.vote.failed.again', 'Send again')}</Button>
        {arrived.length > 0 && (
          <Button variant="ghost" fullWidth onClick={() => navigate(paths.roundPath(roundRef))}>{t('pilot.vote.toHome', 'Back to the round')}</Button>
        )}
      </div>
      <BoxInfo />
      {codes.length > 0 && (
        <details className={styles.trouble}>
          <summary>
            {t('pilot.vote.failed.trouble', 'Trouble sending?')}
            <ChevronDown size={18} aria-hidden />
          </summary>
          <div className={styles.troubleBody}>
            {codes.map(({ kind, pasteCode }) => {
              const page = pastePage(roundRef, kind);
              return (
                <div key={kind} className={styles.paste}>
                  <h3 className={styles.draftTitle}>{ballotName(t, kind)}</h3>
                  <p className={styles.quiet}>
                    {page
                      ? t('pilot.vote.failed.paste', 'Copy this code, open the ballot box’s own page, paste the code there and hand it in. Give the code to nobody else.')
                      : t('pilot.vote.failed.pasteNoPage', 'Copy this code, ask the organizer for the address of the ballot box’s page, paste the code there yourself and hand it in. Give the code to nobody else.')}
                  </p>
                  <CopyBox text={pasteCode!} label={t('pilot.vote.failed.code', 'Code for the ballot box: {ballot}', { ballot: ballotName(t, kind) })} noShare />
                  {page && /^https?:\/\//.test(page) && (
                    <a className={styles.link} href={page} target="_blank" rel="noopener noreferrer">
                      {t('pilot.vote.failed.open', 'Open the ballot box’s page')}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}
    </>
  );
};

export default FailedStep;
