import React, { useState } from 'react';
import { Card, Button, VouchFigure, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { isPilot } from '../../../appMode';
import { useVerification } from '../../../hooks/useVerification';
import { useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { becomeFounder } from '../../../services/verificationRegistry';
import { failureText, reportError } from '../../../services/errorText';
import ProfileFirst from './ProfileFirst';
import styles from './VerificationHub.module.scss';

/**
 * Nobody is verified on this network yet, so there is nobody to ask: said on
 * the hub, and on the request page in place of the ask field (a person can
 * arrive there from a link made before the list started again).
 * The first person's button is refused to everyone but the one the project
 * team named (ApplicationSettings.sol). It is tucked away so that nobody else
 * meets it as the page's main action; who presses it anyway is told why.
 */
const NotStarted: React.FC = () => {
  const t = useT();
  const toast = useToast();
  const { refetch } = useVerification();
  const { me } = useVerificationRegistry();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    if (!me) return;
    setBusy(true);
    try {
      await becomeFounder(me);
    } catch (err) {
      reportError('NotStarted', err);
      toast.show({ tone: 'error', message: failureText(err, t, (error) => t('verification.action.failed', 'That did not work. {error}', { error })) });
    } finally {
      // Offline, the re-read fails too: it must not leave the button locked.
      await refetch().catch(() => undefined);
      setBusy(false);
    }
  };

  return (
    <>
      <Card className={styles.statusCard}>
        <div className={styles.status}>
          <VouchFigure received={0} required={0} verified={false} className={`${styles.figure} ${styles.places0}`} />
          <div className={styles.statusWords}>
            <h2 className={styles.statusTitle}>{t('verification.founder.title', 'Nobody is verified on this network yet')}</h2>
            <p className={styles.statusBody}>
              {t(
                'verification.founder.wait',
                'The first verified person is someone from the project team. Come back once they have started. Then you can ask someone who knows you to vouch for you.',
              )}
            </p>
            {/* Pilot: vouching is a mark of trust and never a gate (docs/PILOT.md, decision 8). */}
            {isPilot && <p className={styles.statusBody}>{t('pilot.shared.verify.notNeeded', 'You do not need this to write or vote in a round.')}</p>}
          </div>
        </div>
      </Card>
      <details className={styles.team}>
        <summary>{t('verification.founder.team', 'For the project team')}</summary>
        <div className={styles.teamBody}>
          <p className={styles.statusBody}>
            {t('verification.founder.body', 'If the project team has named you as the first person on this network, you can verify yourself here. It is refused to anyone else.')}
          </p>
          <ProfileFirst>
            <Button variant="secondary" disabled={busy || !me} onClick={() => void start()}>
              {t('gate.getVerified', 'Get verified')}
            </Button>
          </ProfileFirst>
        </div>
      </details>
    </>
  );
};

export default NotStarted;
