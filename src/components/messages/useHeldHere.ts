import { useEffect, useState } from 'react';
import { onChange, showCode } from '../../services/messages';
import type { MessagesStatus } from '../../services/messages/types';

/**
 * Whether this browser still holds messages though it does not read new ones:
 * they were turned off, or another device has them now. Asked of this
 * browser's own store alone; the key is there as long as the messages are.
 */
export function useHeldHere(status: MessagesStatus): boolean {
  const [held, setHeld] = useState(false);
  const ask = status === 'off' || status === 'needs-code' || status === 'elsewhere';
  useEffect(() => {
    if (!ask) return undefined;
    let cancelled = false;
    const load = () => {
      showCode().then(() => true, () => false).then((is) => { if (!cancelled) setHeld(is); });
    };
    load();
    const off = onChange(load);
    return () => {
      cancelled = true;
      off();
    };
  }, [ask]);
  return ask && held;
}
