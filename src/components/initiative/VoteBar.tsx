import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { pageStatus } from '../../services/liveSync';
import type { VoteBarProps } from '../../types/pathway';
import styles from './VoteBar.module.scss';

/**
 * The send row of an open ballot (PLAN.md W1-E, O1 2.7): "{left} of {pool} points left" (as the ballot's header counts them) over
 * "Not secret. You cannot change it after.", and "Send my vote".
 *
 * - On a phone it is the one sticky bar of a pathway screen: `position: sticky; bottom: 0`
 *   inside the ballot's own column, so it rides along while the ballot is on screen and comes
 *   to rest at the ballot's end, never over the last line. Static below 35em of height, hidden
 *   while any field has focus (no submit in a bar while a keyboard is up), halves stacked when
 *   the text is large.
 * - Where the page shows a {@link VoteSendSlot} (the box in the desktop side column), the row
 *   moves there, so it stays in view while the person scrolls the ballot.
 *
 * Render it only for a person who can vote, on an open ballot they have not sent. The full
 * sentence about who can see the hearts stays on the page above the row once
 * (`describedBy` points the button at it); the bar's own line is a reminder, not a replacement.
 */
interface VoteBarExtraProps {
  /** The id of the full disclosure above the row, which describes the button. */
  describedBy?: string;
}

const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const fieldHasFocus = (): boolean => {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  return !!el && el instanceof HTMLElement && el.matches(FIELD);
};

// ─── The slot in the box ────────────────────────────────────────────────────

/** The slot the page placed, while it is laid out (a slot hidden with `display: none` has no width). */
let slot: HTMLElement | null = null;
let slotShown = false;
const slotListeners = new Set<() => void>();
const tellSlot = () => {
  for (const listener of [...slotListeners]) listener();
};
const subscribeSlot = (listener: () => void) => {
  slotListeners.add(listener);
  return () => {
    slotListeners.delete(listener);
  };
};
const shownSlot = (): HTMLElement | null => (slotShown ? slot : null);

/**
 * Where the send row goes on a wide screen: place it in the box (W2-1). Hide it with your own
 * CSS (`display: none`) wherever the page has the phone layout; the ballot then keeps its
 * sticky bar. While it is laid out, the open ballot's send row is shown in it instead.
 */
export const VoteSendSlot: React.FC<{ className?: string }> = ({ className }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    slot = el;
    const measure = () => {
      const shown = el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
      if (slot === el && shown !== slotShown) {
        slotShown = shown;
        tellSlot();
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      if (slot === el) {
        slot = null;
        slotShown = false;
        tellSlot();
      }
    };
  }, []);
  return <div ref={ref} className={clsx(styles.slot, className)} />;
};

// ─── The bar ────────────────────────────────────────────────────────────────

const VoteBar: React.FC<VoteBarProps & VoteBarExtraProps> = ({ used, pool, canSend, sending, onSend, describedBy }) => {
  const t = useT();
  const target = useSyncExternalStore(subscribeSlot, shownSlot, () => null);
  const [typing, setTyping] = useState(fieldHasFocus);
  const barRef = useRef<HTMLDivElement>(null);
  const points = t('mechanisms.qv.pointsLeft', '{left} of {pool} points left', { left: pool - used, pool });

  // No submit in a bar while a keyboard is up: hidden while any field on the page has focus.
  useEffect(() => {
    const check = () => setTyping(fieldHasFocus());
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', check);
    return () => {
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', check);
    };
  }, []);

  // The points line is what the page's status region says while hearts change (it keeps one
  // message per burst). Not on the first show.
  const said = useRef(used);
  useEffect(() => {
    if (said.current === used) return;
    said.current = used;
    pageStatus.say(points);
  }, [used, points]);

  // While the bar sticks to the bottom of the window, its height is --gloki-vote-bar: a
  // control reached by Tab stops above it (index.scss, 5.5.4) and a toast shows above it
  // (Toast.module.scss). Not while it rests at the ballot's end in a short window.
  const sticky = !target && !typing;
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!sticky || !bar) return undefined;
    const rootStyle = document.documentElement.style;
    const set = () => {
      const holder = bar.parentElement;
      if (holder && getComputedStyle(holder).position === 'sticky') {
        rootStyle.setProperty('--gloki-vote-bar', `${bar.offsetHeight}px`);
      } else {
        rootStyle.removeProperty('--gloki-vote-bar');
      }
    };
    set();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(set) : null;
    observer?.observe(bar);
    window.addEventListener('resize', set);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', set);
      rootStyle.removeProperty('--gloki-vote-bar');
    };
  }, [sticky]);

  const row = (
    <div className={clsx(styles.wrap, target ? styles.inSlot : styles.inPage, typing && !target && styles.hidden)} data-vote-bar="">
      <div className={styles.bar} ref={barRef}>
        <div className={styles.info}>
          <p className={styles.points}>{points}</p>
          <p className={styles.note}>{t('pathway.vote.barNote', 'Not secret. You cannot change it after.')}</p>
        </div>
        <Button
          variant="primary"
          size="lg"
          className={styles.send}
          onClick={onSend}
          loading={sending}
          disabled={!canSend}
          aria-describedby={describedBy}
        >
          {t('pathway.vote.send', 'Send my vote')}
        </Button>
      </div>
    </div>
  );

  return target ? createPortal(row, target) : row;
};

export default VoteBar;
