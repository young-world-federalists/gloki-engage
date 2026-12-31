import React, { useState } from 'react';
import styles from './CreateCollabDialog.module.scss';
import { COLLAB_TEMPLATES, type CollabTemplate } from '../../collaboration/collabTemplates';
import { useT } from '../../../i18n';
import { Banner, Button, Modal } from '../../shared';

interface CreateCollabDialogProps {
  isVisible: boolean;
  onClose: () => void;
  onSubmit: (name: string, template: CollabTemplate) => void | Promise<void>;
}

/** Mounted only while open, so every opening starts from an empty form. */
const CreateCollabDialog: React.FC<CreateCollabDialogProps> = (props) =>
  props.isVisible ? <CreateCollabForm {...props} /> : null;

const CreateCollabForm: React.FC<CreateCollabDialogProps> = ({
  isVisible,
  onClose,
  onSubmit,
}) => {
  const t = useT();
  const [name, setName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(COLLAB_TEMPLATES[0].id);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = onClose;

  const handleSubmit = async () => {
    setError(null);

    if (!name.trim()) {
      setError(t('collab.create.nameRequired', 'Enter a name.'));
      return;
    }

    const template = COLLAB_TEMPLATES.find((tpl) => tpl.id === selectedTemplateId);
    if (!template) {
      setError(t('collab.create.templateRequired', 'Please select a template'));
      return;
    }

    setIsSubmitting(true);
    try {
      await Promise.resolve(onSubmit(name.trim(), template));
      handleClose();
    } catch {
      setError(t('collab.create.failed', 'Something went wrong. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isVisible}
      onClose={handleClose}
      closeOnBackdrop={false}
      title={t('collab.create.title', 'Start a workspace')}
      closeLabel={t('common.close', 'Close')}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={isSubmitting}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={isSubmitting}>
            {isSubmitting ? t('collab.create.creating', 'Creating...') : t('collab.create.submit', 'Start workspace')}
          </Button>
        </>
      }
    >
      <div className={styles.formGroup}>
        <label htmlFor="collabName" className={styles.label}>
          {t('collab.create.nameLabel', 'Name *')}
        </label>
        <input
          id="collabName"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('collab.create.namePlaceholder', 'What are you working on?')}
          className={styles.inputField}
          disabled={isSubmitting}
        />
      </div>

      <div className={styles.formGroup}>
        <label className={styles.label}>{t('collab.create.templateLabel', 'Template')}</label>
        <div className={styles.templateGrid}>
          {COLLAB_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`${styles.templateCard} ${selectedTemplateId === template.id ? styles.selected : ''}`}
              onClick={() => setSelectedTemplateId(template.id)}
              disabled={isSubmitting}
            >
              <span className={styles.templateLabel}>{t(`collab.template.${template.id}.label`, template.label)}</span>
              <span className={styles.templateDescription}>{t(`collab.template.${template.id}.description`, template.description)}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <Banner tone="error">{error}</Banner>}
    </Modal>
  );
};

export default CreateCollabDialog;
