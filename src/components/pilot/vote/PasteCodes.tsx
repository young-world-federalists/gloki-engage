import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useT } from '../../../i18n';
import { pasteCode, type BallotKind, type RoundRef } from '../../../services/pilot';
import { CopyBox } from '../shared';
import { ballotName } from './words';
import styles from './vote.module.scss';

/**
 * The way round for ballots that are made and not with both boxes: each one's
 * sealed code, for a ballot box's own page. Read from the device, so it is
 * here after a reload and in another tab too. Nothing when no ballot has one.
 */
const PasteCodes: React.FC<{ roundRef: RoundRef; kinds: BallotKind[] }> = ({ roundRef, kinds }) => {
  const t = useT();
  const codes = kinds.flatMap((kind) => {
    const found = pasteCode(roundRef, kind);
    return found ? [{ kind, ...found }] : [];
  });
  if (codes.length === 0) return null;
  return (
    <details className={styles.trouble}>
      <summary>
        {t('pilot.vote.failed.trouble', 'Trouble sending?')}
        <ChevronDown size={18} aria-hidden />
      </summary>
      <div className={styles.troubleBody}>
        {codes.map(({ kind, code, page }) => (
          <div key={kind} className={styles.paste}>
            <h3 className={styles.draftTitle}>{ballotName(t, kind)}</h3>
            <p className={styles.quiet}>
              {page
                ? t('pilot.vote.failed.paste', 'Copy this code, open the ballot box’s own page, paste the code there and hand it in. Give the code to nobody else.')
                : t('pilot.vote.failed.pasteNoPage', 'Copy this code, ask the organizer for the address of the ballot box’s page, paste the code there yourself and hand it in. Give the code to nobody else.')}
            </p>
            <CopyBox text={code} label={t('pilot.vote.failed.code', 'Code for the ballot box: {ballot}', { ballot: ballotName(t, kind) })} noShare />
            {page && /^https?:\/\//.test(page) && (
              <a className={styles.link} href={page} target="_blank" rel="noopener noreferrer">
                {t('pilot.vote.failed.open', 'Open the ballot box’s page')}
              </a>
            )}
          </div>
        ))}
      </div>
    </details>
  );
};

export default PasteCodes;
