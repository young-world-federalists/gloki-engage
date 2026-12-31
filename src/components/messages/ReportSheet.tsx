import React, { useEffect, useId, useState } from 'react';
import { Banner, Button, Modal } from '../shared';
import { useI18n } from '../../i18n';
import { block } from '../../services/messages';
import { formatDateTime } from '../../utils/formatDateTime';
import { focusMain } from '../../utils/focusMain';
import { withoutTurns } from '../../utils/plainText';
import { CONTACT_EMAIL } from '../identity/projectLinks';
import { useSheetFailure } from './useSheetFailure';
import styles from './Messages.module.scss';

// Every line of theirs starts with "> ", so that none passes for a line of the report. Half a character
// (another node can send one) cannot stand in a link.
const quoted = (text: string): string => withoutTurns(text).replace(/\p{Surrogate}/gu, '\uFFFD').replace(/^/gm, '> ');

// A longer email link is cut off or ignored by some phones: copying is the way then.
const MAILTO_LIMIT = 1800;

export interface ReportLine {
  id: string;
  mine: boolean;
  text: string;
  at: number;
}

interface ReportSheetProps {
  peer: string;
  name: string;
  /** The messages that can be ticked. */
  lines: ReportLine[];
  onClose: () => void;
  onBlocked?: () => void;
}

/** A report is an email the person sends themselves: nothing goes anywhere from here. */
const ReportSheet: React.FC<ReportSheetProps> = ({ peer, name, lines, onClose, onBlocked }) => {
  const { t, locale } = useI18n();
  const { failure, fail, clear } = useSheetFailure();
  // Taken when the sheet opens: blocking hides messages from the conversation behind it.
  const [items] = useState(lines);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [copied, setCopied] = useState(false);
  const id = useId();
  // Blocking can take away the button that opened this: then the page has the focus.
  useEffect(() => focusMain, []);

  const subject = t('people.messages.reportSubject', 'Report of messages on Gloki');
  const report = [
    t('people.messages.reportPerson', 'About: {name} ({id})', { name, id: peer }),
    t('people.messages.reportReason', 'Reason: {reason}', { reason: reason.trim() }),
    '',
    ...items
      .filter((l) => ticked.has(l.id))
      .map((l) => `[${formatDateTime(l.at, locale)}] ${l.mine ? t('people.messages.reportMe', 'Me') : name}:\n${quoted(l.text)}\n`),
  ].join('\n');
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(report)}`;
  const tooLong = mailto.length > MAILTO_LIMIT;
  const ready = ticked.size > 0;

  const blockToo = async () => {
    if (!alsoBlock) return;
    try {
      await block(peer);
      onBlocked?.();
    } catch (err) {
      fail('ReportSheet', err, 'people.messages.blockFailed', 'They were not blocked. {detail}');
    }
  };

  const openEmail = () => {
    clear();
    window.location.href = mailto;
    void blockToo();
  };

  const copy = async () => {
    clear();
    setCopied(false);
    try {
      await navigator.clipboard.writeText(`${CONTACT_EMAIL}\n${subject}\n\n${report}`);
      setCopied(true);
    } catch (err) {
      fail('ReportSheet', err, 'people.messages.codeNotCopied', 'It was not copied. Select the text and copy it yourself. {detail}');
      return;
    }
    await blockToo();
  };

  const toggle = (line: string) =>
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(line)) next.add(line);
      return next;
    });

  return (
    <Modal
      isOpen
      onClose={onClose}
      fullScreen
      title={t('people.messages.reportTitle', 'Report {name}', { name })}
      closeLabel={t('common.close', 'Close')}
      footer={
        <>
          {/* Beside the button that was tapped; the region is there before the words are. */}
          <p className={copied ? styles.confirm : styles.hidden} role="status">
            {copied ? t('people.messages.reportCopied', 'Copied. Paste it into an email to {email}.', { email: CONTACT_EMAIL }) : ''}
          </p>
          {failure && <Banner tone="error" className={styles.failure}>{failure}</Banner>}
          {!tooLong && (
            <Button disabled={!ready} onClick={openEmail}>{t('people.messages.openEmail', 'Open email')}</Button>
          )}
          <Button variant={tooLong ? 'primary' : 'secondary'} disabled={!ready} onClick={copy}>
            {t('people.messages.copyReport', 'Copy the report')}
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        <p className={styles.body}>
          {t('people.messages.reportLeaves', 'Choose the messages to send. They leave the encryption: they go as readable text, by email, to the Gloki volunteers.')}
        </p>
        <ul className={styles.list}>
          {items.map((line) => (
            <li key={line.id}>
              <label className={styles.check}>
                <input type="checkbox" checked={ticked.has(line.id)} onChange={() => toggle(line.id)} />
                <span>
                  <span className={styles.meta}>
                    {line.mine ? t('people.messages.you', 'You') : name}, {formatDateTime(line.at, locale)}
                  </span>
                  <p className={styles.text}>{withoutTurns(line.text)}</p>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div>
          <label className={styles.label} htmlFor={id}>{t('people.messages.reason', 'What is wrong, in a few words')}</label>
          <textarea id={id} className={styles.field} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} />
          <span>{t('people.messages.alsoBlock', 'Also block {name}', { name })}</span>
        </label>
        <p className={styles.note}>
          {t('people.messages.reportLimits', 'The volunteers can warn a person. They can\u2019t delete an account or a message, and they can\u2019t check that a copy is real.')}
        </p>
        <p className={styles.note}>
          {t('people.messages.reportEmergency', 'This is not an emergency service. If you are in danger, contact someone you trust.')}
        </p>
        {tooLong && (
          <p className={styles.note} role="status">
            {t('people.messages.tooLong', 'This report is too long for an email link. Copy it and paste it into an email to {email}.', { email: CONTACT_EMAIL })}
          </p>
        )}
      </div>
    </Modal>
  );
};

export default ReportSheet;
