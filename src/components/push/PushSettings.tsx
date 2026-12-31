// /identity/notifications, the real page of a build that has notifications: the switch, what a
// person is told, and what turning it on shares.
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from 'react-redux';
import { useT } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { RootState } from '../../store';
import { communityAccess } from '../../services/contracts/glokiEngageCommunity';
import type { PushState } from '../../services/push/device';
import { currentPlace } from '../../utils/homeScreen';
import { Banner, LoadingState } from '../shared';
import PushSwitch from './PushSwitch';
import { communityIdsFrom, namesFrom } from './names';
import styles from './Push.module.scss';

type Device = typeof import('../../services/push/device');
type Trouble = 'noPushService' | 'relayUnreachable' | 'failed';
/** Whether any of the person's communities is for its members only. */
type Reach = 'checking' | 'members' | 'open' | 'none';

const PushSettings: React.FC = () => {
  const t = useT();
  const store = useStore<RootState>();
  const contracts = useAppSelector((s) => s.user.contracts);
  const loadingContracts = useAppSelector((s) => s.user.loading);
  const ids = useMemo(() => communityIdsFrom(store.getState()).sort().join(' '), [contracts, store]); // eslint-disable-line react-hooks/exhaustive-deps

  // Loaded before the tap: the browser asks for permission only while the tap is being handled.
  const [device, setDevice] = useState<Device | null>(null);
  const [state, setState] = useState<PushState | null>(null);
  const [showNames, setShowNames] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [reach, setReach] = useState<Reach>('checking');

  useEffect(() => {
    let gone = false;
    import('../../services/push/device')
      .then(async (loaded) => {
        const now = await loaded.pushState().catch((): PushState => 'unsupported');
        const names = await loaded.getShowNames().catch(() => false);
        if (gone) return;
        setDevice(loaded);
        setState(now);
        setShowNames(names);
      })
      .catch(() => {
        if (!gone) setState('unsupported');
      });
    return () => {
      gone = true;
    };
  }, []);

  // Back from the device's settings: notifications may be allowed or blocked now.
  useEffect(() => {
    if (!device || busy) return undefined;
    let gone = false;
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      Promise.all([device.pushState(), device.getShowNames()])
        .then(([now, names]) => {
          if (gone) return;
          setState(now);
          setShowNames(names);
        })
        .catch(() => {});
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [device, busy]);

  useEffect(() => {
    if (loadingContracts) return undefined;
    let gone = false;
    const list = ids ? ids.split(' ') : [];
    void Promise.all(list.map((id) => communityAccess(id).then((a) => a.membersOnly, () => null))).then((known) => {
      if (gone) return;
      // A community that did not answer is not called open: the switch stays on offer.
      setReach(list.length === 0 ? 'none' : known.every((m) => m === false) ? 'open' : 'members');
    });
    return () => {
      gone = true;
    };
  }, [ids, loadingContracts]);

  const toggle = async () => {
    if (!device) return;
    setBusy(true);
    setTrouble(null);
    try {
      if (state === 'on') {
        await device.turnOff();
        setState('off');
      } else {
        // Nothing is awaited before this call.
        const next = await device.turnOn(communityIdsFrom(store.getState()));
        setState(next);
        // Turning on can start afresh, without the names.
        setShowNames(await device.getShowNames());
        if (next === 'on') void device.rememberNames(namesFrom(store.getState())).catch(() => {});
      }
    } catch (err) {
      const why = err instanceof Error ? err.message : '';
      setTrouble(why === 'no-push-service' ? 'noPushService' : why === 'relay-unreachable' ? 'relayUnreachable' : 'failed');
      setState(await device.pushState().catch((): PushState => 'off'));
    } finally {
      setBusy(false);
    }
  };

  const toggleNames = async () => {
    if (!device) return;
    const next = !showNames;
    await device.setShowNames(next);
    setShowNames(next);
    if (next) await device.rememberNames(namesFrom(store.getState()));
  };

  const troubleWords: Record<Trouble, string> = {
    noPushService: t('council.j.noPushService', 'Your browser has no service to deliver notifications, so they cannot be turned on here.'),
    relayUnreachable: t('council.j.relayUnreachable', 'The notification server did not answer. Try again later.'),
    failed: t('council.j.failed', 'Notifications could not be turned on. Try again.'),
  };

  const place = currentPlace();
  const addWords =
    place.kind !== 'iphone' || place.browser === 'safari'
      ? t('council.i.add.safari', 'Tap Share, then Add to Home Screen. If you do not see Share, tap ••• first. Add to Home Screen may be under More.')
      : place.browser === 'chrome'
        ? t('council.i.add.chrome', 'Tap Share at the right of the address bar, then Add to Home Screen.')
        : t('council.i.add.other', 'In this browser’s Share menu, tap Add to Home Screen.');

  const control = () => {
    if (state === null || (state === 'off' && reach === 'checking')) return <LoadingState />;
    // Someone who has it on can always turn it off.
    if (state !== 'on') {
      if (reach === 'open') return <p className={styles.text}>{t('council.j.openOnly', 'Not for open communities yet.')}</p>;
      if (reach === 'none') return <p className={styles.text}>{t('council.j.noCommunity', 'You are not in a members-only community yet.')}</p>;
    }
    if (state === 'needsHomeScreen') {
      return (
        <div className={styles.group}>
          <p className={styles.text}>
            {t('council.j.homeScreen', 'On an iPhone or iPad, notifications work only from the Gloki icon on your home screen. Add the icon, open Gloki from it and sign in there.')}
          </p>
          <p className={styles.warning}>
            {t('council.j.homeScreen.ballot', 'The icon keeps its own sign-in and ballot paper. A ballot paper taken in this browser stays here: if you have a secret vote open, vote here first.')}
          </p>
          <ol className={styles.steps}>
            <li>{addWords}</li>
            <li>{t('council.i.open.signIn', 'Open Gloki from the new icon and sign in there.')}</li>
          </ol>
        </div>
      );
    }
    if (state === 'blocked') {
      return <p className={styles.warning}>{t('council.j.blocked', "Notifications are blocked for Gloki in this device's settings.")}</p>;
    }
    if (state === 'unsupported' || state === 'absent') {
      return <p className={styles.text}>{t('council.j.unsupported', 'This browser cannot show notifications from Gloki.')}</p>;
    }
    return (
      <>
        <div className={styles.switches}>
          <PushSwitch
            checked={state === 'on'}
            busy={busy}
            onToggle={() => void toggle()}
            label={t('council.j.switch', "Tell me when I'm needed")}
            hint={t('council.j.switch.hint', 'For your members-only communities, on this device.')}
          />
          {state === 'on' && (
            <PushSwitch
              checked={showNames}
              onToggle={() => void toggleNames().catch(() => setTrouble('failed'))}
              label={t('council.j.names', 'Show names')}
              hint={t('council.j.names.hint', 'Off: a notice says only that something happened. On: it names the community and the issue, and anyone who sees your screen can read it.')}
            />
          )}
        </div>
        {/* True while the relay is on node1 (docs/PUSH.md, "Where the relay runs"). Eston, 26 Dec 2026: say it where people opt in. */}
        <p className={styles.text}>
          {t('council.j.tradeoff', 'One small trade-off: this makes secret votes very slightly less private. The notices come from the same computer as one of the ballot boxes, run by Young World Federalists. They could compare when your device connects with when ballots arrive. You already trust them to run that box honestly, and this adds a little to it.')}
        </p>
      </>
    );
  };

  return (
    <div className={styles.page}>
      {control()}
      {trouble && <Banner tone="error">{troubleWords[trouble]}</Banner>}

      <section className={styles.group} aria-labelledby="push-told">
        <h2 id="push-told" className={styles.heading}>{t('council.j.told.title', 'What you are told')}</h2>
        <ul className={styles.list}>
          <li>{t('council.j.told.new', 'A new issue')}</li>
          <li>{t('council.j.told.solution', 'A solution that needs a backer')}</li>
          <li>{t('council.j.told.open', 'Voting opens')}</li>
          <li>{t('council.j.told.soon', 'Voting closes tomorrow')}</li>
          <li>{t('council.j.told.closed', 'Voting has closed')}</li>
        </ul>
        <p className={styles.text}>
          {t('council.j.told.note', 'Voting never sends a notice, and a reminder goes to everyone, whether they have voted or not.')}
        </p>
      </section>

      <section className={styles.group} aria-labelledby="push-shares">
        <h2 id="push-shares" className={styles.heading}>{t('council.j.shares.title', 'What this shares')}</h2>
        <p className={styles.text}>
          {t('council.j.shares.server', "A notification server keeps this device's notification address and which of your communities it listens for. It can see which devices share a community, when a message goes out and your network address. It cannot read the message, but whoever runs it could send a notice in their own words.")}
        </p>
        <p className={styles.text}>
          {t('council.j.shares.maker', "Apple, Google or your browser's maker delivers the notice. They learn that Gloki sent this device something, and when, not what.")}
        </p>
        <p className={styles.text}>
          {t('council.j.shares.acts', 'Even with this off: when you raise an issue, add a solution or run a vote in a members-only community, your browser asks the server to tell the others.')}
        </p>
        <p className={styles.text}>
          {t('council.j.shares.off', 'Turning this off deletes the record. It is also deleted after 60 days without opening Gloki.')}
        </p>
      </section>
    </div>
  );
};

export default PushSettings;
