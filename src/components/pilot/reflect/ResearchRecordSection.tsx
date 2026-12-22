import React, { useCallback, useState } from 'react';
import clsx from 'clsx';
import { ExternalLink } from 'lucide-react';
import { Banner, Button, Modal } from '../../shared';
import { CopyBox, LoadState, Section, useLoad, whenText } from '../shared';
import { useI18n } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listDrafts, myReceipts, research, consentText, type ResearchRecord } from '../../../services/pilot';
import ResearchChoiceCard from './ResearchChoiceCard';
import { focusHeading } from './focusHeading';
import { keptChanged, useKept } from './kept';
import styles from './reflect.module.scss';

/** Every field of the record, in words. */
const RecordList: React.FC<{ record: ResearchRecord; titles: Record<number, string> }> = ({ record, titles }) => {
  const { t } = useI18n();
  return (
    <dl className={styles.lines}>
      {research.recordLines(record, titles).map((line) => (
        <div key={line.id} className={styles.line}>
          <dt>
            {t(line.label.textKey, line.label.text)}
            {line.about && ` (${t(line.about.textKey, line.about.text)})`}
          </dt>
          {line.values.map((value, i) => (
            <dd key={i}>{'raw' in value ? value.raw : t(value.textKey, value.text, value.vars)}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
};

/** The person's code, large enough to copy by hand. */
const Code: React.FC<{ record: ResearchRecord }> = ({ record }) => {
  const { t } = useI18n();
  return (
    <>
      <p className={styles.code}>{research.showCode(record.code)}</p>
      <p className={styles.text}>
        {t('pilot.reflect.hand.keepCode', 'Write this code down and keep it. It is how you can ask the researchers to delete your record later.')}
      </p>
    </>
  );
};

/**
 * The way to the researchers: their form with the record in it, or the text to
 * copy. The form's address comes from the build, never from the organizer.
 */
const HandOver: React.FC<{ record: ResearchRecord }> = ({ record }) => {
  const { t } = useI18n();
  const { round } = useRound();
  const form = research.researchForm(round, record);
  const example = consentText(research.consentVersionOf(round)).status === 'draft';
  const text = (
    <>
      <p className={styles.text}>
        {t('pilot.reflect.hand.copy', 'This text holds the list above and nothing else. Copy it, and give it to nobody but the researchers.')}
      </p>
      <CopyBox text={research.recordAsText(record)} label={t('pilot.reflect.hand.textLabel', 'Your record as text')} noShare />
    </>
  );
  if (!form) {
    return (
      <>
        {text}
        <p className={styles.text}>
          {t('pilot.reflect.hand.noForm', 'The researchers’ form is not linked here yet. Your record stays on this device, so you can come back for it.')}
        </p>
      </>
    );
  }
  return (
    <>
      {!form.filled && text}
      <p className={styles.text}>
        {form.filled
          ? t('pilot.reflect.hand.filled', 'This opens the researchers’ own form with your record filled in. Opening it already sends the record to that form’s address. Send the form there to finish.')
          : t('pilot.reflect.hand.paste', 'Then open the researchers’ own form and paste the text there.')}
      </p>
      <div className={styles.formRow}>
        <a href={form.href} target="_blank" rel="noopener noreferrer" className={styles.formButton}>
          {t('pilot.reflect.hand.form', 'Open the researchers’ form (new tab)')}
          <ExternalLink size={16} aria-hidden />
        </a>
        <span className={styles.note}>{t('pilot.reflect.hand.host', 'The form is at {host}', { host: form.host })}</span>
      </div>
      {example && (
        <p className={styles.note}>{t('pilot.reflect.hand.example', 'This address is an example and leads nowhere. The researchers have not given one yet.')}</p>
      )}
      {form.filled && (
        <>
          <p className={styles.note}>
            {t('pilot.reflect.hand.history', 'The address of that page holds your record. If others use this device, remove it from the browser’s history afterwards.')}
          </p>
          <details>
            <summary className={styles.summary}>{t('pilot.reflect.hand.copyInstead', 'If the form is empty, copy the record yourself')}</summary>
            <div className={styles.stack}>{text}</div>
          </details>
        </>
      )}
    </>
  );
};

/** "Your research record": shown to a person who said yes to at least one choice. */
const ResearchRecordSection: React.FC<{ onForgotten: () => void }> = ({ onForgotten }) => {
  const { t, locale } = useI18n();
  const { ref, round, phase } = useRound();
  const counted = phase === 'result';
  const consent = useKept(() => research.getConsent(ref));
  const answers = useKept(() => research.surveyAnswers(ref));
  const handedOver = useKept(() => research.handedOver(ref));
  const refusal = useKept(() => research.recordRefusal(round, counted));
  const [removing, setRemoving] = useState(false);
  const stay = useCallback(() => setRemoving(false), []);

  const state = useLoad(async () => {
    if (handedOver) return handedOver;
    if (refusal) return null;
    return research.buildRecord(round, await myReceipts(ref), locale, counted);
  }, [ref, counted, locale, consent, answers, handedOver, refusal]);

  // A list that cannot be read leaves the drafts' numbers in the record; the code must show without it.
  const drafts = useLoad(() => listDrafts(ref), [ref]);
  const titles = Object.fromEntries((drafts.data ?? []).map((draft) => [draft.id, draft.title]));

  const title = t('pilot.reflect.hand.title', 'Your research record');

  if (refusal && !handedOver) {
    return (
      <Section title={title}>
        <ResearchChoiceCard compact />
        {refusal === 'no-result' && (
          <p className={styles.text}>
            {phase === 'counting'
              ? t('pilot.reflect.hand.counting', 'The ballots are being counted. You can hand over your record here once the result is in. Until then nothing leaves this device.')
              : t('pilot.reflect.hand.notClosed', 'You can hand over your record here once the result is in. Voting closes {when}. Until then nothing leaves this device.', { when: whenText(round.settings.voteCloses, locale) })}
          </p>
        )}
        {refusal === 'questions-open' && (
          <p className={styles.text}>
            {t('pilot.reflect.hand.questionsOpen', 'Answer or skip the questions about the result above. After that you can hand over your record here.')}
          </p>
        )}
        {refusal === 'no-order' && (
          <p className={styles.text}>
            {t('pilot.reflect.hand.noOrder', 'This device never showed you the two ballots, so there is no record to make here. If you voted on another device, open this page there.')}
          </p>
        )}
      </Section>
    );
  }

  const removal = (record: ResearchRecord) => (
    <>
      <div className={styles.actions}>
        <Button variant="ghost" onClick={() => setRemoving(true)}>
          {t('pilot.reflect.hand.remove', 'Remove the research data from this device')}
        </Button>
      </div>
      <Modal
        isOpen={removing}
        onClose={stay}
        title={t('pilot.reflect.hand.removeTitle', 'Remove the research data?')}
        closeLabel={t('pilot.reflect.close', 'Close')}
        footer={
          <>
            <Button variant="secondary" onClick={stay}>{t('pilot.reflect.hand.keep', 'Keep it')}</Button>
            <Button
              variant="destructive"
              onClick={() => {
                research.forgetResearch(ref);
                onForgotten();
                keptChanged();
              }}
            >
              {t('pilot.reflect.hand.removeNow', 'Remove')}
            </Button>
          </>
        }
      >
        <div className={styles.stack}>
          <p className={styles.text}>
            {handedOver
              ? t('pilot.reflect.hand.removeAfter', 'This deletes your research choices, your answers and your code from this device. It does not take back the record you handed over. For that you need this code:')
              : t('pilot.reflect.hand.removeBefore', 'This deletes your research choices, your answers and your code from this device. You will not be able to make this record again. If you have already pasted it somewhere, you need this code to take it back:')}
          </p>
          <Code record={record} />
        </div>
      </Modal>
    </>
  );

  return (
    <Section title={title}>
      {!handedOver && <ResearchChoiceCard compact />}
      <LoadState state={state}>
        {(record) => {
          if (!record) {
            return (
              <Banner tone="error">
                {t('pilot.reflect.hand.failed', 'Your record could not be made. Load the page again. If it happens again, tell the organizer. Your vote is not affected.')}
              </Banner>
            );
          }
          if (handedOver) {
            return (
              <div className={styles.stack}>
                <p className={styles.text} role="status">
                  {t('pilot.reflect.hand.done', 'You said that you handed your record over. Thank you.')}
                </p>
                <Code record={record} />
                <details>
                  <summary className={styles.summary}>{t('pilot.reflect.hand.seeAgain', 'See what you shared')}</summary>
                  <div className={styles.stack}>
                    <RecordList record={record} titles={titles} />
                    <CopyBox text={research.recordAsText(record)} label={t('pilot.reflect.hand.textLabel', 'Your record as text')} noShare />
                  </div>
                </details>
                {removal(record)}
              </div>
            );
          }
          return (
            <div className={clsx(styles.stack, styles.wide)}>
              <div className={styles.stack}>
                <p className={styles.text}>
                  {t('pilot.reflect.hand.intro', 'Nothing has left this device. You decide whether to hand this record to the researchers.')}
                </p>
                <p className={styles.text}>
                  {t('pilot.reflect.hand.traceable', 'The record does not hold your name. But this is a small group, and a pattern of choices or answers could still point to one person, and so show how you voted. That is why it is your choice.')}
                </p>
              </div>
              <Section level={3} title={t('pilot.reflect.hand.exactly', 'This is exactly what you share')}>
                <RecordList record={record} titles={titles} />
              </Section>
              <Section level={3} title={t('pilot.reflect.hand.codeTitle', 'Your code')}>
                <Code record={record} />
              </Section>
              <Section level={3} title={t('pilot.reflect.hand.over', 'Hand it over')}>
                <HandOver record={record} />
                <p className={styles.note}>
                  {t('pilot.reflect.hand.final', 'Tap this button only when you have sent the form. After that, your research choices and answers can no longer be changed here.')}
                </p>
                <div className={styles.actions}>
                  <Button
                    variant="secondary"
                    onClick={(e) => {
                      const button = e.currentTarget;
                      research.markHandedOver(ref, record);
                      focusHeading(button.closest('section')?.parentElement ?? null);
                      keptChanged();
                    }}
                  >
                    {t('pilot.reflect.hand.mark', 'I have handed it over')}
                  </Button>
                </div>
              </Section>
              {removal(record)}
            </div>
          );
        }}
      </LoadState>
    </Section>
  );
};

export default ResearchRecordSection;
