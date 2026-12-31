import { useCallback, useState } from 'react';
import { useT } from '../../i18n';
import { failureText, reportError } from '../../services/errorText';

/**
 * useFailure for a full screen sheet, which covers a toast: `failure` is the
 * sentence to show in the sheet itself, until the next try clears it.
 */
export function useSheetFailure() {
  const t = useT();
  const [failure, setFailure] = useState('');
  const fail = useCallback(
    (tag: string, err: unknown, key: string, sentence: string) => {
      reportError(tag, err);
      setFailure(failureText(err, t, (detail) => t(key, sentence, { detail })));
    },
    [t],
  );
  const clear = useCallback(() => setFailure(''), []);
  return { failure, fail, clear };
}
