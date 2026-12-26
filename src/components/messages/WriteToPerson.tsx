import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ErrorState, LoadingState, Modal } from '../shared';
import { useT } from '../../i18n';
import { useDraft } from '../../hooks/useDraft';
import { useFailure } from '../../hooks/useFailure';
import { canWriteTo, onChange, sendRequest, status } from '../../services/messages';
import { MAX_REQUEST_CHARS, type CanWrite, type MessagesStatus } from '../../services/messages/types';
import { COUNT_FROM } from './Composer';
import { useBlocking } from './useBlocking';
import { conversationPath, MESSAGES_PATH } from './paths';
import styles from './Messages.module.scss';

/** The first message, written on a full screen with the person's name above the box. */
const RequestSheet: React.FC<{ peer: string; name: string; onClose: () => void; onSent: () => void }> = ({ peer, name, onClose, onSent }) => {
  const t = useT();
  const fail = useFailure();
  const draft = useDraft<string>('dm', peer, '');
  const [sending, setSending] = useState(false);
  const id = useId();
  const length = [...draft.value].length;
  const over = length > MAX_REQUEST_CHARS;

  const submit = async () => {
    const text = draft.value.trim();
    if (!text || over) return;
    setSending(true);
    try {
      await sendRequest(peer, text);
      draft.clear();
      onSent();
    } catch (err) {
      fail('WriteToPerson', err, 'people.messages.sendFailed', 'Your message was not sent. Your text is still here. {detail}');
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      fullScreen
      title={t('people.messages.writeTo', 'Write to {name}', { name })}
      closeLabel={t('common.close', 'Close')}
      footer={
        <Button disabled={!draft.value.trim() || over} loading={sending} onClick={submit}>
          {t('people.messages.send', 'Send')}
        </Button>
      }
    >
      <div className={styles.stack}>
        <label className={styles.body} htmlFor={id}>
          {t('people.messages.oneMessage', 'You can send one message, up to 500 characters. You can write more if {name} accepts.', { name })}
        </label>
        <textarea
          id={id}
          className={styles.field}
          rows={6}
          value={draft.value}
          onChange={(e) => draft.setValue(e.target.value)}
          aria-invalid={over || undefined}
        />
        {length > MAX_REQUEST_CHARS - COUNT_FROM && (
          <span className={`${styles.meta} ${over ? styles.over : ''}`} role="status">
            {t('people.messages.count', '{n} of {max} characters', { n: length, max: MAX_REQUEST_CHARS })}
          </span>
        )}
      </div>
    </Modal>
  );
};

/** On a person's page: the way to write to them, or one sentence saying why not. */
const WriteToPerson: React.FC<{ peer: string; name: string }> = ({ peer, name }) => {
  const t = useT();
  const { askUnblock, alertElement } = useBlocking();
  const [state, setState] = useState<{ peer: string; can: CanWrite; mine: MessagesStatus } | 'failed' | null>(null);
  const [writing, setWriting] = useState(false);
  const [sent, setSent] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([canWriteTo(peer), status()]).then(
        ([can, mine]) => setState({ peer, can, mine }),
        () => setState('failed'),
      ),
    [peer],
  );

  useEffect(() => {
    void load();
    return onChange(() => void load());
  }, [load]);

  const unreachable = t('people.messages.unreachable', '{name}\u2019s server can\u2019t be reached.', { name });
  if (state === 'failed') return <ErrorState compact message={unreachable} onRetry={() => void load()} />;
  if (!state || state.peer !== peer) return <LoadingState />;

  const { can, mine } = state;
  const say = (words: string) => <p className={styles.note}>{words}</p>;
  const go = (to: string, words: string) => <Link className={styles.textLink} to={to}>{words}</Link>;

  let content: React.ReactNode;
  if (can === 'self') return null;
  else if (can === 'not-on') content = say(t('people.messages.notOn', '{name} hasn\u2019t turned on messages.', { name }));
  else if (can === 'no-shared-community') content = say(t('people.messages.noShared', 'You can write to {name} only if you are both in a members-only community.', { name }));
  else if (can === 'unreachable') content = <ErrorState compact message={unreachable} onRetry={() => void load()} />;
  else if (mine !== 'on') content = go(MESSAGES_PATH, t('people.messages.turnOnToWrite', 'To write to {name}, open Messages first.', { name }));
  else if (can === 'blocked') {
    content = (
      <>
        {say(t('people.messages.youBlocked', 'You blocked {name}.', { name }))}
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => void askUnblock(peer, name).then((done) => { if (done) void load(); })}>
            {t('people.messages.unblock', 'Unblock')}
          </Button>
        </div>
      </>
    );
  } else if (can === 'yes' || can === 'key-changed') content = go(conversationPath(peer), t('people.messages.openConversation', 'Open your conversation with {name}', { name }));
  else if (can === 'they-asked') content = go(MESSAGES_PATH, t('people.messages.wants', '{name} wants to write to you.', { name }));
  else if (can === 'waiting') content = say(t('people.messages.waiting', 'Sent. You can write more if {name} accepts.', { name }));
  else {
    content = sent
      ? say(t('people.messages.sent', 'Sent.'))
      : (
        <div className={styles.actions}>
          <Button onClick={() => setWriting(true)}>{t('people.messages.writeTo', 'Write to {name}', { name })}</Button>
        </div>
      );
  }

  return (
    <div className={styles.section}>
      {content}
      {writing && (
        <RequestSheet
          peer={peer}
          name={name}
          onClose={() => setWriting(false)}
          onSent={() => { setWriting(false); setSent(true); void load(); }}
        />
      )}
      {alertElement}
    </div>
  );
};

export default WriteToPerson;
