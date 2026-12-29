import React, { useState } from 'react';
import { ChartNoAxesColumn, PenLine, Smartphone, Vote } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { PaperInfo, WhatIs, whenText } from '../shared';
import { useI18n } from '../../../i18n';
import { inAppBrowser, type Invite } from '../../../services/pilot';
import { creditLine, standingOf } from '../result/site';
import CopyButton from './CopyButton';
import HomeScreenFirst from '../../identity/HomeScreenFirst';
import AddToHomeScreen from '../../identity/AddToHomeScreen';
import { currentPlace, signedInHereBefore, staysInBrowser } from '../../../utils/homeScreen';
import styles from './Join.module.scss';

/** Whether a date of the invite is behind us; false when the invite gives none. */
const isPast = (iso: string, now: number) => iso !== '' && Date.parse(iso) <= now;

/**
 * What an invited person sees before anything else, signed in or not.
 * Everything here comes from the link, so it is the inviter's word: nothing
 * has been read from the network. Only the tap on the button goes on.
 * `personal`: the link has a key, so nobody has to let this person in.
 * `link`: the invite with that key, to copy and nothing else (services/pilot/invite.ts).
 */
const InviteWelcome: React.FC<{ invite: Invite; link: string; personal: boolean; member?: boolean; onContinue: () => void }> = ({ invite, link, personal, member, onContinue }) => {
  const { t, locale } = useI18n();
  const [now] = useState(() => Date.now());
  const inApp = inAppBrowser(navigator.userAgent, window.matchMedia('(display-mode: standalone)').matches) !== null;
  // Gloki on the home screen (26 Dec 2026): on an iPhone the icon keeps its own ballot paper, so it
  // comes before joining; on Android it shares the browser's, so it is only offered.
  // Not to someone who had an account in this browser: their ballot paper is here.
  const [place] = useState(currentPlace);
  const [homeFirst, setHomeFirst] = useState(() => !member && !staysInBrowser() && !signedInHereBefore());
  // As the link has them: an organizer can move the dates after it was made, so the notices say no more than that.
  const ended = isPast(invite.voteCloses, now);
  const late = !ended && isPast(invite.joinBy, now);
  // Anyone can write a link that names any server, so this site's own line on who runs the round
  // is printed only for an organizer on its list, as on the public result.
  const credit = creditLine(standingOf({ server: invite.server, agent: invite.agent, record: '' }, false));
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
          <CopyButton text={link}>{t('pilot.join.inApp.copy', 'Copy link')}</CopyButton>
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
        <p className={`${styles.small} ${styles.behind}`}>
          {t('pilot.join.who', 'This is a pilot of Gloki by the Global Democracy Initiative, a volunteer project hosted by Young World Federalists.')}
          {!ended && ` ${t('pilot.join.what', 'As a co-author, you write or co-sign drafts, then vote on which one to choose.')}`}
        </p>
        {credit && <p className={styles.small}>{credit}</p>}
      </header>

      {ended && (
        <Banner tone="warning" title={t('pilot.join.ended.title', 'The voting date in this link has passed')}>
          {t('pilot.join.ended.body', 'When the link was made, voting was to close {when}. The organizer may have moved the date since. Go on and join, or ask the person who invited you. If voting is over, they can send you the link to the result.', { when: whenText(invite.voteCloses, locale) })}
        </Banner>
      )}
      {late && (
        <Banner tone="warning" title={t('pilot.join.late.title', 'The joining date in this link has passed')}>
          {t('pilot.join.late.body', 'When the link was made, joining was to end {when}. The organizer may have moved the date since. Go on and join, or ask the person who invited you. Once voting has opened, people who join cannot vote.', { when: whenText(invite.joinBy, locale) })}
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

      {!ended && (
        <div className={styles.questions}>
          <WhatIs question={t('council.f.invite.who', 'Who sees my vote?')}>
            <p>{t('council.f.invite.whoAnswer', 'Ballots stay sealed until voting closes. After that the counts are public and a ballot carries no name. Your ballots pass through two ballot boxes; the two keepers together could match a ballot to an internet address. One alone could do so for a ballot sent in the last ten minutes of voting.')}</p>
          </WhatIs>
          {!late && !member && (
            <WhatIs question={t('council.f.invite.next', 'What comes next?')}>
              <p>
                {personal
                  ? t('council.f.invite.nextIn', 'You sign in with a passkey, give a name and a country, and join.')
                  : t('council.f.invite.nextAsk', 'You sign in with a passkey, give a name and a country, and ask to join. A member lets you in.')}{' '}
                {invite.joinBy && invite.voteCloses
                  ? t('council.f.invite.nextThen', 'Until {joinBy} members write draft resolutions and co-sign them. Then everyone votes with two ballots until {voteCloses}. The result is published after that.', { joinBy: whenText(invite.joinBy, locale), voteCloses: whenText(invite.voteCloses, locale) })
                  : t('council.f.invite.nextThenUndated', 'Members write draft resolutions and co-sign them. Then everyone votes with two ballots. The result is published after that.')}
              </p>
            </WhatIs>
          )}
          <p className={styles.small}>
            <span className={styles.kept}>{t('council.f.invite.kept', 'What is kept')}</span>
            <br />
            {t('council.f.invite.keptAnswer', 'Your name and country, what you write and which drafts you co-sign are kept with the round and members can read them. What you post there cannot be deleted, and drafts on the ballot are published with the result. How you are named on the published result is your choice at the end.')}
          </p>
        </div>
      )}

      {!ended && homeFirst && (
        <HomeScreenFirst place={place} link={link} onStay={() => setHomeFirst(false)} />
      )}
      {!ended && <AddToHomeScreen place={place} />}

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
        <p className={styles.small}>
          {t('pilot.join.host', 'This round is kept on {host}.', { host: new URL(invite.server).host })}
        </p>
        <Button fullWidth size="lg" variant={inApp || ended || late ? 'secondary' : 'primary'} onClick={onContinue}>
          {member
            ? t('pilot.join.arrived.go', 'Go to the round')
            : ended
            ? t('pilot.shared.inviteContinue', 'Continue')
            : inApp ? t('pilot.join.goAnyway', 'Join here anyway') : t('pilot.join.go', 'Join the round')}
        </Button>
      </div>
    </div>
  );
};

export default InviteWelcome;
