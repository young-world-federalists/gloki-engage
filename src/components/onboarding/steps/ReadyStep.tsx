import React, { useState } from 'react';
import { Button, Card, CountryFlag, Badge, Banner, PersonFigure } from '../../shared';
import { useT } from '../../../i18n';
import { type DigitalAgent } from '../../identity/agent/digitalAgentStore';
import { initialsOf } from '../../../utils/initials';
import { getLanguageNative } from '../../../utils/languages';
import { SmartImage } from '../../shared/connectivity';
import { accountKindLabel } from '../accountKinds';
import AddToHomeScreen from '../../identity/AddToHomeScreen';
import { currentPlace } from '../../../utils/homeScreen';
import { isBeta } from '../../../appMode';
import styles from './steps.module.scss';

interface Props {
  agent: DigitalAgent | null;
  consented: boolean;
  onExplore: () => void;
  onViewAgent: () => void;
  onConsentNudge: () => void;
  /** In the beta, and for someone a vouch link brought here: asking for the vouch becomes the primary action. */
  onVerify?: () => void;
  /** The person came from an invitation: going back to it is the next step. Named by `joinName` when the invitation names its community. */
  onJoin?: () => void;
  joinName?: string;
  /** Where the profile save stands. The step says "saved" only when the node has it. */
  saveState: 'saving' | 'saved' | 'failed';
  /** Sends the profile again. Called inside the click, so the node's window may open. */
  onRetry: () => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}

const ReadyStep: React.FC<Props> = ({ agent, consented, onExplore, onViewAgent, onConsentNudge, onVerify, onJoin, joinName, saveState, onRetry, headingRef }) => {
  const t = useT();
  // On Android the end of the welcome steps offers the home screen icon (on an iPhone it came before signing in).
  const [place] = useState(currentPlace);
  const name = agent?.displayName?.trim();
  const saving = saveState === 'saving';
  const saved = saveState === 'saved';
  const failed = saveState === 'failed';
  const title = saving
    ? t('onboarding.ready.saving', 'Saving your profile…')
    : saved
      ? t('onboarding.ready.saved', 'Your profile is saved')
      : t('onboarding.ready.failedTitle', 'Your profile is not saved');
  return (
    <section className={styles.step} aria-busy={saving || undefined}>
      {/* You, not yet in. */}
      <div className={styles.readyIcon}>
        <PersonFigure state="notYet" size={28} />
      </div>
      <h1 className={styles.heading} tabIndex={-1} ref={headingRef}>
        {title}
      </h1>
      {/* The heading changes in place; this line tells a screen reader that it did. */}
      <p className={styles.srOnly} role="status">{title}</p>
      {failed && (
        <Banner tone="error">
          {t('onboarding.ready.failed', 'Your profile was not saved. Check your connection and try again.')}
        </Banner>
      )}
      <Card className={styles.recapCard}>
        <div className={styles.recapAvatar} aria-hidden>
          {agent?.photo ? (
            <SmartImage src={agent.photo} alt="" fallbackLabel={name || ''} size={56} rounded />
          ) : (
            <span>{initialsOf(name || '')}</span>
          )}
        </div>
        <div className={styles.recapInfo}>
          <span className={styles.recapName}>{name || t('onboarding.ready.anon', 'Your profile')}</span>
          <div className={styles.recapMeta}>
            {agent?.accountKind && (
              <Badge tone="info" size="sm">
                {accountKindLabel(t, agent.accountKind)}
              </Badge>
            )}
            {agent?.country && <CountryFlag code={agent.country} showName size="sm" />}
            {agent?.languages?.map((code) => (
              <Badge key={code} tone="neutral" size="sm">
                {getLanguageNative(code)}
              </Badge>
            ))}
          </div>
        </div>
      </Card>
      {saved && !consented && (
        <Banner
          tone="info"
          action={
            <Button size="sm" variant="secondary" onClick={onConsentNudge}>
              {t('onboarding.ready.review', 'Review')}
            </Button>
          }
        >
          {t('onboarding.ready.consentNudge', 'You skipped the community promises. Please read them when you can.')}
        </Banner>
      )}
      {/* S43 (critique): the unaided run ends on one named ask, not a wall of pathways. */}
      {onVerify && !onJoin && saved && (
        <p className={styles.lead}>
          {t('beta.ready.next', 'Next: people who know you vouch for you. Start by asking one.')}
        </p>
      )}
      <div className={styles.actions}>
        {failed && (
          <Button fullWidth size="lg" onClick={onRetry}>
            {t('common.retry', 'Try again')}
          </Button>
        )}
        {onJoin ? (
          <>
            {/* The member list shows members by name, so joining waits for the save. */}
            <Button fullWidth size="lg" variant={failed ? 'secondary' : 'primary'} onClick={onJoin} disabled={!saved}>
              {joinName
                ? t('onboarding.ready.joinNamed', 'Continue to {name}', { name: joinName })
                : t('onboarding.ready.join', 'Continue to the community')}
            </Button>
            <Button variant="secondary" fullWidth onClick={onViewAgent} disabled={!saved}>
              {t('onboarding.cta.viewAgent', 'View my profile')}
            </Button>
          </>
        ) : onVerify ? (
          <>
            {/* The person asked must see a name, so asking waits for the save. */}
            <Button fullWidth size="lg" variant={failed ? 'secondary' : 'primary'} onClick={onVerify} disabled={!saved}>
              {t('beta.ready.ask', 'Ask someone who knows you')}
            </Button>
            <Button variant="secondary" fullWidth onClick={onExplore} disabled={saving}>
              {isBeta ? t('beta.forum.open', 'Open the forum') : t('onboarding.cta.explore', 'Explore Gloki')}
            </Button>
          </>
        ) : (
          <>
            <Button fullWidth size="lg" variant={failed ? 'secondary' : 'primary'} onClick={onExplore} disabled={saving}>
              {t('onboarding.cta.explore', 'Explore Gloki')}
            </Button>
            <Button variant="secondary" fullWidth onClick={onViewAgent} disabled={!saved}>
              {t('onboarding.cta.viewAgent', 'View my profile')}
            </Button>
          </>
        )}
      </div>
      {saved && <AddToHomeScreen place={place} />}
    </section>
  );
};

export default ReadyStep;
