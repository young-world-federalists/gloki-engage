import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Menu } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import GlokiMark from './shared/GlokiMark';
import NotificationsBell from './shared/NotificationsBell';
import HomepageMenu from './identity/HomepageMenu';
import { useT } from '../i18n';
import { useDoorKnocks } from '../hooks/useDoorKnocks';
import { useUnreadMessages } from '../hooks/useUnreadMessages';
import { useBack } from '../hooks/useBack';
import { toPageTop } from '../utils/pageTop';
import { isPilot } from '../appMode';
import { has } from '../features';
import { isDemoDataMode } from '../services/dataMode';
import { HeaderReader, useVerificationRegistry } from '../hooks/useVerificationRegistry';
import { answerableRequests } from '../services/verificationRegistry';
import styles from './AppHeader.module.scss';

// Requests to vouch arrive while a person moves around the app: the shared
// snapshot is read again on a page change, at most once a minute. Not in the
// pilot build (one read a visit, useVerificationRegistry.ts), nor on a demo page.
const REQUESTS_FRESH_MS = 60_000;
let requestsReadAt = 0;

// The path of the page the header last stood on. The first page of a visit
// keeps the browser's own starting focus; so does a header that mounts again
// on the same path.
let lastPath: string | null = null;

// The path of a page whose header went away while its title (or its <main>) held
// the focus: a loading page, replaced by the page itself. The header that comes
// next on that path takes the focus over, or it would drop to the document's top.
let focusLeftOn: string | null = null;

interface AppHeaderProps {
  /** Show an icon-only back button at the start of the bar. */
  showBack?: boolean;
  /** Back handler. Defaults to `useBack()`: one step back, or home when the page was opened from a link. */
  onBack?: () => void;
  /**
   * The page's single `<h1>`, rendered in the title block below the bar (D3).
   * Omit only on pages whose content owns the h1: the published mandate
   * document, the login/404 heroes, and the onboarding step heroes.
   */
  title?: string;
  /**
   * `'item'` for a title a person wrote (an issue's): 20px on a phone, 28px from
   * 768px, so a long one stays readable. Default `'page'`.
   */
  titleSize?: 'page' | 'item';
  /**
   * A quiet line directly under the title, above `subtitle`: where the page
   * belongs (e.g. the community's name). May hold a `<Link>`.
   */
  caption?: React.ReactNode;
  /**
   * The page's intro line, rendered inside the title block directly under the
   * h1 — one box, tight spacing. Page intros live HERE, never as a floating
   * paragraph at the top of the content (S23).
   */
  subtitle?: React.ReactNode;
  /**
   * Keep `title` as the page's programmatic `<h1>` but hide it visually — for
   * pages whose content already shows the name (e.g. the community card), so the
   * name isn't duplicated on screen while one h1 per page is preserved.
   */
  titleVisuallyHidden?: boolean;
  /** `data-pathway` on the h1: the issue pathway's layout checks find a page's parts by it. */
  titleMark?: string;
}

/**
 * The single, global app header. One banner landmark per screen:
 * a constant brand anchor at the centre of the bar (the wordmark renders exactly once), an optional back
 * button, and the always-present notifications bell + account menu. The page
 * title (the page's only `<h1>`, with its caption and intro under it) renders as a separate
 * block below the bar — divided from it by the bar's full-width rule and
 * scrolling away with content while the bar stays sticky (D3, S19).
 *
 * The menu (`HomepageMenu`), bell and brand are self-managed — callers never
 * pass them, and never render their own copy. There is deliberately no
 * page-CTA / action-button prop: primary actions live in content / the thumb
 * zone, never in the header.
 *
 * Also renders the app's "Skip to content" link (the first focusable element),
 * which targets the `<main id="main">` landmark each page wraps its content in.
 */
const AppHeader: React.FC<AppHeaderProps> = ({ showBack = false, onBack, title, titleSize = 'page', caption, subtitle, titleVisuallyHidden, titleMark }) => {
  const navigate = useNavigate();
  const back = useBack();
  const t = useT();
  const { logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  // A red dot on the menu while someone waits for this person's vouch (Eston,
  // 22 Dec 2026: a request was "buried on the page"). Only verified people receive requests. A request
  // they cannot say yes to yet, as someone else holds the one place, brings it back once the place is free.
  const registry = useVerificationRegistry({ header: true });
  const me = registry.me?.publicKey ?? '';
  const waitingVouches = answerableRequests(registry.status, me);
  // The same dot for the steward, once one person has held the verification place for more than a day.
  const placeHeld = registry.stewardShouldLook;

  // The browser tab names the page (WCAG 2.4.2): "<page title> | Gloki". The
  // title is already translated, so the tab follows the language too. A page
  // without a title, and any page left behind, falls back to "Gloki".
  useEffect(() => {
    document.title = typeof title === 'string' && title ? `${title} | Gloki` : 'Gloki';
    return () => {
      document.title = 'Gloki';
    };
  }, [title]);

  // A page change removes whatever was pressed (a card, a menu row), and focus
  // would drop to the top of the document. If nothing took it, it goes to the
  // new page's title (or its <main>), so a keyboard or screen reader user starts
  // at the new page, not at the skip link again (WCAG 2.4.3).
  const { pathname } = useLocation();
  // The same dot while someone this person invited waits to be let into a community.
  const knocks = useDoorKnocks(me, pathname).length;
  // And while a message or a request waits (0 where messages are not shown).
  const unread = useUnreadMessages().total;
  const refreshRegistry = registry.refresh;
  useEffect(() => {
    if (isPilot || isDemoDataMode() || !me || Date.now() - requestsReadAt < REQUESTS_FRESH_MS) return;
    requestsReadAt = Date.now();
    void refreshRegistry().catch(() => undefined);
  }, [pathname, me, refreshRegistry]);
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  // A layout effect's cleanup runs before the page's elements are taken away, while they still hold the focus.
  useLayoutEffect(() => {
    return () => {
      if (document.activeElement?.matches('h1, #main')) focusLeftOn = pathname;
    };
  }, [pathname]);
  useEffect(() => {
    const changed = lastPath !== null && lastPath !== pathname;
    const takeOver = focusLeftOn === pathname;
    lastPath = pathname;
    focusLeftOn = null;
    if (!changed && !takeOver) return;
    // The menu gives the focus back to its button as it closes: a page chosen there still starts at its title.
    const active = document.activeElement;
    if (active && active !== document.body && active !== menuRef.current && active.isConnected) return;
    (h1Ref.current ?? document.getElementById('main'))?.focus({ preventScroll: true });
  }, [pathname]);

  const handleNavigate = (path: string) => navigate(`/identity/${path}`);
  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <>
      <a className={styles.skipLink} href="#main">
        {t('nav.skipToContent', 'Skip to content')}
      </a>

      <header className={styles.header}>
        <div className={styles.bar}>
          {/* Three cells: back (or nothing), the brand in the middle, bell and menu.
              The outer two share the leftover width equally, so the brand stands
              at the centre of the bar whatever the sides hold (Eston, 26 Dec 2026). */}
          <div className={styles.start}>
            {showBack && (
              <button
                type="button"
                className={styles.backButton}
                onClick={onBack ?? back}
                aria-label={t('common.back', 'Back')}
              >
                <ArrowLeft size={20} aria-hidden />
              </button>
            )}
          </div>

          <button
            type="button"
            className={styles.brand}
            // On home itself: to its top, with no step added to the history.
            onClick={() => (pathname === '/' ? toPageTop() : navigate('/'))}
            // The accessible name starts with the visible word, so voice control
            // ("click Gloki") finds it.
            aria-label={t('nav.brandHome', 'Gloki, home')}
          >
            <GlokiMark size={24} />
            <span className={styles.wordmark}>Gloki</span>
          </button>

          <div className={styles.actions}>
            {/* The pilot build has no notifications page to open (docs/PILOT.md). */}
            {!isPilot && has('notifications') && <NotificationsBell />}
            <button
              ref={menuRef}
              type="button"
              className={styles.menuButton}
              onClick={() => setMenuOpen(true)}
              aria-label={knocks
                ? t('nav.openMenuKnock', 'Open menu. Someone you invited is waiting to be let in.')
                : placeHeld
                  ? t('council.b.steward.openMenu', 'Open menu. One person has held the verification place for more than a day.')
                  : waitingVouches
                    ? t('nav.openMenuVouch', 'Open menu. Someone is asking you to vouch for them.')
                    : unread
                      ? t('people.menu.openUnread', 'Open menu. You have new messages or message requests.')
                      : t('nav.openMenu', 'Open menu')}
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
            >
              <Menu size={22} strokeWidth={2.5} aria-hidden />
              {(waitingVouches > 0 || knocks > 0 || placeHeld || unread > 0) && <span className={styles.menuDot} aria-hidden />}
            </button>
          </div>
        </div>

      </header>

      {/* Page-title block (D3 standard): below the sticky bar, separated from it
          by the header's full-width rule, scrolling away with content — only the
          brand bar stays pinned. Still the page's single <h1>. */}
      {title && (
        // S43 (critique): the white ground spans the full width; only the text column is capped.
        <div className={`${styles.titleBand} ${titleVisuallyHidden ? styles.titleHidden : ''}`}>
          <div className={styles.titleBlock}>
            <h1
              className={titleSize === 'item' ? `${styles.title} ${styles.titleItem}` : styles.title}
              ref={h1Ref}
              tabIndex={-1}
              data-pathway={titleMark}
            >
              {title}
            </h1>
            {caption && <p className={styles.caption}>{caption}</p>}
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
        </div>
      )}

      <HeaderReader.Provider value>
        <HomepageMenu
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
          onNavigate={handleNavigate}
          onLogout={handleLogout}
        />
      </HeaderReader.Provider>
    </>
  );
};

export default AppHeader;
