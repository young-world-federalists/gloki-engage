import React, { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { Banner, Button, useToast } from '../../shared';
import { useT } from '../../../i18n';
import styles from './Join.module.scss';

/** Copies a text that is not worth reading, such as a long link. The text shows only when the browser refuses to copy. */
const CopyButton: React.FC<{ text: string; children: React.ReactNode }> = ({ text, children }) => {
  const t = useT();
  const toast = useToast();
  const block = useRef<HTMLDivElement>(null);
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    if (!refused || !block.current) return;
    block.current.focus();
    window.getSelection()?.selectAllChildren(block.current);
  }, [refused]);

  const copy = async () => {
    setRefused(false);
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: t('pilot.shared.copy.done', 'Copied'), tone: 'success' });
    } catch {
      setRefused(true);
    }
  };

  return (
    <div className={styles.copy}>
      <Button variant="secondary" fullWidth leftIcon={<Copy size={16} />} onClick={() => void copy()}>{children}</Button>
      {refused && (
        <>
          <Banner tone="warning">
            {t('pilot.shared.copy.refused', 'Your browser did not allow copying. The text is selected, so you can copy it yourself.')}
          </Banner>
          <div ref={block} className={styles.copyText} role="group" aria-label={typeof children === 'string' ? children : undefined} tabIndex={0} dir="auto">{text}</div>
        </>
      )}
    </div>
  );
};

export default CopyButton;
