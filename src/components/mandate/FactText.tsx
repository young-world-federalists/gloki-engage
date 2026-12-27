import React from 'react';
import { useI18n } from '../../i18n';
import { msgText } from '../../services/pathway/progressMessages';
import type { Msg } from '../../types/pathway';
import { splitLead } from '../../utils/leadText';
import styles from './result.module.scss';

const OPEN = '\u0001';
const CLOSE = '\u0002';

/**
 * One fact as a sentence, the part to look for in bold ink (DESIGN_SYSTEM.md, "Text on a screen"):
 * what stands between `{b}` and `{e}` in the reader's language, wherever that is in the sentence, or
 * else a short label before a colon.
 */
const FactText: React.FC<{ m: Msg }> = ({ m }) => {
  const { t, tn } = useI18n();
  const marked = m.params?.b !== undefined;
  const text = msgText(t, tn, marked ? { ...m, params: { ...m.params, b: OPEN, e: CLOSE } } : m);
  const [from, to] = [text.indexOf(OPEN), text.indexOf(CLOSE)];
  if (marked && from >= 0 && to > from) {
    return <>{text.slice(0, from)}<strong className={styles.fact}>{text.slice(from + 1, to)}</strong>{text.slice(to + 1)}</>;
  }
  const lead = splitLead(text);
  return lead ? <><strong className={styles.fact}>{lead[0]}</strong>{lead[1]}</> : <>{text}</>;
};

export default FactText;
