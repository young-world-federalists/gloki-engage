import React, { useState } from 'react';
import Banner from './Banner';
import { useT } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { SHORT_PATHS } from '../../utils/shortLink';

/**
 * The page was opened from a link that cannot be read: part of it was cut off on the way. Without
 * this line the person sees home, or the sign-in page, and the link seems to do nothing.
 * `kind`: what the link was for (main.tsx), or null. Signed in, the join page says it itself.
 */
const CutLinkNotice: React.FC<{ kind: keyof typeof SHORT_PATHS | null }> = ({ kind }) => {
  const t = useT();
  const signedIn = useAppSelector((s) => !!s.user.publicKey);
  const [closed, setClosed] = useState(false);
  if (!kind || closed || (kind === 'invite' && signedIn)) return null;
  return (
    <Banner
      tone="error"
      title={kind === 'invite'
        ? t('join.brokenLinkTitle', 'This invitation link is not complete')
        : t('join.cutLinkTitle', 'This link is not complete')}
      onDismiss={() => setClosed(true)}
      dismissLabel={t('common.dismiss', 'Dismiss')}
    >
      {kind === 'invite'
        ? t('join.brokenLinkBody', 'Part of the link may have been cut off. Ask the member to send it again.')
        : t('join.cutLinkBody', 'Part of it may have been cut off. Ask the person who sent it to send it again.')}
    </Banner>
  );
};

export default CutLinkNotice;
