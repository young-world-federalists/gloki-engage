import React from 'react';
import { Button } from '../../shared';
import { MessagesSquare, Scale, HeartHandshake, Lock } from 'lucide-react';
import { useT } from '../../../i18n';
import ProvenanceLine from '../../identity/ProvenanceLine';
import styles from './steps.module.scss';

interface Props {
  onAgree: () => void;
  onBack: () => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}

/**
 * Consent step (S11 P2). No longer skippable — core consent is required. Beyond
 * the four community promises it names what we collect (also who runs the
 * ballot boxes, since 2026-12-14). There is no privacy notice to link to yet, so
 * it links to none; the foot says who is behind the pilot. The single primary
 * action records consent. The beta build does not show it.
 */
const RulesStep: React.FC<Props> = ({ onAgree, onBack, headingRef }) => {
  const t = useT();
  const rules = [
    { icon: <MessagesSquare aria-hidden />, text: t('onboarding.rules.discuss', 'We discuss before we vote.') },
    { icon: <Scale aria-hidden />, text: t('onboarding.rules.equal', "One person, one voice — everyone gets the same say, and no one can buy more. When you vote, you spread that equal say across the issues you care about.") },
    { icon: <HeartHandshake aria-hidden />, text: t('onboarding.rules.kind', 'Disagree kindly — challenge ideas, not people.') },
    { icon: <Lock aria-hidden />, text: t('onboarding.rules.data', 'Your data stays yours.') },
  ];
  const collected = [
    t('onboarding.consent.collect.key', 'Your public key — the identifier for your account'),
    t('onboarding.consent.collect.profile', 'Your profile: display name, photo, country, language'),
    t('onboarding.consent.collect.votes', "What you post, and how you vote: your community sees it in an open vote, no one sees it in a secret vote"),
    t('onboarding.consent.collect.boxes', "Secret votes pass through two ballot boxes, one run by Eston McKeague and one by Ouri Poupko. Neither can tell alone who cast which ballot; the two together could"),
    t('onboarding.consent.collect.server', 'The server address your community runs on'),
  ];
  return (
    <section className={styles.step}>
      <h1 className={styles.heading} tabIndex={-1} ref={headingRef}>
        {t('onboarding.rules.title', 'How we work together')}
      </h1>
      <p className={styles.lead}>{t('onboarding.rules.lead', 'Four simple promises everyone here makes.')}</p>
      <ul className={styles.ruleList}>
        {rules.map((rule, i) => (
          <li key={i} className={styles.rule}>
            <span className={styles.ruleIcon}>{rule.icon}</span>
            <span>{rule.text}</span>
          </li>
        ))}
      </ul>

      {/* Beside the promises, what is true of the software today. */}
      <div className={styles.know}>
        <p>{t('beta.node.know.read', 'This is a test version. Whoever runs your node can read what you store on it. Nothing is encrypted yet.')}</p>
      </div>

      <h2 className={styles.subheading}>{t('onboarding.consent.collectTitle', 'What we collect')}</h2>
      <ul className={styles.collectList}>
        {collected.map((c, i) => <li key={i}>{c}</li>)}
      </ul>
      <p className={styles.consentNote}>
        {t('onboarding.consent.pilotNote', 'This is an early pilot. What you share is kept on the servers your community runs on.')}
      </p>

      <div className={styles.actions}>
        <Button fullWidth size="lg" onClick={onAgree}>
          {t('onboarding.consent.agree', 'I understand and agree')}
        </Button>
        <div className={styles.secondaryActions}>
          <Button variant="ghost" onClick={onBack}>
            {t('common.back', 'Back')}
          </Button>
        </div>
      </div>

      <ProvenanceLine compact />
    </section>
  );
};

export default RulesStep;
