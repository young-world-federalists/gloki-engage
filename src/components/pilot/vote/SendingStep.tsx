import React, { useEffect } from 'react';
import clsx from 'clsx';
import { Check, Circle, Loader2 } from 'lucide-react';
import { ProgressBar } from '../../shared';
import { useT } from '../../../i18n';
import type { BallotKind, SendProgress, SendStep } from '../../../services/pilot';
import { ballotName } from './words';
import styles from './vote.module.scss';

const ORDER: SendStep[] = ['checking', 'proving', 'sealing', 'sending', 'done'];

/** What is happening while the ballots are made and handed in. */
const SendingStep: React.FC<{ progress: SendProgress; kinds: BallotKind[] }> = ({ progress, kinds }) => {
  const t = useT();
  const at = ORDER.indexOf(progress.step);
  const lines = [
    t('pilot.vote.sending.checking', 'Checking the vote'),
    kinds.length === 2 ? t('pilot.vote.sending.proving', 'Making your ballots') : t('pilot.vote.sending.provingOne', 'Making your ballot'),
    kinds.length === 2 ? t('pilot.vote.sending.sealing', 'Sealing them') : t('pilot.vote.sending.sealingOne', 'Sealing it'),
    kinds.length === 2 ? t('pilot.vote.sending.sending', 'Handing them in') : t('pilot.vote.sending.sendingOne', 'Handing it in'),
  ];

  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  return (
    <>
      <p className={styles.lead}>{t('pilot.vote.sending.wait', 'This can take up to a minute on some phones. Keep this page open.')}</p>
      <p className={styles.quiet}>{t('pilot.vote.sending.where', 'Your ballots go to the two ballot boxes, computers that take in sealed ballots, and from there to the public ledger, the round’s public record of ballots.')}</p>
      <ProgressBar value={Math.round(progress.fraction * 100)} label={t('pilot.vote.sending.bar', 'How far sending has come')} />
      <ol className={styles.sendSteps}>
        {lines.map((line, i) => (
          <li key={line} className={clsx(i > at && styles.later)} aria-current={i === at ? 'step' : undefined}>
            {i < at ? <Check size={20} aria-hidden /> : i === at ? <Loader2 size={20} aria-hidden className={styles.spin} /> : <Circle size={20} aria-hidden />}
            <span>
              {line}
              {i === at && progress.kind && kinds.length === 2 && <span className={styles.sendKind}>{ballotName(t, progress.kind)}</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.srOnly} role="status">{lines[Math.min(at, lines.length - 1)]}</p>
    </>
  );
};

export default SendingStep;
