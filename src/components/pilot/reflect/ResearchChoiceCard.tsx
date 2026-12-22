import React, { useCallback, useRef, useState } from 'react';
import { Button, Card, Modal, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { research } from '../../../services/pilot';
import ResearchChoiceForm from './ResearchChoiceForm';
import { useKept } from './kept';
import styles from './reflect.module.scss';

/**
 * The optional research choice (docs/PILOT.md, decision 11). Nothing when
 * research is off for the round. `compact`: a short row that opens the choice
 * in a dialog, and one quiet line once answered. Otherwise a card that opens in place.
 */
const ResearchChoiceCard: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const t = useT();
  const toast = useToast();
  const { ref, round } = useRound();
  const kept = useKept(() => research.getConsent(ref));
  const handedOver = useKept(() => research.handedOver(ref) !== null);
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  if (!research.researchEnabled(round)) return null;

  const asked = kept.decidedAt !== null;
  const answered = handedOver || (asked && kept.version === research.consentVersionOf(round));
  const title = t('pilot.reflect.choice.title', 'Help researchers learn from this round (optional)');
  const changed = asked && !answered
    && t('pilot.reflect.choice.changed', 'The information about the research has changed since you answered. Please choose again.');

  const onSaved = () => {
    setOpen(false);
    toast.show({ message: t('pilot.reflect.choice.saved', 'Your choices are saved on this device'), tone: 'success' });
    card.current?.focus();
  };

  const yes = [
    kept.ballots && t('pilot.reflect.choice.short.ballots', 'your two ballots'),
    kept.survey && t('pilot.reflect.choice.short.survey', 'your survey answers'),
    kept.interview && t('pilot.reflect.choice.short.interview', 'an interview'),
  ].filter((part): part is string => !!part);
  const said = yes.length > 0
    ? t('pilot.reflect.choice.saidYes', 'You said yes to the research for: {list}.', { list: yes.join(', ') })
    : t('pilot.reflect.choice.saidNo', 'You said no to the research. That is fine.');
  const fixed = t('pilot.reflect.choice.fixed', 'Your record is handed over, so this can no longer be changed.');

  if (compact) {
    const dialog = (
      <Modal isOpen={open} onClose={close} title={title} closeOnBackdrop={false} closeLabel={t('pilot.reflect.close', 'Close')}>
        <div className={styles.inDialog}><ResearchChoiceForm onSaved={onSaved} /></div>
      </Modal>
    );
    if (answered) {
      return (
        <div ref={card} tabIndex={-1} className={styles.quiet}>
          <p className={styles.note}>{said}{handedOver && ` ${fixed}`}</p>
          {!handedOver && (
            <Button variant="ghost" className={styles.quietButton} onClick={() => setOpen(true)}>
              {t('pilot.reflect.choice.change', 'Change')}
            </Button>
          )}
          {dialog}
        </div>
      );
    }
    return (
      <div ref={card} tabIndex={-1} className={styles.stack}>
        <Card>
          <div className={styles.stack}>
            <p className={styles.text}>{title}</p>
            <p className={styles.note}>
              {changed || t('pilot.reflect.choice.compactBody', 'Voting never depends on it.')}
            </p>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setOpen(true)}>{t('pilot.reflect.choice.open', 'Read more and choose')}</Button>
            </div>
          </div>
        </Card>
        {dialog}
      </div>
    );
  }

  return (
    <div ref={card} tabIndex={-1} className={styles.stack}>
      <Card as="section">
        <div className={styles.stack}>
          <h2 className={styles.heading}>{title}</h2>
          {!answered && (
            <p className={styles.text}>
              {changed || t('pilot.reflect.choice.body', 'University researchers want to learn how a group chooses between texts it wrote itself. It is your choice, and voting never depends on it.')}
            </p>
          )}
          {answered && !open && (
            <>
              <p className={styles.text}>{said}</p>
              <p className={styles.note}>
                {handedOver ? fixed : t('pilot.reflect.choice.untilHandover', 'You can change this until you hand over your record. You can say no to everything and still take full part.')}
              </p>
            </>
          )}
          {!handedOver && (
            <div className={styles.actions}>
              <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? t('pilot.reflect.close', 'Close') : answered ? t('pilot.reflect.choice.change', 'Change') : t('pilot.reflect.choice.open', 'Read more and choose')}
              </Button>
            </div>
          )}
          {open && !handedOver && <ResearchChoiceForm onSaved={onSaved} />}
        </div>
      </Card>
    </div>
  );
};

export default ResearchChoiceCard;
