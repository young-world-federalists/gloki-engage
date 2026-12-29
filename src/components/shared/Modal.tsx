import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { X } from 'lucide-react';
import { useT } from '../../i18n';
import styles from './Modal.module.scss';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Heading text/node. Optional, but provide one for accessibility where possible. */
  title?: React.ReactNode;
  children: React.ReactNode;
  /** Right-aligned action row (usually <Button>s). */
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** A tap outside the dialog closes it. Ignored (never closes) with `fullScreen`. */
  closeOnBackdrop?: boolean;
  /**
   * For long forms. Under 640px the dialog fills the visible screen, scrolls by
   * itself and has a "Cancel" word button at top left in place of the X; its
   * footer stays above the keyboard. At every width a tap outside does nothing,
   * so what was typed is not lost.
   */
  fullScreen?: boolean;
  /** The word on the `fullScreen` button. Defaults to the translated "Cancel". */
  cancelLabel?: string;
  /** Accessible label for the close button — pass a translated string. */
  closeLabel?: string;
  /** Accessible name for the dialog when no `title` is rendered. */
  ariaLabel?: string;
}

// The modals open now, the last opened on top. Only the top one answers
// Escape and keeps Tab inside it: a dialog opened over a sheet ("Discard what
// you wrote?") closes alone, and its own buttons take Tab.
const openModals: symbol[] = [];
const isTopModal = (id: symbol): boolean => openModals[openModals.length - 1] === id;

// The page behind stays still while any modal is open. One lock for all of them:
// the first one opened takes it, the last one closed gives it back, in any
// order, or the page (`body` is what scrolls) could stay still for good.
let scrollLocks = 0;
let overflowBefore = '';
function lockScroll(): () => void {
  if (scrollLocks === 0) {
    overflowBefore = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLocks += 1;
  return () => {
    scrollLocks -= 1;
    if (scrollLocks === 0) document.body.style.overflow = overflowBefore;
  };
}

/**
 * Centered modal dialog: backdrop blur, Esc to close, body-scroll lock,
 * focus-on-open + Tab trap + focus-restore (same pattern as SlideOutMenu),
 * portal to <body>. One opened over another is on top of it: only the top
 * one answers Escape and traps Tab.
 */
const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  fullScreen = false,
  cancelLabel,
  closeLabel = 'Close',
  ariaLabel,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [bodyIsStop, setBodyIsStop] = useState(false);
  const titleId = useId();
  const t = useT();
  const stackId = useRef<symbol>(Symbol('modal'));

  // On the stack while open; a later modal goes above it.
  useEffect(() => {
    if (!isOpen) return;
    const id = stackId.current;
    openModals.push(id);
    return () => {
      const at = openModals.lastIndexOf(id);
      if (at >= 0) openModals.splice(at, 1);
    };
  }, [isOpen]);

  // Only opening and closing touch the lock, never a new `onClose`.
  useEffect(() => (isOpen ? lockScroll() : undefined), [isOpen]);

  // Move focus into the dialog on open; restore it to the trigger on close.
  useEffect(() => {
    if (!isOpen) return;
    triggerRef.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      triggerRef.current?.focus?.();
    };
  }, [isOpen]);

  // Escape closes; Tab is trapped within the dialog while open (aria-modal
  // alone scopes screen readers, not the keyboard's tab order).
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // A modal opened over this one answers for both.
      if (!isTopModal(stackId.current)) return;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      // Exclude disabled controls — a disabled footer button can't take focus,
      // and treating it as the trap edge lets Tab escape past the real last control.
      // Only controls Tab can actually land on: a roving tabindex="-1" (the radio
      // buttons of a segmented control) or a hidden control must not be the trap
      // edge, or Tab from the last real control leaves the dialog.
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.tabIndex >= 0 && el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // A phone's keyboard covers the page without resizing it (100dvh included), so
  // a full-screen sheet is fitted to the visual viewport: its footer stays above
  // the keyboard. Only the CSS under 640px reads these values.
  useEffect(() => {
    const viewport = window.visualViewport;
    const overlay = overlayRef.current;
    if (!isOpen || !fullScreen || !viewport || !overlay) return;
    const fit = () => {
      // Zoomed in by pinching: the sheet stays put, or it could not be panned.
      if (Math.abs(viewport.scale - 1) > 0.01) {
        overlay.style.removeProperty('--modal-viewport-height');
        overlay.style.removeProperty('--modal-viewport-top');
        return;
      }
      overlay.style.setProperty('--modal-viewport-height', `${viewport.height}px`);
      overlay.style.setProperty('--modal-viewport-top', `${viewport.offsetTop}px`);
    };
    // The keyboard opening can leave the field being typed in out of sight.
    const onResize = () => {
      fit();
      const active = document.activeElement;
      if (active?.matches('input, textarea, select') && overlay.contains(active)) {
        active.scrollIntoView({ block: 'nearest' });
      }
    };
    fit();
    viewport.addEventListener('resize', onResize);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', onResize);
      viewport.removeEventListener('scroll', fit);
    };
  }, [isOpen, fullScreen]);

  // Text taller than the dialog, with no control in it to Tab to: the text itself
  // becomes a Tab stop, so the arrow keys can scroll it. It stays one while it has
  // focus, or a turned phone would drop focus out of the dialog.
  useEffect(() => {
    const body = bodyRef.current;
    if (!isOpen || !body) return;
    const measure = () => {
      const hasControl = Array.from(body.querySelectorAll<HTMLElement>('*')).some((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.offsetParent !== null);
      setBodyIsStop(document.activeElement === body || (!hasControl && body.scrollHeight > body.clientHeight + 1));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    [body, ...Array.from(body.children)].forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [isOpen, children]);

  if (!isOpen) return null;

  return createPortal(
    <div
      ref={overlayRef}
      className={clsx(styles.overlay, fullScreen && styles.overlayFull)}
      onClick={closeOnBackdrop && !fullScreen ? onClose : undefined}
      role="presentation"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={clsx(styles.modal, styles[size], fullScreen && styles.full)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title != null ? titleId : undefined}
        aria-label={title == null ? ariaLabel : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          {fullScreen && (
            <button type="button" className={styles.cancel} onClick={onClose}>
              {cancelLabel ?? t('common.cancel', 'Cancel')}
            </button>
          )}
          {title != null && (
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
          )}
          <button type="button" className={styles.close} onClick={onClose} aria-label={closeLabel}>
            <X size={20} />
          </button>
        </div>
        <div
          ref={bodyRef}
          className={styles.body}
          {...(bodyIsStop && {
            tabIndex: 0,
            role: 'region',
            'aria-labelledby': title != null ? titleId : undefined,
            'aria-label': title == null ? ariaLabel : undefined,
          })}
        >
          {children}
        </div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};

export default Modal;
