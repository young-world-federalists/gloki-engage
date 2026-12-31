import { useCallback } from 'react';
import { useT } from '../i18n';
import { useToast } from '../components/shared/useToast';
import { failureText, reportError } from '../services/errorText';

/**
 * What a button press does when it fails and the screen has no error slot of
 * its own: the exception goes to the console, and a toast says what did not
 * happen, in the reader's language (services/errorText.ts). The caller keeps
 * what the person typed or chose and leaves the same button enabled, which is
 * the retry.
 *
 *   const fail = useFailure();
 *   ...catch (err) { fail('ChatTopic', err, 'chat.sendFailed', 'Your message was not sent. {detail}'); }
 *
 * `{detail}` in the sentence is filled with one plain sentence about the cause. Where nobody
 * knows whether it went through, that sentence stands alone (failureText).
 */
export function useFailure(): (tag: string, err: unknown, key: string, sentence: string) => void {
  const t = useT();
  const toast = useToast();
  return useCallback(
    (tag, err, key, sentence) => {
      reportError(tag, err);
      toast.show({ tone: 'error', message: failureText(err, t, (detail) => t(key, sentence, { detail })) });
    },
    [t, toast],
  );
}
