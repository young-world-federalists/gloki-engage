import React from 'react';
import { useDemoMode, withDemo } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { invite, paths, rules, type Member } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Banner } from '../../shared';
import { CopyBox, LoadState, Section, whenText, type Loaded } from '../shared';
import Fold from './Fold';
import { usePassed } from './usePassed';
import styles from './organize.module.scss';

/** The invite link, in the name of the member who sends it. For every member. */
const InvitePeople: React.FC<{ members: Loaded<Member[]> }> = ({ members }) => {
  const { t, locale } = useI18n();
  const { ref, round, isOrganizer } = useRound();
  const demo = useDemoMode();
  const me = useAppSelector((s) => s.user.publicKey);
  const profileName = useAppSelector((s) => s.user.digitalAgentProfile?.displayName);
  const myName = members.data?.find((m) => rules.sameAgent(m.agent, me))?.name || profileName || '';
  const joinBy = whenText(round.settings.joinBy, locale);
  const ended = usePassed(Date.parse(round.settings.joinBy));

  // An invite to the sample round would only open an error: its link opens the sample itself.
  const link = demo ? paths.absoluteLink(withDemo(paths.roundPath(ref)), window.location.origin, import.meta.env.BASE_URL) : invite.makeInviteLink({
    server: ref.server, agent: ref.agent, community: ref.community, round: ref.round,
    communityName: round.communityName, roundTitle: round.title, inviterName: myName,
    joinBy: round.settings.joinBy, voteCloses: round.settings.voteCloses,
  }, window.location.origin, import.meta.env.BASE_URL);

  const box = <CopyBox text={link} label={t('pilot.organize.invite.link', 'Your invite link')} shareTitle={round.title} />;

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
      {/* The link carries the sender's name, so it waits for it. */}
      {!members.data && members.error === undefined && !profileName ? <LoadState state={members} />
        : round.ballot ? <Fold title={t('pilot.organize.invite.show', 'Show the link anyway')}>{box}</Fold>
          : box}
      {!round.ballot && (
        <p className={styles.note}>
          {t('pilot.organize.invite.what', 'They open it on the phone they will vote from, sign in, give a name and a country, and send you a request. You let them in here.')}
        </p>
      )}
      {demo && <p className={styles.note}>{t('pilot.organize.invite.demo', 'This is a sample round, so its link opens the sample and not an invite.')}</p>}
    </Section>
  );
};

export default InvitePeople;
