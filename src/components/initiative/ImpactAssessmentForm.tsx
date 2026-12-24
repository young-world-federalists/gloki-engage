import React, { useId } from 'react';
import { Modal, Button, SegmentedControl } from '../shared';
import DiscardDraftDialog from '../shared/DiscardDraftDialog';
import { useT } from '../../i18n';
import { useDraft } from '../../hooks/useDraft';
import type { ImpactAssessment, TargetsCause } from '../collaboration/flows/voting/approvalApi';
import styles from './ImpactAssessmentForm.module.scss';

type Answers = Omit<ImpactAssessment, 'author' | 'timestamp' | 'proposalId'>;

interface ImpactAssessmentFormProps {
  isOpen: boolean;
  /** Closes the sheet; what was written stays for this solution (Cancel, X, Escape). */
  onClose: () => void;
  /** Saves the answers: true once saved (the form then forgets its draft and closes), false on a failure shown in `error`. */
  onSubmit: (values: Answers) => Promise<boolean>;
  /** The solution's own text, shown at the top of the form for context. */
  solutionText: string;
  submitting: boolean;
  /** The last failed save, in words (the contract's "already three" or "one each" included). */
  error?: string | null;
  /** The issue and the solution: the draft is kept per solution (`gloki.draft.{issueId}.effects.{proposalId}`). */
  issueId: string;
  proposalId: string;
}

const FIELD_MAX = 700;
/** The answers while they are written: nothing is chosen for the cause question until someone chooses. */
type DraftAnswers = Omit<Answers, 'targetsCause'> & { targetsCause: TargetsCause | '' };
const EMPTY: DraftAnswers = {
  target: '',
  targetsCause: '',
  mechanism: '',
  broaderEffects: '',
  risks: '',
  opportunityCosts: '',
  timeHorizon: '',
};

type TextField = Exclude<keyof Answers, 'targetsCause'>;

/**
 * "Check its effects" (the impact assessment, PLAN.md 1.1 row 21): seven plain
 * questions, six written and one choice; the contract needs every answer. A
 * full-height sheet on phones; the backdrop never closes it, and what is
 * written is kept per solution until it is saved or discarded. The fields
 * mount only while it is open.
 */
const ImpactAssessmentForm: React.FC<ImpactAssessmentFormProps> = (props) =>
  props.isOpen ? <ImpactAssessmentFields {...props} /> : null;

const ImpactAssessmentFields: React.FC<ImpactAssessmentFormProps> = ({
  isOpen, onClose, onSubmit, solutionText, submitting, error, issueId, proposalId,
}) => {
  const t = useT();
  // Every element id from useId(), so two forms can mount at once without a clash.
  const uid = useId();
  const draft = useDraft<DraftAnswers>(issueId, `effects.${proposalId}`, EMPTY);
  const answers = { ...EMPTY, ...draft.value };

  const chosen = answers.targetsCause;
  const canSubmit = chosen !== '' && (['target', 'mechanism', 'broaderEffects', 'risks', 'opportunityCosts', 'timeHorizon'] as const)
    .every((f) => answers[f].trim().length > 0);

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    const saved = await onSubmit({
      target: answers.target.trim(),
      targetsCause: chosen,
      mechanism: answers.mechanism.trim(),
      broaderEffects: answers.broaderEffects.trim(),
      risks: answers.risks.trim(),
      opportunityCosts: answers.opportunityCosts.trim(),
      timeHorizon: answers.timeHorizon.trim(),
    });
    if (saved) {
      draft.clear();
      onClose();
    }
  };

  const question = (field: TextField, label: string) => (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={`${uid}-${field}`}>{label}</label>
      <textarea
        id={`${uid}-${field}`}
        className={styles.textarea}
        value={answers[field]}
        maxLength={FIELD_MAX}
        rows={3}
        onChange={(e) => draft.setValue((was) => ({ ...EMPTY, ...was, [field]: e.target.value }))}
      />
    </div>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        fullScreen
        closeOnBackdrop={false}
        size="lg"
        title={t('pathway.solutions.effectsTitle', 'Check its effects')}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.form}>
          <p className={styles.solutionText}>{solutionText}</p>
          <p id={`${uid}-lead`} className={styles.lead}>
            {t('pathway.solutions.effectsLead', 'All the answers are needed. Short answers are fine.')}
          </p>

          {question('target', t('pathway.solutions.effectsTarget', 'What does it try to change?'))}

          <div className={styles.field}>
            <span className={styles.label} id={`${uid}-targets`}>
              {t('pathway.solutions.effectsCauseOrEffects', 'Does it fix the cause, or only ease the effects?')}
            </span>
            <SegmentedControl<TargetsCause | ''>
              options={[
                { value: 'cause', label: t('pathway.solutions.effectsTheCause', 'The cause') },
                { value: 'symptom', label: t('pathway.solutions.effectsTheEffects', 'The effects') },
                { value: 'both', label: t('pathway.solutions.effectsBoth', 'Both') },
              ]}
              value={chosen}
              onChange={(v) => draft.setValue((was) => ({ ...EMPTY, ...was, targetsCause: v }))}
              ariaLabel={t('pathway.solutions.effectsCauseOrEffects', 'Does it fix the cause, or only ease the effects?')}
              fullWidth
            />
          </div>

          {question('mechanism', t('pathway.solutions.effectsHow', 'How would it work?'))}
          {question('broaderEffects', t('pathway.solutions.effectsElse', 'What else could change because of it?'))}
          {question('risks', t('pathway.solutions.effectsWrong', 'What could go wrong?'))}
          {question('opportunityCosts', t('pathway.solutions.effectsGiveUp', 'What would we give up to do it?'))}
          {question('timeHorizon', t('pathway.solutions.effectsWhen', 'How soon would it work, and for how long?'))}

          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div className={styles.actions}>
            {draft.hasText && (
              <Button variant="secondary" onClick={() => draft.requestClose(onClose)}>
                {t('pathway.live.discard', 'Discard')}
              </Button>
            )}
            <Button
              variant="primary"
              onClick={handleSubmit}
              loading={submitting}
              disabled={!canSubmit}
              aria-describedby={`${uid}-lead`}
            >
              {t('pathway.solutions.effectsSubmit', 'Add your answers')}
            </Button>
          </div>
        </div>
      </Modal>
      <DiscardDraftDialog {...draft.discardDialog} />
    </>
  );
};

export default ImpactAssessmentForm;
