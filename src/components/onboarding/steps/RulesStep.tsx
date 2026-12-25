import React from 'react';
import { Link } from 'react-router-dom';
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
 * ballot boxes, since 2026-12-14). There is no privacy notice to link to yet; it
 * links to "What Gloki keeps", which says so. The foot says who is behind Gloki. The single primary
 * action records consent. The beta build does not show it.
 */
const RulesStep: React.FC<Props> = ({ onAgree, onBack, headingRef }) => {
  const t = useT();
  const rules = [
    { icon: <MessagesSquare aria-hidden />, text: t('onboarding.rules.discuss', 'We discuss before we vote.') },
    { icon: <Scale aria-hidden />, text: t('onboarding.rules.equal', "Everyone gets the same say, and nobody can buy more. One person, one vote is what we are working toward.") },
    { icon: <HeartHandshake aria-hidden />, text: t('onboarding.rules.kind', 'Disagree kindly. Question ideas, not people.') },
    { icon: <Lock aria-hidden />, text: t('council.c.rules.data', "You decide what you share. What you share is kept on your node and on the nodes of your community's members, and the people who run them can read it.") },
  ];
  const collected = [
    t('council.c.collect.key', 'A number that identifies your account'),
    t('onboarding.consent.collect.profile', 'Your profile: display name, photo, country, language'),
    t('onboarding.consent.collect.votes', "What you post, and how you vote. If a vote is not secret, anyone who can read the issue can see yours. In a secret vote your ballot carries no name"),
    // Said only of a build that has the boxes: the pair by name, or boxes that take ballots directly.
    ...(sealedBoxCount() >= 2
      ? [t('council.c.collect.boxes', 'Secret votes pass through two ballot boxes, one run by Eston McKeague and one by Ouri Poupko. One box sees the internet address a ballot comes from, the other sees the ballot. Together the two keepers could match a ballot to an address. One alone could do so for a ballot sent in the last ten minutes of voting.')]
      : ballotBoxesNamed()
        ? [t('onboarding.consent.collect.boxesDirect', 'Secret votes pass through a ballot box. Whoever runs it may be able to tell who sent which ballot')]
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
        <p>{t('beta.node.know.read', 'Whoever runs your node can read what you store on it. It is not encrypted yet.')}</p>
      </div>

      <h2 className={styles.subheading}>{t('onboarding.consent.collectTitle', 'What we collect')}</h2>
      <ul className={styles.collectList}>
        {collected.map((c, i) => <li key={i}>{c}</li>)}
      </ul>
      <p className={styles.consentNote}>
        {t('council.c.consent.early', 'This is an early version. What you share is kept on the nodes your community runs on. The people who run them can read it.')}
      </p>
      {/* A new tab: this guide keeps its place in memory only, and would start over. */}
      <p className={styles.consentNote}>
        <Link className={styles.keepsLink} to="/identity/keeps" target="_blank">{t('council.c.keeps.title', 'What Gloki keeps')}</Link>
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
