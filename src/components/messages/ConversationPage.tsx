import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MoreVertical } from 'lucide-react';
import { Banner, Button, EmptyState, ErrorState, LoadingState, Modal } from '../shared';
import PersonName from '../shared/PersonName';
import { useI18n } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import { useConversation } from '../../hooks/useConversation';
import { useMessages } from '../../hooks/useMessages';
import { dropWaiting, keepWriting, markRead, retry, safetyCode, setCompared } from '../../services/messages';
import type { ConversationLine, ConversationView, SafetyCode } from '../../services/messages/types';
import { formatDateTime } from '../../utils/formatDateTime';
import { focusMainOnLeave } from '../../utils/focusMain';
import { withoutTurns } from '../../utils/plainText';
import Composer from './Composer';
import RequestCard, { type Reported } from './RequestCard';
import ReportSheet, { type ReportLine } from './ReportSheet';
import WriteToPerson from './WriteToPerson';
import { useBlocking } from './useBlocking';
import { usePeerName } from './usePeerName';
import { MESSAGES_PATH } from './paths';
import styles from './Messages.module.scss';

/** The two 30 digit numbers people read to each other to know the keys are theirs. */
const Safety: React.FC<{ peer: string; name: string; view: ConversationView }> = ({ peer, name, view }) => {
  const { t, locale } = useI18n();
  const fail = useFailure();
  const [code, setCode] = useState<SafetyCode | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(
    () => safetyCode(peer).then(setCode, () => setCode(null)),
    [peer],
  );
  // Again with each new view: a key accepted since has not been compared.
  useEffect(() => {
    void load();
  }, [load, view]);

  // While their key waits for the reader's word, the numbers here would be those of the old one.
  if (!code || view.canWrite === 'key-changed') return null;
  const compare = async (on: boolean) => {
    try {
      await setCompared(peer, on);
      await load();
    } catch (err) {
      fail('Safety', err, 'people.messages.compareFailed', 'That was not saved. {detail}');
    }
  };

  return (
    <>
      <button type="button" className={styles.disclosure} aria-expanded={open} onClick={() => setOpen(!open)}>
        {code.comparedAt
          ? t('people.messages.comparedOn', 'Safety code: compared on {date}', { date: formatDateTime(code.comparedAt, locale) })
          : t('people.messages.notCompared', 'Safety code: not compared')}
      </button>
      {open && (
        <div className={styles.section}>
          <p className={styles.note}>{t('people.messages.compareHow', 'Ask {name} to open this on their phone. Both numbers should be the same on both phones.', { name })}</p>
          <p className={styles.note}>{t('people.messages.yours', 'Yours')}</p>
          <p className={styles.code} translate="no">{code.mine}</p>
          <p className={styles.note}>{name}</p>
          <p className={styles.code} translate="no">{code.theirs}</p>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => void compare(!code.comparedAt)}>
              {code.comparedAt ? t('people.messages.notSame', 'Mark as not compared') : t('people.messages.same', 'They are the same')}
            </Button>
          </div>
        </div>
      )}
    </>
  );
};

const Conversation: React.FC<{ peer: string }> = ({ peer }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const fail = useFailure();
  const nameOf = usePeerName([peer]);
  const name = nameOf(peer);
  const { view, loading, failed, reload, tryAgain, loadEarlier } = useConversation(peer);
  const { status, requests, reload: reloadMessages } = useMessages();
  const { askBlock, askUnblock, alertElement } = useBlocking();
  const [menu, setMenu] = useState(false);
  const [reported, setReported] = useState<Reported | null>(null);
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState('');
  // Emptied in between, so that the same words are said a second time too.
  const say = useCallback((words: string) => {
    setAnnounce('');
    setTimeout(() => setAnnounce(words), 100);
  }, []);

  // Follow new lines only while the reader is at the end, never while they read earlier ones.
  const end = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      const top = end.current?.getBoundingClientRect().top;
      if (top !== undefined) atEnd.current = top <= window.innerHeight + 120;
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  const lines = view?.lines ?? [];
  const last = lines.length ? lines[lines.length - 1].id : '';
  const lastTheirs = [...lines].reverse().find((l) => 'mine' in l && !l.mine)?.id ?? '';
  // New messages cannot be read now, or the last look failed: what was read before stays, and that is said.
  const held = !!view && (view.stuck || failed);
  useEffect(() => {
    if (last && atEnd.current) end.current?.scrollIntoView({ block: 'end' });
  }, [last, held]);

  // "Show earlier messages" adds lines above: the one that was first stays where the reader sees it.
  const list = useRef<HTMLUListElement>(null);
  const keep = useRef<{ id: string; top: number } | null>(null);
  const first = lines.length ? lines[0].id : '';
  const lineOf = (id: string) => [...(list.current?.children ?? [])].find((el) => (el as HTMLElement).dataset.line === id);
  const showEarlier = () => {
    atEnd.current = false;
    const top = lineOf(first)?.getBoundingClientRect().top;
    keep.current = top === undefined ? null : { id: first, top };
    loadEarlier();
  };
  useLayoutEffect(() => {
    const was = keep.current;
    if (!was || was.id === first) return;
    keep.current = null;
    const line = lineOf(was.id);
    let box: Element | null = line?.parentElement ?? null;
    while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (line) (box ?? document.scrollingElement)?.scrollBy({ top: line.getBoundingClientRect().top - was.top, behavior: 'instant' });
  }, [first]);

  // Set by Send, until a look says how it went.
  const justSent = useRef(false);
  const lastMine = [...lines].reverse().find((l) => l.kind === 'message' && l.mine);
  const lastMineDelivery = lastMine?.kind === 'message' ? lastMine.delivery : null;
  useEffect(() => {
    if (!view || !justSent.current || !lastMineDelivery || lastMineDelivery === 'sending') return;
    justSent.current = false;
    say(lastMineDelivery === 'sent' ? t('people.messages.messageSent', 'Message sent.') : t('people.messages.notSentYet', 'Not sent yet.'));
  }, [view, lastMineDelivery, say, t]);

  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!view) return;
    // Not for what was already there when the page opened.
    if (seen.current !== null && lastTheirs && lastTheirs !== seen.current) {
      say(t('people.messages.newFrom', 'New message from {name}', { name }));
    }
    seen.current = lastTheirs;
    if (view.thread) markRead(peer).catch(() => undefined);
  }, [view, lastTheirs, peer, name, say, t]);

  if (status === 'elsewhere' || status === 'needs-code') {
    return (
      <div className={styles.section}>
        <h2>
          {status === 'elsewhere'
            ? t('people.messages.elsewhereTitle', 'Your messages are open on another device')
            : t('people.messages.needsCode', 'You need your code to use messages here')}
        </h2>
        <Link className={styles.textLink} to={MESSAGES_PATH}>{t('people.messages.open', 'Open my messages')}</Link>
      </div>
    );
  }
  if (!view && failed) return <ErrorState message={t('people.messages.conversationFailed', 'This conversation did not load.')} onRetry={() => tryAgain()} />;
  if (!view) return loading ? <LoadingState /> : <ErrorState onRetry={() => tryAgain()} />;

  const { canWrite } = view;
  const request = requests.find((r) => r.from.toLowerCase() === peer.toLowerCase());
  const reportable: ReportLine[] = view.lines.flatMap((l) => (l.kind === 'message' ? [l] : []));
  const refresh = () => {
    reload();
    reloadMessages();
  };

  const act = async (action: () => Promise<void>, key: string, words: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      reload();
    } catch (err) {
      fail('ConversationPage', err, key, words);
    } finally {
      setBusy(false);
    }
  };

  // Else a waiting message waits for something else, said under the messages: a changed key,
  // messages turned off, a block. Trying again could do nothing.
  const serverAway = canWrite === 'yes' || canWrite === 'unreachable';
  const line = (l: ConversationLine) => {
    if (l.kind === 'key-changed') {
      return (
        <li key={l.id} data-line={l.id} className={styles.event}>
          {t('people.messages.keyChangedOn', '{name}\u2019s key changed on {date}.', { name, date: formatDateTime(l.at, locale) })}
        </li>
      );
    }
    if (l.kind === 'device-changed') {
      return <li key={l.id} data-line={l.id} className={styles.event}>{t('people.messages.deviceChanged', '{name} now uses messages on another device.', { name })}</li>;
    }
    if (l.kind === 'elsewhere') {
      return (
        <li key={l.id} data-line={l.id} className={styles.event}>
          {l.from === 'me' && t('people.messages.sentElsewhere', 'Sent from another device of yours.')}
          {l.from === 'them' && t('people.messages.forElsewhere', 'Something {name} wrote is not on this phone. Ask them to send it again.', { name })}
          {l.from === 'both' && t('people.messages.bothElsewhere', 'Some messages from here are not on this phone.')}
        </li>
      );
    }
    return (
      <li key={l.id} data-line={l.id} className={`${styles.bubble} ${l.mine ? styles.mine : ''}`}>
        <span className={styles.hidden}>{l.mine ? t('people.messages.you', 'You') : name}</span>
        {l.kind === 'unreadable' ? (
          <p className={styles.note}>
            {l.reason === 'newer-app' && t('people.messages.newerApp', 'Update Gloki to read this message.')}
            {l.reason === 'not-yet' && t('people.messages.notYet', 'Not opened yet.')}
            {l.reason === 'cannot-open' && t('people.messages.cannotOpen', 'Could not be opened on this phone. Ask {name} to send it again.', { name })}
          </p>
        ) : (
          <p className={styles.text}>{withoutTurns(l.text)}</p>
        )}
        <span className={styles.meta}>
          {formatDateTime(l.at, locale)}
          {l.kind === 'message' && l.delivery === 'sending' && ` · ${t('people.messages.sending', 'Sending…')}`}
        </span>
        {l.kind === 'message' && l.delivery === 'waiting' && (
          <>
            <p className={styles.note}>
              {serverAway
                ? t('people.messages.notSent', 'Not sent yet. The server can\u2019t be reached. The message stays on this phone and goes when Gloki is open and the server is back.')
                : t('people.messages.notSentYet', 'Not sent yet.')}
            </p>
            <div className={styles.actions} ref={focusMainOnLeave}>
              {serverAway && (
                <Button variant="secondary" aria-disabled={busy || undefined} onClick={() => void act(() => retry(peer), 'people.messages.retryFailed', 'It was not sent. {detail}')}>
                  {t('people.messages.tryNow', 'Try now')}
                </Button>
              )}
              <Button variant="ghost" aria-disabled={busy || undefined} onClick={() => void act(() => dropWaiting(peer, l.id), 'people.messages.dropFailed', 'It was not deleted. {detail}')}>
                {t('people.messages.delete', 'Delete')}
              </Button>
            </div>
          </>
        )}
      </li>
    );
  };

  // What stands where the box to write in would be.
  let foot: React.ReactNode;
  if (canWrite === 'yes' || (canWrite === 'unreachable' && view.thread)) {
    foot = <Composer peer={peer} name={name} onSent={() => { atEnd.current = true; justSent.current = true; reload(); }} />;
  } else if (canWrite === 'key-changed') {
    foot = (
      <Banner tone="warning">
        <p className={styles.body}>
          {t('people.messages.keyWarning', '{name}\u2019s key changed. This happens when someone lost their phone and their code. It can also mean someone is trying to read your messages. If you are not sure, ask {name} another way.', { name })}
        </p>
        <div className={styles.actions} ref={focusMainOnLeave}>
          <Button aria-disabled={busy || undefined} onClick={() => void act(() => keepWriting(peer), 'people.messages.keepFailed', 'That did not work. {detail}')}>
            {t('people.messages.keepWriting', 'Keep writing')}
          </Button>
          <Button variant="secondary" onClick={() => navigate(MESSAGES_PATH)}>{t('people.messages.notNow', 'Not now')}</Button>
        </div>
      </Banner>
    );
  } else if (canWrite === 'not-on' && view.thread) {
    foot = <p className={styles.note}>{t('people.messages.turnedOff', '{name} has turned messages off. You can read what is here but not write.', { name })}</p>;
  } else if (canWrite === 'blocked') {
    foot = (
      <div className={styles.section}>
        <p className={styles.note}>{t('people.messages.youBlocked', 'You blocked {name}.', { name })}</p>
        <div className={styles.actions} ref={focusMainOnLeave}>
          <Button variant="secondary" onClick={() => void askUnblock(peer, name).then((done) => { if (done) refresh(); })}>
            {t('people.messages.unblock', 'Unblock')}
          </Button>
        </div>
      </div>
    );
  } else if (canWrite === 'they-asked' && request) {
    foot = <RequestCard request={request} onDone={refresh} onReport={setReported} />;
  } else {
    foot = <WriteToPerson peer={peer} name={name} />;
  }

  return (
    <div className={styles.stack}>
      <div className={styles.head}>
        <div className={styles.headWords}>
          <PersonName id={peer} name={name} className={styles.person} />
          <Safety peer={peer} name={name} view={view} />
        </div>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setMenu(true)}
          aria-haspopup="dialog"
          aria-label={t('people.messages.more', 'Block or report {name}', { name })}
        >
          <MoreVertical size={22} aria-hidden />
        </button>
      </div>

      {/* At the top, never between the last message and the box to answer it in. */}
      {held && (
        <div className={styles.away}>
          <Banner tone="warning">
            <p className={styles.body}>
              {view.taken
                ? t('people.messages.taken', 'Their server no longer shows some messages you have read. You see what this phone kept.')
                : t('people.messages.stuck', 'Messages cannot be read right now. Nothing is lost.')}
            </p>
            <div className={styles.actions} ref={focusMainOnLeave}>
              <Button variant="secondary" onClick={() => tryAgain()}>{t('people.messages.tryNow', 'Try now')}</Button>
            </div>
          </Banner>
        </div>
      )}
      {view.hasEarlier && (
        <Button variant="ghost" onClick={showEarlier}>
          {t('people.messages.earlier', 'Show earlier messages')}
        </Button>
      )}
      {lines.length === 0 && canWrite === 'yes' && (
        <EmptyState compact title={t('people.messages.noLines', 'No messages yet')} />
      )}
      <ul className={styles.lines} ref={list}>{lines.map(line)}</ul>
      <p className={styles.hidden} role="status">{announce}</p>
      {foot}
      <div ref={end} className={styles.end} />

      <Modal
        isOpen={menu}
        onClose={() => setMenu(false)}
        size="sm"
        title={name}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.request}>
          {canWrite !== 'blocked' && (
            <Button variant="secondary" fullWidth onClick={() => { setMenu(false); void askBlock(peer, name).then((done) => { if (done) refresh(); }); }}>
              {t('people.messages.block', 'Block')}
            </Button>
          )}
          <Button variant="secondary" fullWidth disabled={reportable.length === 0} onClick={() => { setMenu(false); setReported({ peer, name, lines: reportable }); }}>
            {t('people.messages.report', 'Report')}
          </Button>
        </div>
      </Modal>
      {reported && <ReportSheet {...reported} onClose={() => setReported(null)} onBlocked={refresh} />}
      {alertElement}
    </div>
  );
};

/** `/identity/messages/:agent`. A fresh page for each person. */
const ConversationPage: React.FC = () => {
  const { agent } = useParams<{ agent: string }>();
  return agent ? <Conversation key={agent} peer={agent} /> : <LoadingState />;
};

export default ConversationPage;
