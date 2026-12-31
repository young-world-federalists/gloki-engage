import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../shared';
import PersonName from '../shared/PersonName';
import { useAlert } from '../shared/useAlert';
import { useI18n } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import { accept, decline } from '../../services/messages';
import type { MessageRequest } from '../../services/messages/types';
import { formatDateTime } from '../../utils/formatDateTime';
import { focusMainOnLeave } from '../../utils/focusMain';
import { withoutTurns } from '../../utils/plainText';
import type { ReportLine } from './ReportSheet';
import { useBlocking } from './useBlocking';
import { usePeerName } from './usePeerName';
import { conversationPath } from './paths';
import styles from './Messages.module.scss';

export interface Reported {
  peer: string;
  name: string;
  lines: ReportLine[];
}

interface RequestCardProps {
  request: MessageRequest;
  onDone: () => void;
  /** Opens the report. The page holds the sheet: "Also block" takes this card away while it is open. */
  onReport: (reported: Reported) => void;
}

/** Someone's first message: nothing is answered until the reader chooses. */
const RequestCard: React.FC<RequestCardProps> = ({ request, onDone, onReport }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const fail = useFailure();
  const nameOf = usePeerName([request.from]);
  const { askBlock, alertElement } = useBlocking();
  const { showConfirm, alertElement: confirmElement } = useAlert();
  const [busy, setBusy] = useState<'accept' | 'delete' | null>(null);
  const [badKey, setBadKey] = useState(false);
  const { from } = request;
  const name = nameOf(from);

  const onAccept = async () => {
    setBusy('accept');
    try {
      await accept(from);
      onDone();
      navigate(conversationPath(from));
    } catch (err) {
      if ((err as { code?: string }).code === 'bad-key') setBadKey(true);
      else fail('RequestCard', err, 'people.messages.acceptFailed', 'The request was not accepted. {detail}');
    } finally {
      setBusy(null);
    }
  };

  const onDelete = async () => {
    const yes = await showConfirm(
      t('people.messages.deleteBody', '{name} is not told.', { name }),
      { title: t('people.messages.deleteTitle', 'Delete this request?'), confirmLabel: t('people.messages.delete', 'Delete'), destructive: true },
    );
    if (!yes) return;
    setBusy('delete');
    try {
      await decline(from);
      onDone();
    } catch (err) {
      fail('RequestCard', err, 'people.messages.deleteFailed', 'The request was not deleted. {detail}');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.request} ref={focusMainOnLeave}>
      <PersonName id={from} name={name} className={styles.person} />
      {request.community && (
        <p className={styles.note}>{t('people.messages.bothIn', 'You and {name} are both in {community}.', { name, community: request.community })}</p>
      )}
      {request.reopened ? (
        // A conversation set aside by starting again: nobody asked anything.
        <p className={styles.body}>{t('people.messages.reopened', 'You had a conversation with {name} before you started again. Accept to open it again.', { name })}</p>
      ) : (
        <>
          <p className={styles.body}>{t('people.messages.wants', '{name} wants to write to you.', { name })}</p>
          <p className={`${styles.text} ${styles.request}`}>{withoutTurns(request.text)}</p>
          <span className={styles.meta}>{formatDateTime(request.at, locale)}</span>
          <p className={styles.note}>{t('people.messages.notTold', '{name} is not told whether you read this.', { name })}</p>
        </>
      )}
      {badKey && (
        <Banner tone="warning">
          {t('people.messages.requestKeyChanged', '{name}\u2019s key is not the one this request was sent with, so it can\u2019t be accepted. If you are not sure, ask {name} another way.', { name })}
        </Banner>
      )}
      <div className={styles.actions}>
        <Button loading={busy === 'accept'} disabled={busy === 'delete'} onClick={onAccept}>
          {t('people.messages.accept', 'Accept')}
        </Button>
        <Button variant="secondary" loading={busy === 'delete'} disabled={busy === 'accept'} onClick={onDelete}>
          {t('people.messages.delete', 'Delete')}
        </Button>
        <Button variant="ghost" onClick={() => void askBlock(from, name).then((done) => done && onDone())}>
          {t('people.messages.block', 'Block')}
        </Button>
        {!request.reopened && (
          <Button
            variant="ghost"
            onClick={() => onReport({ peer: from, name, lines: [{ id: request.thread, mine: false, text: request.text, at: request.at }] })}
          >
            {t('people.messages.report', 'Report')}
          </Button>
        )}
      </div>
      {alertElement}
      {confirmElement}
    </div>
  );
};

export default RequestCard;
