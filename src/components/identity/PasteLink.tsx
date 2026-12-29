import React, { useId, useState } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { isPilot } from '../../appMode';
import { siteLinkIn } from '../../utils/homeScreen';
import { pastedInvitePath } from '../../utils/inviteMessage';
import styles from './HomeScreen.module.scss';

/**
 * In the home screen icon, signed out, with no invitation open: the icon starts at the beginning
 * of the site, so the invitation the person copied in Safari (HomeScreenFirst.tsx) comes in by
 * paste. Only this very site is ever loaded: a link to it (siteLinkIn) in place, where a short
 * link's code and an invitation's key stand after the "#", which goes to no server. An invitation
 * with any other address in front (the staging or the main site, one network) is read out of the
 * text and opened here. That address is not checked, and never contacted: which node an invitation
 * names is the sender's word in every link, and the app keeps no list of Gloki's sites.
 *
 * Reading the clipboard needs the person's tap, and an iPhone then shows its own "Paste" button.
 * When the browser refuses, a field takes the link instead.
 */
const PasteLink: React.FC = () => {
  const t = useT();
  const titleId = useId();
  const fieldId = useId();
  const [field, setField] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<'notGloki' | 'empty' | null>(null);

  const open = (pasted: string) => {
    const path = siteLinkIn(pasted, window.location.origin, import.meta.env.BASE_URL)
      ?? (isPilot ? null : pastedInvitePath(pasted, import.meta.env.BASE_URL));
    if (!path) {
      setProblem(pasted.trim() ? 'notGloki' : 'empty');
      setField(true);
      return;
    }
    window.location.replace(path);
  };

  const paste = async () => {
    setProblem(null);
    try {
      open(await navigator.clipboard.readText());
    } catch {
      // Not allowed here: the field below takes it.
      setField(true);
    }
  };

  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>{t('council.i.paste.title', 'Have an invitation?')}</h2>
      <p className={styles.text}>
        {t('council.i.paste.body', 'Copy the invitation link from your message, or from Safari, then tap Paste invitation.')}
      </p>
      <Button variant="secondary" leftIcon={<ClipboardPaste size={16} aria-hidden />} onClick={() => void paste()}>
        {t('council.i.paste.button', 'Paste invitation')}
      </Button>
      {problem === 'notGloki' && (
        <p className={styles.error} role="alert">{t('council.i.paste.notGloki', 'That is not a link to Gloki. Copy the whole link and try again.')}</p>
      )}
      {problem === 'empty' && (
        <p className={styles.error} role="alert">{t('council.i.paste.empty', 'Nothing was copied yet. Copy the link first.')}</p>
      )}
      {field && (
        <form
          className={styles.row}
          // A whole message is fine here (siteLinkIn finds the link in it); the browser would ask for a bare address.
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            open(text);
          }}
        >
          <label htmlFor={fieldId} className={styles.label}>{t('council.i.paste.field', 'Or paste the link here')}</label>
          <input
            id={fieldId}
            className={styles.field}
            type="url"
            inputMode="url"
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            dir="ltr"
          />
          <Button type="submit" variant="secondary">{t('council.i.paste.open', 'Open')}</Button>
        </form>
      )}
    </section>
  );
};

export default PasteLink;
