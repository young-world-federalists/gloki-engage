import React from 'react';
import { Button } from '../../shared';
import { MessagesSquare, Scale, HeartHandshake, Lock } from 'lucide-react';
import { useT } from '../../../i18n';
import ProvenanceLine from '../../identity/ProvenanceLine';
import styles from './steps.module.scss';
import { ballotBoxesNamed, sealedBoxCount } from '../../../utils/secretDisclosure';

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
    { icon: <Scale aria-hidden />, text: t('onboarding.rules.equal', "Everyone gets the same say, and nobody can buy more. One person, one vote is what we are working toward.") },
    { icon: <HeartHandshake aria-hidden />, text: t('onboarding.rules.kind', 'Disagree kindly. Question ideas, not people.') },
    { icon: <Lock aria-hidden />, text: t('onboarding.rules.data', 'You decide what you share. What you share is kept on the servers your community runs on.') },
  ];
  const collected = [
    t('onboarding.consent.collect.key', 'Your network ID, which identifies your account'),
    t('onboarding.consent.collect.profile', 'Your profile: display name, photo, country, language'),
    t('onboarding.consent.collect.votes', "What you post, and how you vote. If a vote is not secret, anyone who can read the issue can see yours. In a secret vote your ballot carries no name"),
    // Said only of a build that has the boxes: the pair by name, or boxes that take ballots directly.
    ...(sealedBoxCount() >= 2
      ? [t('onboarding.consent.collect.boxes', "Secret votes pass through two ballot boxes, one run by Eston McKeague and one by Ouri Poupko. Neither can tell alone who cast which ballot; the two together could")]
      : ballotBoxesNamed()
        ? [t('onboarding.consent.collect.boxesDirect', 'Secret votes pass through a ballot box. Whoever runs it may be able to tell who cast which ballot')]
        : []),
    t('onboarding.consent.collect.server', 'The address of the node your community runs on'),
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
        <p>{t('beta.node.know.read', 'Whoever runs your node can read what you store on it. Nothing is encrypted yet.')}</p>
      </div>

      <h2 className={styles.subheading}>{t('onboarding.consent.collectTitle', 'What we collect')}</h2>
      <ul className={styles.collectList}>
        {collected.map((c, i) => <li key={i}>{c}</li>)}
      </ul>
      <p className={styles.consentNote}>
        {t('onboarding.consent.pilotNote', 'This is an early pilot. What you share is kept on the nodes your community runs on. The people who run them can read it.')}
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
