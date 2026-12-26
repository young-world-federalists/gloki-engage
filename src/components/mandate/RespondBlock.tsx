// "What will you do with it?": the two answers to a result. Agreeing promises nothing; a pledge
// is a promise, so it stands apart, with what it means above its button. Sharing and printing follow.
import React, { useState } from 'react';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import type { UsePledges } from '../../hooks/usePledges';
import AgreeWithResult from './AgreeWithResult';
import PledgeSheet from './PledgeSheet';
import styles from './result.module.scss';

interface RespondBlockProps {
  issueId: string;
  communityId: string;
  pledges: UsePledges;
  /** The winning solution's steps, in its own order. */
  steps: readonly string[];
  /** Sharing and printing (MandateCard). */
  children?: React.ReactNode;
}

const RespondBlock: React.FC<RespondBlockProps> = ({ issueId, communityId, pledges, steps, children }) => {
  const { t } = useI18n();
  const [pledging, setPledging] = useState(false);
  return (
    <section className={`${styles.section} ${styles.screenOnly}`} aria-labelledby="result-respond">
      <h2 id="result-respond" className={styles.heading}>{t('council.r.respond.heading', 'What will you do with it?')}</h2>
      <AgreeWithResult issueId={issueId} communityId={communityId}>
        <div className={styles.apart}>
          <p className={styles.note}>
            {t('council.r.pledge.means', 'A pledge is a promise to do one part of this result. You give short updates on it, and you can move the date, pause it or end it.')}
          </p>
          <Button onClick={() => setPledging(true)}>{t('council.r.pledge.button', 'Pledge to act')}</Button>
        </div>
      </AgreeWithResult>
      {children && <div className={styles.act}>{children}</div>}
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
