// Mounted once inside the router in a build that has notifications (App.tsx). Draws nothing.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStore } from 'react-redux';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { RootState } from '../../store';
import { LEAVE_DEMO_STATE, useDemoMode } from '../../hooks/useDemoMode';
import { communityIdsFrom, namesFrom } from './names';

const failed = (err: unknown) => console.warn('[Push]', err);

const PushKeeper: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const demo = useDemoMode();
  const { t, locale } = useI18n();
  const store = useStore<RootState>();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const contracts = useAppSelector((s) => s.user.contracts);
  const properties = useAppSelector((s) => s.communities.communityProperties);
  const collaborations = useAppSelector((s) => s.communities.communityCollaborations);

  // Renews this device's registrations, once for each person and list of communities.
  const renewed = useRef('');
  const [putOff, setPutOff] = useState(false);
  useEffect(() => {
    if (demo || !publicKey) return;
    const ids = communityIdsFrom(store.getState());
    const key = `${publicKey} ${[...ids].sort().join(' ')}`;
    if (ids.length === 0 || renewed.current === key) return;
    renewed.current = key;
    import('../../services/push/device').then((device) => device.renewOnOpen(ids)).then(setPutOff).catch(failed);
  }, [demo, publicKey, contracts, store]);

  // A renewal that an issue on the screen held up is asked for again once the person has left it.
  useEffect(() => {
    if (demo || !publicKey || !putOff) return undefined;
    let gone = false;
    import('../../services/push/device')
      .then((device) => {
        if (gone || device.isIssuePage(pathname)) return;
        setPutOff(false);
        return device.renewOnOpen(communityIdsFrom(store.getState())).then(setPutOff);
      })
      .catch(failed);
    return () => {
      gone = true;
    };
  }, [demo, publicKey, putOff, pathname, store]);

  // The worker has no translations: it shows the words left for it, in the app's language.
  useEffect(() => {
    if (demo || !publicKey) return;
    Promise.all([import('../../services/push/device'), import('../../services/push/words')])
      .then(async ([device, words]) => {
        if ((await device.pushState()) === 'on') await words.keepWords(t, locale);
      })
      .catch(failed);
  }, [demo, publicKey, t, locale]);

  useEffect(() => {
    if (demo || !publicKey) return;
    import('../../services/push/device').then((device) => device.rememberNames(namesFrom(store.getState()))).catch(failed);
  }, [demo, publicKey, contracts, properties, collaborations, store]);

  // A tap on a notice while the app is open.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    import('../../services/push/open')
      .then(({ listenForOpen }) => {
        if (!gone) stop = listenForOpen((path) => navigate(path, { state: LEAVE_DEMO_STATE }));
      })
      .catch(failed);
    return () => {
      gone = true;
      stop?.();
    };
  }, [navigate]);

  return null;
};

export default PushKeeper;
