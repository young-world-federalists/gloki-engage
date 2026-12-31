import React, { useState } from 'react';
import { useT } from '../../i18n';
import styles from './Messages.module.scss';

/** How close to the limit the count appears. */
const COUNT_FROM = 100;

/**
 * How much of the limit is used, near it and past it. The field points at it
 * (`aria-describedby={id}`); a screen reader is told only when the limit is
 * passed, not at every letter.
 */
const CharCount: React.FC<{ id: string; length: number; max: number }> = ({ id, length, max }) => {
  const t = useT();
  const over = length > max;
  // The length when the limit was passed: the words said do not change while typing goes on.
  const [passed, setPassed] = useState<number | null>(null);
  if (over && passed === null) setPassed(length);
  if (!over && passed !== null) setPassed(null);
  const words = (n: number) => t('people.messages.count', '{n} of {max} characters', { n, max });
  return (
    <>
      {length > max - COUNT_FROM && (
        <span id={id} className={`${styles.meta} ${over ? styles.over : ''}`}>{words(length)}</span>
      )}
      <span className={styles.hidden} role="status">{passed === null ? '' : words(passed)}</span>
    </>
  );
};

export default CharCount;
