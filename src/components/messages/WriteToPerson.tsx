import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banner, Button, ErrorState, LoadingState, Modal } from '../shared';
import { useI18n, useT } from '../../i18n';
import { useDraft } from '../../hooks/useDraft';
import { isBlank } from '../../utils/plainText';
import { useAppSelector } from '../../store/hooks';
import { useFailure } from '../../hooks/useFailure';
import { canWriteTo, keepWriting, listRequests, onChange, retry, sendRequest, sentRequest, status } from '../../services/messages';
import { MAX_REQUEST_CHARS, type CanWrite, type MessagesStatus } from '../../services/messages/types';
import { formatDateTime } from '../../utils/formatDateTime';
import { focusMain, focusMainOnLeave } from '../../utils/focusMain';
import { coded, errorCode, errorText } from '../../services/errorText';
import { findPointer } from '../../services/people/card';
import CharCount from './CharCount';
import { afterSent, keepUnsent } from './unsentText';
import { useSheetFailure } from './useSheetFailure';
import { useBlocking } from './useBlocking';
import { conversationPath, MESSAGES_PATH } from './paths';
import styles from './Messages.module.scss';

/** Their key changed and nothing is open yet: the reader decides before anything is sent. */
const KeyWarning: React.FC<{ name: string; onKeep: () => Promise<void> }> = ({ name, onKeep }) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <Banner tone="warning">
      <p className={styles.body}>
        {t('people.messages.keyWarning', '{name}\u2019s key changed. This happens when someone lost their phone and their code. It can also mean someone is trying to read your messages. If you are not sure, ask {name} another way.', { name })}
      </p>
      <div className={styles.actions} ref={focusMainOnLeave}>
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => { setBusy(true); void onKeep().finally(() => setBusy(false)); }}
        >
          {t('people.messages.keepWriting', 'Keep writing')}
        </Button>
      </div>
    </Banner>
  );
};

/** The first message, written on a full screen with the person's name above the box. */
const RequestSheet: React.FC<{ peer: string; name: string; onClose: () => void; onSent: () => void }> = ({ peer, name, onClose, onSent }) => {
  const t = useT();
  const { failure, fail, clear } = useSheetFailure();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  // Per reader: the next person to sign in on this tab does not see it.
  const form = `dm.${me}`;
  const draft = useDraft<string>(form, peer, '');
  const [sending, setSending] = useState(false);
  const [badKey, setBadKey] = useState(false);
  const id = useId();
  const length = [...draft.value].length;
  const over = length > MAX_REQUEST_CHARS;

  // Once it is sent, the button that opened this can be gone.
  useEffect(() => focusMain, []);

  const submit = async () => {
    const written = draft.value;
    const text = written.trim();
    if (isBlank(text) || over) return;
    clear();
    setSending(true);
    try {
      await sendRequest(peer, text);
      keepUnsent(form, peer, written);
      draft.setValue((now) => afterSent(now, written));
      onSent();
    } catch (err) {
      if ((err as { code?: string }).code === 'bad-key') setBadKey(true);
      // Only their server was asked: the reader's own connection is not to blame.
      else if (errorCode(err) === 'unreachable') fail('WriteToPerson', err, 'people.messages.sendAway', 'Your message was not sent, because this person\u2019s server can\u2019t be reached. Your text is still here. Try again later.');
      else fail('WriteToPerson', err, 'people.messages.sendFailed', 'Your message was not sent. Your text is still here. {detail}');
      setSending(false);
    }
  };

  const accept = async () => {
    clear();
    try {
      await keepWriting(peer);
      setBadKey(false);
    } catch (err) {
      fail('WriteToPerson', err, 'people.messages.keepFailed', 'That did not work. {detail}');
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
        <>
          {failure && <Banner tone="error" className={styles.failure}>{failure}</Banner>}
          <Button disabled={isBlank(draft.value) || over} loading={sending} onClick={submit}>
            {t('people.messages.send', 'Send')}
          </Button>
        </>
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
          // One message only: nothing more is written while it goes.
          readOnly={sending}
          aria-invalid={over || undefined}
          aria-describedby={`${id}-count`}
        />
        <CharCount id={`${id}-count`} length={length} max={MAX_REQUEST_CHARS} />
        {badKey && (
          <KeyWarning name={name} onKeep={accept} />
        )}
      </div>
    </Modal>
  );
};

interface Looked {
  peer: string;
  can: CanWrite;
  mine: MessagesStatus;
  /** The reader's own request that is not answered. */
  request: Awaited<ReturnType<typeof sentRequest>>;
  /** Their "request" is a conversation that starting again set aside. */
  reopened: boolean;
}

async function lookAt(peer: string): Promise<Looked> {
  const [can, mine] = await Promise.all([canWriteTo(peer), status()]);
  // No community of the reader's could say where they are: it is not their server that failed.
  if (can === 'unreachable' && !(await findPointer(peer))) throw coded('Their node is not known', 'unreachable');
  const request = can === 'waiting' ? await sentRequest(peer) : null;
  const reopened = can === 'they-asked'
    && (await listRequests()).some((r) => r.reopened && r.from.toLowerCase() === peer.toLowerCase());
  return { peer, can, mine, request, reopened };
}

/** On a person's page: the way to write to them, or one sentence saying why not. */
const WriteToPerson: React.FC<{ peer: string; name: string }> = ({ peer, name }) => {
  const { t, locale } = useI18n();
  const fail = useFailure();
  const { askUnblock, alertElement } = useBlocking();
  const [state, setState] = useState<Looked | null>(null);
  // Why the last look failed, or null. What was seen before stays, and so does the sheet over it.
  const [failed, setFailed] = useState<{ err: unknown } | null>(null);
  const [writing, setWriting] = useState(false);
  const [trying, setTrying] = useState(false);

  const load = useCallback(
    () => lookAt(peer).then(
      (looked) => { setState(looked); setFailed(null); },
      (err: unknown) => setFailed({ err }),
    ),
    [peer],
  );

  useEffect(() => {
    void load();
    return onChange(() => void load());
  }, [load]);

  const unreachable = t('people.messages.unreachable', '{name}\u2019s server can\u2019t be reached.', { name });
  // Which server gave no answer is not known here, and it can be the reader's own.
  const failure = failed && <ErrorState compact message={errorText(failed.err, t)} onRetry={() => void load()} />;
  if (!state || state.peer !== peer) return failure || <LoadingState />;

  const { can, mine, request, reopened } = state;
  const say = (words: string) => <p className={styles.note} role="status">{words}</p>;
  const go = (to: string, words: string) => <Link className={styles.textLink} to={to}>{words}</Link>;

  const tryNow = async () => {
    setTrying(true);
    try {
      await retry(peer);
      await load();
    } catch (err) {
      fail('WriteToPerson', err, 'people.messages.retryFailed', 'It was not sent. {detail}');
    } finally {
      setTrying(false);
    }
  };

  const keep = async () => {
    try {
      await keepWriting(peer);
      await load();
    } catch (err) {
      fail('WriteToPerson', err, 'people.messages.keepFailed', 'That did not work. {detail}');
    }
  };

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
          <Button variant="secondary" ref={focusMainOnLeave} onClick={() => void askUnblock(peer, name).then((done) => { if (done) void load(); })}>
            {t('people.messages.unblock', 'Unblock')}
          </Button>
        </div>
      </>
    );
  } else if (can === 'key-changed') content = <KeyWarning name={name} onKeep={keep} />;
  else if (can === 'yes') content = go(conversationPath(peer), t('people.messages.openConversation', 'Open your conversation with {name}', { name }));
  else if (can === 'they-asked') {
    content = go(MESSAGES_PATH, reopened
      ? t('people.messages.reopened', 'You had a conversation with {name} before you started again. Accept to open it again.', { name })
      : t('people.messages.wants', '{name} wants to write to you.', { name }));
  } else if (can === 'waiting') {
    content = (
      <>
        {!request && say(t('people.messages.waiting', 'Sent. You can write more if {name} accepts.', { name }))}
        {request && !request.delivered && say(t('people.messages.requestNotSent', 'Not sent yet. It stays on this phone and goes when Gloki is open and {name}\u2019s server is back.', { name }))}
        {request?.delivered && say(t('people.messages.sentOn', 'Sent on {date}. You can write more if {name} accepts.', { name, date: formatDateTime(request.at, locale) }))}
        {request && (!request.delivered || request.canWriteAgain) && (
          <div className={styles.actions} ref={focusMainOnLeave}>
            {!request.delivered && (
              <Button variant="secondary" loading={trying} onClick={() => void tryNow()}>{t('people.messages.tryNow', 'Try now')}</Button>
            )}
            {request.canWriteAgain && (
              <Button variant="secondary" onClick={() => setWriting(true)}>{t('people.messages.writeAgain', 'Write again')}</Button>
            )}
          </div>
        )}
      </>
    );
  } else {
    content = (
      <div className={styles.actions} ref={focusMainOnLeave}>
        <Button onClick={() => setWriting(true)}>{t('people.messages.writeTo', 'Write to {name}', { name })}</Button>
      </div>
    );
  }

  return (
    <div className={styles.section}>
      {content}
      {can !== 'unreachable' && failure}
      {writing && (
        <RequestSheet
          peer={peer}
          name={name}
          onClose={() => setWriting(false)}
          onSent={() => { setWriting(false); void load(); }}
        />
      )}
      {alertElement}
    </div>
  );
};

export default WriteToPerson;
