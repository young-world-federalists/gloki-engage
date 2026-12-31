// The one ask, under the issue page's now-and-next box: after a person has done something on an
// issue that is not a vote, in a members-only community, on a device where notifications are off.
import React, { useEffect, useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStore } from 'react-redux';
import { useT } from '../../i18n';
import type { RootState } from '../../store';
import { pushOffered } from '../../services/push/config';
import type { PushState } from '../../services/push/device';
import { Button } from '../shared';
import { communityIdsFrom, namesFrom } from './names';
import styles from './Push.module.scss';

type Device = typeof import('../../services/push/device');

const ASK_AGAIN = 'gloki.push.askAgain';
const NOT_NOW_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Said (a window event) after an act that is not a vote: a cause, a comment, a solution, a step
 * moved. Never after a second, a backing, an approval or a ballot: nothing here may depend on
 * someone voting.
 */
const ACTED = 'gloki-push-acted';

// For this page session. Raising an issue is told by the link that led here (router state).
let acted = false;
if (typeof window !== 'undefined') window.addEventListener(ACTED, () => { acted = true; });

function putOff(): boolean {
  try {
    return Number(localStorage.getItem(ASK_AGAIN) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

interface Props {
  /** A members-only community's real issue, read by its member, and not at the Vote step. */
  show: boolean;
}

const Ask: React.FC = () => {
  const t = useT();
  const titleId = useId();
  const navigate = useNavigate();
  const store = useStore<RootState>();
  const started = (useLocation().state as { issueStarted?: boolean } | null)?.issueStarted === true;
  const [asked, setAsked] = useState(() => {
    if (started) acted = true;
    return acted;
  });
  const [dismissed, setDismissed] = useState(putOff);
  const [device, setDevice] = useState<Device | null>(null);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onActed = () => setAsked(true);
    window.addEventListener(ACTED, onActed);
    return () => window.removeEventListener(ACTED, onActed);
  }, []);

  const wanted = asked && !dismissed;
  useEffect(() => {
    if (!wanted) return undefined;
    let gone = false;
    import('../../services/push/device')
      .then(async (loaded) => {
        const now = await loaded.pushState();
        if (gone) return;
        setDevice(loaded);
        setState(now);
      })
      .catch((err) => console.warn('[Push]', err));
    return () => {
      gone = true;
    };
  }, [wanted]);

  if (done) return <p className={styles.askDone} role="status">{t('council.j.ask.done', "Done. You'll hear from Gloki when you're needed.")}</p>;
  if (!wanted || !device || (state !== 'off' && state !== 'needsHomeScreen')) return null;

  const turnOn = async () => {
    setBusy(true);
    setFailed(false);
    try {
      // Nothing is awaited before this call: the browser asks for permission only in the tap.
      const next = await device.turnOn(communityIdsFrom(store.getState()));
      setState(next);
      if (next === 'on') {
        setDone(true);
        void device.rememberNames(namesFrom(store.getState())).catch(() => {});
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const notNow = () => {
    try {
      localStorage.setItem(ASK_AGAIN, String(Date.now() + NOT_NOW_MS));
    } catch {
      /* storage blocked: the card may come back, which does no harm */
    }
    setDismissed(true);
  };

  return (
    <section className={styles.ask} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.askTitle}>{t('council.j.ask.title', "Get told when you're needed")}</h2>
      <p className={styles.askText}>{t('council.j.ask.body', 'A notice when a vote opens, is about to close or has closed, or when an issue needs people. Nothing else.')}</p>
      {/* True while the relay is on node1: docs/PUSH.md, "Where the relay runs". */}
      <p className={styles.askText}>{t('council.j.ask.tradeoff', 'One small trade-off: it makes secret votes very slightly less private, because the notices come from the same computer as one of the ballot boxes.')}</p>
      {failed && <p className={styles.askError} role="alert">{t('council.j.failed', 'Notifications could not be turned on. Try again.')}</p>}
      <div className={styles.askActions}>
        {state === 'needsHomeScreen' ? (
          <Button variant="secondary" onClick={() => navigate('/identity/notifications')}>{t('council.j.ask.how', 'Show me how')}</Button>
        ) : (
          <Button variant="secondary" loading={busy} onClick={() => void turnOn()}>{t('council.j.ask.on', 'Turn on')}</Button>
        )}
        <Button variant="ghost" onClick={notNow}>{t('council.j.ask.notNow', 'Not now')}</Button>
      </div>
    </section>
  );
};

const PushAsk: React.FC<Props> = ({ show }) => (show && pushOffered() ? <Ask /> : null);

export default PushAsk;
