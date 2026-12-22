import React from 'react';
import { Button, LoadingState, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { useDemoMode } from '../../../hooks/useDemoMode';
import type { VerificationCtx } from '../../../services/verification';
import AskByLink from './AskByLink';
import NeedProfileCard from './NeedProfileCard';
import { useProfileState } from './useProfileState';
import styles from './VerificationHub.module.scss';

interface HowToGetVouchedProps {
  ctx: VerificationCtx | null;
  /** Agents the person has already asked, or who vouched for them. */
  asked: string[];
  /** Called after a request, sent or failed, so the page reads the contract again. */
  onAsked: () => Promise<void>;
}

/**
 * What vouching means and what is planned, as two quiet lines. Inside the
 * how-to card, and on its own where a page lists the people to ask instead.
 */
export const VouchingNotes: React.FC = () => {
  const t = useT();
  const isDemo = useDemoMode();
  return (
    <>
      <p className={styles.note}>
        {t('verification.noMoney', 'Vouching only says: I know this person and they are real. There is no money and no debt.')}
      </p>
      {/* The demo walk-through still offers the planned routes (PathwayCards), so it does not call them planned. */}
      {!isDemo && (
        <p className={styles.note}>
          {t('verification.planned', 'Video calls and invitations are planned. For now, people vouch by link.')}
        </p>
      )}
    </>
  );
};

/**
 * The one way to get vouched for that works today, as three steps and the field
 * to do it: think of someone, get their link, they decide. Also a message the
 * person can copy and send, and what vouching does and does not mean. Video
 * calls and invitations are named as planned, not offered.
 */
const HowToGetVouched: React.FC<HowToGetVouchedProps> = ({ ctx, asked, onAsked }) => {
  const t = useT();
  const toast = useToast();
  const profile = useProfileState();
  const steps = [
    t('verification.how.1', 'Think of someone you know who is already verified on Gloki.'),
    t('verification.how.2', 'Ask them to send you their Gloki link. Open it, or paste it below.'),
    t('verification.how.3', 'They see your name and decide. You will see the result on this page.'),
  ];
  const message = t(
    'verification.how.message',
    'Hello. I am joining Gloki and I need someone who knows me to vouch that I am a real person. There is no money and no debt. If you are verified on Gloki, could you send me your link? You find it in the menu under "Get verified".',
  );

  // The person asked sees a name, so a profile comes before the ask field.
  // While the node has not answered, show neither: never the field by mistake.
  if (profile === 'checking') return <LoadingState variant="inline" label={t('verification.loading', 'Checking who has vouched for you…')} />;
  if (profile === 'none') return <NeedProfileCard />;

  return (
    <section className={styles.howCard} aria-labelledby="verification-how-title">
      <h2 id="verification-how-title" className={styles.cardTitle}>
        {t('verification.how.title', 'How to get vouched for')}
      </h2>
      <ol className={styles.howSteps}>
        {steps.map((text, i) => (
          <li key={i} className={styles.howStep}>
            <span className={styles.howNumber} aria-hidden>
              {i + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>

      <AskByLink ctx={ctx} asked={asked} onAsked={onAsked} />

      <div className={styles.howCopy}>
        <Button
          variant="secondary"
          onClick={() => {
            // Where the browser will not copy, nothing is claimed.
            void navigator.clipboard?.writeText(message).then(
              () => toast.show({ tone: 'success', message: t('join.askIn.copied', 'Copied') }),
              () => undefined,
            );
          }}
        >
          {t('verification.how.copy', 'Copy a message to send')}
        </Button>
      </div>

      <VouchingNotes />
    </section>
  );
};

export default HowToGetVouched;
