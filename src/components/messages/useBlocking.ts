import { useCallback } from 'react';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { useFailure } from '../../hooks/useFailure';
import { block, unblock } from '../../services/messages';

/** Block and Unblock, each asked first. `alertElement` goes on the page. */
export function useBlocking() {
  const t = useT();
  const fail = useFailure();
  const { showConfirm, alertElement } = useAlert();

  const askBlock = useCallback(
    async (peer: string, name: string): Promise<boolean> => {
      const yes = await showConfirm(
        t('people.messages.blockBody', 'You will not see their requests or messages. They are not told. They can still see your name and your public page, and what they send is still kept on a server.'),
        { title: t('people.messages.blockTitle', 'Block {name}?', { name }), confirmLabel: t('people.messages.block', 'Block'), destructive: true },
      );
      if (!yes) return false;
      try {
        await block(peer);
        return true;
      } catch (err) {
        fail('useBlocking', err, 'people.messages.blockFailed', 'They were not blocked. {detail}');
        return false;
      }
    },
    [showConfirm, t, fail],
  );

  const askUnblock = useCallback(
    async (peer: string, name: string): Promise<boolean> => {
      const yes = await showConfirm(
        t('people.messages.unblockBody', 'Messages they sent while blocked stay hidden.'),
        { title: t('people.messages.unblockTitle', 'Unblock {name}?', { name }), confirmLabel: t('people.messages.unblock', 'Unblock') },
      );
      if (!yes) return false;
      try {
        await unblock(peer);
        return true;
      } catch (err) {
        fail('useBlocking', err, 'people.messages.unblockFailed', 'They are still blocked. {detail}');
        return false;
      }
    },
    [showConfirm, t, fail],
  );

  return { askBlock, askUnblock, alertElement };
}
