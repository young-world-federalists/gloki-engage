import React, { useEffect, useId, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { canInstall, install, onInstallChange } from '../../services/installPrompt';
import type { HomeScreenPlace } from '../../utils/homeScreen';
import styles from './HomeScreen.module.scss';

/**
 * On Android: Gloki on the home screen. There an icon runs in the browser it came from and keeps
 * the same sign-in and ballot papers, so it can be added at any time; the end of the welcome steps
 * offers it. One tap where the browser offers it (installPrompt.ts), else one line on where to
 * find it. Shows nothing anywhere else: on an iPhone the icon comes before signing in
 * (HomeScreenFirst.tsx).
 */
const AddToHomeScreen: React.FC<{ place: HomeScreenPlace }> = ({ place }) => {
  const t = useT();
  const titleId = useId();
  const [offered, setOffered] = useState(canInstall);
  const [added, setAdded] = useState(false);
  useEffect(() => onInstallChange(() => setOffered(canInstall())), []);
  if (place.kind !== 'android') return null;

  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>{t('council.i.android.title', 'Put Gloki on your home screen')}</h2>
      {added ? (
        <p className={styles.done} role="status">{t('council.i.android.added', 'Added. Open Gloki from its icon from now on.')}</p>
      ) : offered ? (
        <Button
          variant="secondary"
          leftIcon={<Smartphone size={16} aria-hidden />}
          onClick={() => void install().then((yes) => setAdded(yes))}
        >
          {t('council.i.android.button', 'Add to home screen')}
        </Button>
      ) : (
        <p className={styles.text}>{t('council.i.android.menu', 'In your browser’s menu (⋮), tap Add to Home screen or Install app.')}</p>
      )}
    </section>
  );
};

export default AddToHomeScreen;
