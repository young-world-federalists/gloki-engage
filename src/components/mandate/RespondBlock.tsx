// "What will you do with it?": the two answers to a result. Agreeing promises nothing; a pledge
// is a promise, so it stands apart, with what it means above its button.
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import type { UsePledges } from '../../hooks/usePledges';
import AgreeWithResult from './AgreeWithResult';
import PledgeSheet from './PledgeSheet';
import { RESPOND_ID } from './respondId';
import styles from './result.module.scss';

interface RespondBlockProps {
  issueId: string;
  communityId: string;
  pledges: UsePledges;
  /** The winning solution's steps, in its own order. */
  steps: readonly string[];
}

const RespondBlock: React.FC<RespondBlockProps> = ({ issueId, communityId, pledges, steps }) => {
  const { t } = useI18n();
  const [pledging, setPledging] = useState(false);
  // "Pledge to act" in the issue page's box leads here.
  const sentHere = useLocation().hash === `#${RESPOND_ID}`;
  useEffect(() => {
    if (!sentHere) return;
    const heading = document.getElementById(RESPOND_ID);
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  }, [sentHere]);
  return (
    <section className={`${styles.section} ${styles.screenOnly}`} aria-labelledby={RESPOND_ID}>
      <h2 id={RESPOND_ID} tabIndex={-1} className={styles.heading}>{t('council.r.respond.heading', 'What will you do with it?')}</h2>
      <AgreeWithResult issueId={issueId} communityId={communityId}>
        <div className={styles.apart}>
          <p className={styles.note}>
            {t('council.r.pledge.means', 'A pledge is a promise to do one part of this result, with short updates.')}
          </p>
          <Button onClick={() => setPledging(true)}>{t('council.r.pledge.button', 'Pledge to act')}</Button>
        </div>
      </AgreeWithResult>
      {/* Outside the gate: a gate that reads again must not close a form with words in it. */}
      <PledgeSheet
        open={pledging}
        onClose={() => setPledging(false)}
        issueId={issueId}
        steps={steps}
        starter={pledges.starter}
        starterIsMe={pledges.starterIsMe}
        membersOnly={pledges.membersOnly}
        onSend={pledges.send}
      />
    </section>
  );
};

export default RespondBlock;
