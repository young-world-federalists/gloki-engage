// The person's own public page (`/identity/profile/public`): what it is, who
// can read it, the few lines and links, and a preview of what others see.
// Hiding writes an empty page; the node keeps the old one in its records.
import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import { myCard, savePage } from '../../services/people/card';
import { useDigitalAgent } from './agent/useDigitalAgent';
import { useDraft } from '../../hooks/useDraft';
import { useAppSelector } from '../../store/hooks';
import { displayNameFor } from '../../utils/displayName';
import { Banner, Button, Card, ErrorState, LoadingState } from '../shared';
import PersonView from './PersonView';
import { webLinks } from './webLinks';
import styles from './PublicPageSettings.module.scss';

// The limits of PersonCard.sol, in bytes.
const MAX_ABOUT = 1200;
const MAX_LINK = 200;
const MAX_LINKS = 3;

const bytes = (text: string): number => new TextEncoder().encode(text).length;

interface PageText {
  about: string;
  links: string[];
}

const isHttps = (link: string): boolean => link.startsWith('https://') && webLinks([link]).length === 1;

const PageForm: React.FC<{ saved: PageText; onSaved: (next: PageText) => void }> = ({ saved, onSaved }) => {
  const { t, locale } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const { agent } = useDigitalAgent();
  // What is typed and not saved yet, kept in this tab. Null: nothing typed, the saved page shows.
  const draft = useDraft<PageText | null>(`page.${me}`, 'public', null);
  const value = draft.value ?? saved;
  const links = Array.from({ length: MAX_LINKS }, (_, i) => value.links[i] ?? '');
  const [busy, setBusy] = useState<'save' | 'hide' | null>(null);
  const [outcome, setOutcome] = useState<'saved' | 'hidden' | 'failed' | null>(null);
  const [tried, setTried] = useState(false);

  const written = { about: value.about.trim(), links: links.map((l) => l.trim()).filter(Boolean) };
  const shown = saved.about !== '' || saved.links.length > 0;
  const aboutLong = bytes(written.about) > MAX_ABOUT;
  const linkError = (link: string): string => {
    const l = link.trim();
    if (!l) return '';
    if (!isHttps(l)) return t('people.profile.linkHttps', 'A link starts with https://');
    if (bytes(l) > MAX_LINK) return t('people.profile.linkLong', 'This link is too long.');
    return '';
  };
  const invalid = aboutLong || links.some((l) => linkError(l) !== '');
  const nothing = written.about === '' && written.links.length === 0;

  const change = (next: Partial<PageText>) => {
    setOutcome(null);
    draft.setValue({ about: value.about, links, ...next });
  };

  const store = (next: PageText, kind: 'save' | 'hide') => {
    setBusy(kind);
    setOutcome(null);
    savePage(next.about, next.links).then(
      () => {
        onSaved(next);
        // Hiding keeps what was typed in the boxes, so it can be shown again.
        if (kind === 'save') draft.clear();
        else draft.setValue({ about: value.about, links });
        setOutcome(kind === 'save' ? 'saved' : 'hidden');
      },
      (err: unknown) => {
        console.error('[PublicPage] The page was not saved:', err);
        setOutcome('failed');
      },
    ).finally(() => setBusy(null));
  };

  const show = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!invalid && !nothing && !busy) store(written, 'save');
  };

  return (
    <>
      <p className={styles.status}>
        {shown
          ? t('people.profile.on', 'On. People in your communities can open your page.')
          : t('people.profile.off', 'Off. People see your name, photo and country, as today.')}
      </p>
      <div className={styles.explain}>
        <p>{t('people.profile.intro', 'Add a few lines about you and up to 3 links. People in your communities can open your page. It is not private: your server shows it to anyone who asks for it, without signing in.')}</p>
        <p>{t('people.profile.never', 'Never shown: your communities, your votes, what you wrote, who vouched for you.')}</p>
        <p>{t('people.profile.later', 'You can hide it later. Copies that people saved will stay, and your own server keeps the old text in its records.')}</p>
      </div>

      <form className={styles.form} onSubmit={show} noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="page-about">{t('people.profile.aboutLabel', 'About you')}</label>
          <textarea
            id="page-about"
            className={styles.textarea}
            rows={5}
            value={value.about}
            onChange={(e) => change({ about: e.target.value })}
            aria-invalid={aboutLong || undefined}
            aria-describedby={aboutLong ? 'page-about-error' : undefined}
          />
          {aboutLong && (
            <p id="page-about-error" className={styles.error} role="alert">
              {t('people.profile.aboutLong', 'This is too long. Make it shorter.')}
            </p>
          )}
        </div>
        {links.map((link, i) => {
          const error = tried ? linkError(link) : '';
          return (
            <div key={i} className={styles.field}>
              <label className={styles.label} htmlFor={`page-link-${i}`}>
                {t('people.profile.linkLabel', 'Link {n}', { n: i + 1 })}
              </label>
              <input
                id={`page-link-${i}`}
                className={styles.input}
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="https://"
                value={link}
                onChange={(e) => change({ links: links.map((l, j) => (j === i ? e.target.value : l)) })}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `page-link-${i}-error` : undefined}
              />
              {error && <p id={`page-link-${i}-error`} className={styles.error} role="alert">{error}</p>}
            </div>
          );
        })}

        <section className={styles.preview} aria-labelledby="page-preview">
          <h2 id="page-preview" className={styles.heading}>{t('people.profile.preview', 'This is what others see')}</h2>
          <Card>
            <PersonView
              name={displayNameFor({ displayName: agent?.displayName }, me, { locale })}
              photo={agent?.photo}
              country={agent?.country}
              about={written.about}
              links={written.links.filter(isHttps)}
            />
          </Card>
        </section>

        {outcome === 'failed' && (
          <Banner tone="error">{t('people.profile.failed', 'Your page was not changed. Check your connection and try again.')}</Banner>
        )}
        {outcome === 'saved' && <Banner tone="success">{t('people.profile.saved', 'Your page is shown.')}</Banner>}
        {outcome === 'hidden' && <Banner tone="success">{t('people.profile.hidden', 'Your page is hidden.')}</Banner>}

        <div className={styles.actions}>
          <Button type="submit" loading={busy === 'save'} disabled={nothing || busy === 'hide'}>
            {shown ? t('people.profile.save', 'Save changes') : t('people.profile.show', 'Show my page')}
          </Button>
          {shown && (
            <Button variant="secondary" loading={busy === 'hide'} disabled={busy === 'save'} onClick={() => store({ about: '', links: [] }, 'hide')}>
              {t('people.profile.hide', 'Hide my page')}
            </Button>
          )}
        </div>
      </form>
    </>
  );
};

const PublicPageSettings: React.FC = () => {
  const [saved, setSaved] = useState<PageText | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    myCard().then(
      (card) => setSaved({ about: card?.about ?? '', links: card?.links ?? [] }),
      (err: unknown) => {
        console.error('[PublicPage] Your page did not load:', err);
        setFailed(true);
      },
    );
  }, []);
  useEffect(load, [load]);

  return (
    <div className={styles.page}>
      {failed ? (
        <ErrorState onRetry={() => { setFailed(false); load(); }} />
      ) : saved ? (
        <PageForm saved={saved} onSaved={setSaved} />
      ) : (
        <LoadingState />
      )}
    </div>
  );
};

export default PublicPageSettings;
