import React, { useEffect, useRef } from 'react';
import { useT } from '../../i18n';
import { pageStatus } from '../../services/liveSync';
import styles from './NewItemsPill.module.scss';

export interface NewItemsPillProps {
  /** The list the new items belong to. */
  kind: 'causes' | 'solutions';
  /** Other people's new items waiting (useHeldBack's `pending`). Nothing shows at 0. */
  count: number;
  /** Shows them: call useHeldBack's `showAll`, then move focus to the item it returns. */
  onShow: () => void;
}

/**
 * "New causes: 2 · Show": other people's new items wait behind it, so the list
 * does not move under the reader (hooks/useHeldBack.ts). Sits in the flow above
 * the list's first item, never over an action bar. A rise in the count is said
 * once through the page's status region (LiveStatusRegion), never by the pill
 * itself.
 */
const NewItemsPill: React.FC<NewItemsPillProps> = ({ kind, count, onShow }) => {
  const t = useT();
  const label = kind === 'causes'
    ? t('pathway.live.newCauses', 'New causes: {n}', { n: count })
    : t('pathway.live.newSolutions', 'New solutions: {n}', { n: count });

  const said = useRef(0);
  useEffect(() => {
    if (count > said.current) pageStatus.say(label);
    said.current = count;
  }, [count, label]);

  if (count <= 0) return null;
  return (
    <button type="button" className={styles.pill} onClick={onShow}>
      <span>{label}</span>
      <span aria-hidden="true">·</span>
      <span>{t('pathway.live.show', 'Show')}</span>
    </button>
  );
};

export default NewItemsPill;
