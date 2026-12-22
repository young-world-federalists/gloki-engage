import React, { useState } from 'react';
import { ChartNoAxesColumn, PenLine, Smartphone, Vote } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { CopyBox, PaperInfo, whenText } from '../shared';
import { useI18n } from '../../../i18n';
import { inAppBrowser, type Invite } from '../../../services/pilot';
import styles from './Join.module.scss';

/** Whether a date of the invite is behind us; false when the invite gives none. */
const isPast = (iso: string, now: number) => iso !== '' && Date.parse(iso) <= now;

/**
 * What an invited person sees before signing in. Everything here comes from
 * the link, so it is the inviter's word: nothing has been read from the network.
 */
const InviteWelcome: React.FC<{ invite: Invite; onContinue: () => void }> = ({ invite, onContinue }) => {
  const { t, locale } = useI18n();
  const [now] = useState(() => Date.now());
  const inApp = inAppBrowser(navigator.userAgent, window.matchMedia('(display-mode: standalone)').matches) !== null;
  const ended = isPast(invite.voteCloses, now);
  const late = !ended && isPast(invite.joinBy, now);
  const { inviterName: name, communityName: community, roundTitle: question } = invite;

  const steps = [
    {
      icon: <PenLine size={20} aria-hidden />,
      title: t('pilot.join.step.write', 'Write a draft, or co-sign one'),
      when: invite.joinBy && t('pilot.join.step.writeBy', 'Join and write by {when}', { when: whenText(invite.joinBy, locale) }),
    },
    {
      icon: <Vote size={20} aria-hidden />,
      title: t('pilot.join.step.vote', 'Vote on the drafts'),
      when: invite.voteCloses && t('pilot.join.step.voteBy', 'Voting closes {when}', { when: whenText(invite.voteCloses, locale) }),
    },
    {
      icon: <ChartNoAxesColumn size={20} aria-hidden />,
      title: t('pilot.join.step.result', 'See the result together'),
      when: t('pilot.join.step.resultAt', 'It opens when voting closes'),
    },
  ];

  return (
    <div className={styles.page}>
      {inApp && (
        <Banner tone="info" title={t('pilot.join.inApp.title', 'Open this page in Chrome or Safari')}>
          <p className={styles.notice}>
            {t('pilot.join.inApp.body', 'You are inside a chat app’s own browser, where signing in with a passkey often fails. Copy the link, then paste it in Chrome or Safari.')}
          </p>
          <CopyBox className={styles.shortLink} text={window.location.href} label={t('pilot.join.inApp.link', 'Your invite link')} />
        </Banner>
      )}

      <header className={styles.head}>
        <h1 className={styles.title}>
          {name
            ? t('pilot.join.title', '{name} invites you', { name })
            : t('pilot.join.titleUnnamed', 'You are invited')}
        </h1>
        <p className={styles.lead}>
          {!question
            ? t('pilot.join.leadNoQuestion', 'to write and choose a resolution together.')
            : community
              ? t('pilot.join.lead', 'to decide this with {community}:', { community })
              : t('pilot.join.leadUnnamed', 'to decide this together:')}
        </p>
        {question && <p className={styles.question} dir="auto">{question}</p>}
      </header>

      {ended && (
        <Banner tone="warning" title={t('pilot.join.ended.title', 'Voting in this round has closed')}>
          {t('pilot.join.ended.body', 'Ask the person who invited you for the link to the result.')}
        </Banner>
      )}
      {late && (
        <Banner tone="warning" title={t('pilot.join.late.title', 'The time to join has passed')}>
          {t('pilot.join.late.body', 'People who join now cannot vote in this round. Ask the person who invited you before you go on.')}
        </Banner>
      )}

      {!ended && (
        <ol className={styles.steps}>
          {steps.map((s) => (
            <li key={s.title} className={styles.step}>
              <span className={styles.stepIcon}>{s.icon}</span>
              <span className={styles.stepWords}>
                <span className={styles.stepTitle}>{s.title}</span>
                {s.when && <span className={styles.stepWhen}>{s.when}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className={styles.go}>
        {!ended && (
          <div className={styles.device}>
            <Smartphone size={20} aria-hidden className={styles.deviceIcon} />
            <div>
              <span>{t('pilot.join.device', 'You will vote from this device and this browser, so join with the one you will use.')}</span>
              <PaperInfo question={t('pilot.join.device.why', 'Why this device?')} />
            </div>
          </div>
        )}
        <Button fullWidth size="lg" variant={inApp || ended || late ? 'secondary' : 'primary'} onClick={onContinue}>
          {ended
            ? t('pilot.shared.inviteContinue', 'Continue')
            : inApp ? t('pilot.join.goAnyway', 'Join here anyway') : t('pilot.join.go', 'Join the round')}
        </Button>
      </div>
    </div>
  );
};

export default InviteWelcome;
