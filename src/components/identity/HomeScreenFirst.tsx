import React, { useId, useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { chooseBrowser, linkToCarry, type HomeScreenPlace } from '../../utils/homeScreen';
import styles from './HomeScreen.module.scss';

interface Props {
  /** Where the page runs: only `iphone` shows anything. */
  place: HomeScreenPlace;
  /** The invitation the icon must open, its key after the "#" included. Without one: any other link the person opened (linkToCarry), else the icon only needs a sign-in. */
  link?: string;
  /** Called when the person chooses to stay in this browser. */
  onStay: () => void;
}

/**
 * On an iPhone or iPad, before this browser has an account: put Gloki on the home screen first.
 * The icon keeps a sign-in and ballot papers of its own (utils/homeScreen.ts), so a person who
 * joins in Safari and later votes from the icon finds no ballot paper there. A suggestion, never
 * a gate: the sign-in buttons stay where they are, and "Stay in Safari" puts it away for good.
 *
 * The icon opens at the start of the site, not on this page, so the link goes with the person by
 * copy and paste (PasteLink.tsx in the icon). Copied to the clipboard and nowhere else.
 */
const HomeScreenFirst: React.FC<Props> = ({ place, link: invitation, onStay }) => {
  const t = useT();
  const titleId = useId();
  const [copy, setCopy] = useState<'copied' | 'refused' | null>(null);
  const [opened] = useState(() => (invitation ? null : linkToCarry(window.location.href, import.meta.env.BASE_URL)));
  const link = invitation ?? opened;
  if (place.kind !== 'iphone') return null;

  const browserName =
    place.browser === 'safari' ? 'Safari' : place.browser === 'chrome' ? 'Chrome' : t('council.i.thisBrowser', 'this browser');

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopy('copied');
    } catch {
      setCopy('refused');
    }
  };

  const addWords =
    place.browser === 'safari'
      ? t('council.i.add.safari', 'Tap Share, then Add to Home Screen. If you do not see Share, tap ••• first. Add to Home Screen may be under More.')
      : place.browser === 'chrome'
        ? t('council.i.add.chrome', 'Tap Share at the right of the address bar, then Add to Home Screen.')
        : t('council.i.add.other', 'In this browser’s Share menu, tap Add to Home Screen.');

  const steps: React.ReactNode[] = [];
  if (link) {
    steps.push(
      <span className={styles.stepWords}>
        <span>{invitation ? t('council.i.copy', 'Copy your invitation.') : t('council.i.link.copy', 'Copy the link you opened.')}</span>
        <Button variant="secondary" leftIcon={<Copy size={16} aria-hidden />} onClick={() => void copyLink()}>
          {invitation ? t('council.i.copyButton', 'Copy invitation') : t('council.c.inApp.copy', 'Copy link')}
        </Button>
        {copy === 'copied' && <span className={styles.done} role="status">{invitation ? t('council.i.copied', 'Copied.') : t('council.i.link.copied', 'Copied.')}</span>}
        {copy === 'refused' && (
          <>
            <span className={styles.error} role="status">{invitation ? t('council.i.copyRefused', 'Your browser did not let us copy it. Select the link and copy it yourself.') : t('council.i.link.refused', 'Your browser did not let us copy it. Select the link and copy it yourself.')}</span>
            <span className={styles.link} dir="ltr">{link}</span>
          </>
        )}
      </span>,
    );
  }
  steps.push(<span>{addWords}</span>);
  steps.push(
    <span>
      {invitation
        ? t('council.i.open.invite', 'Open Gloki from the new icon and tap Paste invitation.')
        : link
        ? t('council.i.link.open', 'Open Gloki from the new icon and tap Paste invitation. It opens this link too.')
        : t('council.i.open.signIn', 'Open Gloki from the new icon and sign in there.')}
    </span>,
  );

  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>{t('council.i.title', 'First, put Gloki on your home screen')}</h2>
      <p className={styles.text}>
        {t('council.i.why', 'On an iPhone or iPad, Gloki on the home screen keeps its own sign-in and ballot paper, apart from {browser}. Start in the icon, and from then on open Gloki only from it.', { browser: browserName })}
      </p>
      <ol className={styles.steps}>
        {steps.map((words, i) => (
          <li key={i} className={styles.step}>
            <span className={styles.stepNumber} aria-hidden>{i + 1}</span>
            {words}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={styles.textButton}
        onClick={() => {
          chooseBrowser();
          onStay();
        }}
      >
        {t('council.i.stay', 'Stay in {browser} instead', { browser: browserName })}
      </button>
    </section>
  );
};

export default HomeScreenFirst;
