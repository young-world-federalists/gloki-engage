import React, { useState } from 'react';
import { useDemoMode, withDemo } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { PERSONAL_INVITE_HOURS, invite, makePersonalInvite, paths, rules, type Member } from '../../../services/pilot';
import { voteNow } from '../../../services/pathway/voteClock';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Banner, Button } from '../../shared';
import { CopyBox, LoadState, Section, errorText, isUnsure, whenText, type Loaded } from '../shared';
import Fold from './Fold';
import { usePassed } from './usePassed';
import styles from './organize.module.scss';

/** The invite link, in the name of the member who sends it, and a link for one person. For every member. */
const InvitePeople: React.FC<{ members: Loaded<Member[]> }> = ({ members }) => {
  const { t, locale } = useI18n();
  const { ref, round, isOrganizer } = useRound();
  const demo = useDemoMode();
  const me = useAppSelector((s) => s.user.publicKey);
  const profileName = useAppSelector((s) => s.user.digitalAgentProfile?.displayName);
  const myName = members.data?.find((m) => rules.sameAgent(m.agent, me))?.name || profileName || '';
  const joinBy = whenText(round.settings.joinBy, locale);
  const ended = usePassed(Date.parse(round.settings.joinBy));
  const open = !round.ballot && !ended;

  // An invite to the sample round would only open an error: its link opens the sample itself.
  const link = demo ? paths.absoluteLink(withDemo(paths.roundPath(ref)), window.location.origin, import.meta.env.BASE_URL) : invite.makeInviteLink({
    server: ref.server, agent: ref.agent, community: ref.community, round: ref.round,
    communityName: round.communityName, roundTitle: round.title, inviterName: myName,
    joinBy: round.settings.joinBy, voteCloses: round.settings.voteCloses,
  }, window.location.origin, import.meta.env.BASE_URL);

  const message = myName
    ? t('council.f.invite.shared', '{by} invites you to "{title}", a round on Gloki. Open the link on the phone you will vote from and ask to join by {joinBy}.', { by: myName, title: round.title, joinBy })
    : t('council.f.invite.sharedUnnamed', 'You are invited to "{title}", a round on Gloki. Open the link on the phone you will vote from and ask to join by {joinBy}.', { title: round.title, joinBy });
  // Once joining has ended the message would name a date that is gone: the link alone is left.
  const box = (
    <CopyBox
      text={open ? `${message}\n${link}` : link}
      label={open ? t('council.f.invite.sharedLabel', 'Message with your invite link') : t('pilot.organize.invite.link', 'Your invite link')}
      shareTitle={round.title}
    />
  );
  // The link carries the sender's name, so it waits for it.
  const waiting = !members.data && members.error === undefined && !profileName;

  return (
    <Section title={t('pilot.organize.invite.title', 'Invite people')}>
      {round.ballot ? (
        <Banner tone="warning">{t('pilot.organize.invite.voting', 'Voting has opened. A person who joins now can read the round but cannot vote in it.')}</Banner>
      ) : ended ? (
        <Banner tone="warning">
          {isOrganizer
            ? t('pilot.organize.invite.endedOwn', 'Joining ended on {when}. To invite more people, first choose a later end under Dates and rules.', { when: joinBy })
            : t('pilot.organize.invite.ended', 'Joining ended on {when}. Ask the organizer before you invite anyone else.', { when: joinBy })}
        </Banner>
      ) : (
        <p className={styles.text}>{t('pilot.organize.invite.until', 'Send this link to people you know. They can join until {when}.', { when: joinBy })}</p>
      )}
      {waiting ? <LoadState state={members} />
        : round.ballot ? <Fold title={t('pilot.organize.invite.show', 'Show the link anyway')}>{box}</Fold>
          : box}
      {!round.ballot && (
        <p className={styles.note}>
          {t('pilot.organize.invite.what', 'They open it on the phone they will vote from, sign in, give a name and a country, and send you a request. You let them in here.')}
        </p>
      )}
      {demo && <p className={styles.note}>{t('pilot.organize.invite.demo', 'This is a sample round, so its link opens the sample and not an invite.')}</p>}
      {open && !waiting && <OnePerson link={link} by={myName} />}
    </Section>
  );
};

type Making = { state: 'idle' | 'busy' | 'made' } | { state: 'failed'; error: unknown };
/** One link made on this page: its key, and until when it lets its person in (ms). */
type Made = { key: string; until: number };

/**
 * A link that lets one person in at once: the member approves them now, with
 * their passkey. Its key goes into the copied or shared text and nowhere else.
 */
const OnePerson: React.FC<{ link: string; by: string }> = ({ link, by }) => {
  const { t, locale } = useI18n();
  const { ref, round } = useRound();
  const [making, setMaking] = useState<Making>({ state: 'idle' });
  // The newest at the top. An earlier one stays: its invitation is open, and it may not have been copied yet.
  const [links, setLinks] = useState<Made[]>([]);

  const make = async () => {
    setMaking({ state: 'busy' });
    try {
      const key = await makePersonalInvite(ref);
      // It works for some hours, and nobody joins after the round's own end of joining.
      const until = Math.min(voteNow() + PERSONAL_INVITE_HOURS * 3_600_000, Date.parse(round.settings.joinBy));
      setLinks((before) => [{ key, until }, ...before]);
      setMaking({ state: 'made' });
    } catch (error) {
      console.error('[Pilot] could not make a link for one person', error);
      setMaking({ state: 'failed', error });
    }
  };

  const messageFor = (until: string) => by
    ? t('council.f.invite.personal', '{by} invites you to "{title}", a round on Gloki. Open the link on the phone you will vote from. It is for you alone. Join by {until}.', { by, title: round.title, until })
    : t('council.f.invite.personalUnnamed', 'You are invited to "{title}", a round on Gloki. Open the link on the phone you will vote from. It is for you alone. Join by {until}.', { title: round.title, until });

  return (
    <Section level={3} title={t('council.f.invite.oneTitle', 'A link for one person')}>
      <p className={styles.text}>
        {t('council.f.invite.oneWhat', 'For one person. It works once, for {hours} hours. Make a new one for each person. Send it privately: it lets in whoever opens it, once.', { hours: PERSONAL_INVITE_HOURS })}
      </p>
      {links.map(({ key, until }) => (
        <CopyBox
          key={key}
          text={`${messageFor(whenText(new Date(until).toISOString(), locale))}\n${invite.withInviteKey(link, key)}`}
          label={t('council.f.invite.oneLabel', 'Message with a link for one person')}
          shareTitle={round.title}
        />
      ))}
      {making.state === 'failed' && (
        <Banner tone="error">
          {isUnsure(making.error)
            // Its key was never shown, and loading the page again would lose the links above.
            ? t('pilot.organize.invite.noAnswer', 'We did not get an answer, so there is no link to show. Make a new one. If the other one was made after all, nobody has it, so it lets nobody in.')
            : errorText(t, making.error)}
        </Banner>
      )}
      <div className={styles.actions}>
        <Button variant="secondary" loading={making.state === 'busy'} onClick={() => void make()}>
          {links.length > 0 ? t('council.f.invite.oneMore', 'Make a link for another person') : t('council.f.invite.oneMake', 'Make a link for one person')}
        </Button>
      </div>
      <p className={styles.note} role="status">
        {making.state === 'busy' && t('council.f.invite.oneBusy', 'Making the link. Your server asks for your passkey.')}
        {making.state === 'made' && t('council.f.invite.oneDone', 'The link is ready. It is shown only here, so copy it before you leave this page.')}
      </p>
    </Section>
  );
};

export default InvitePeople;
