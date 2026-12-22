import React from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { Banner } from '../../shared';
import { useT } from '../../../i18n';
import { SITE_URL } from '../../identity/projectLinks';
import styles from './InviteOnlyNote.module.scss';

/**
 * For a person who came to the pilot's site with no invite: what this site is,
 * that taking part needs an invite link, and two places to go instead (the
 * sample round, which needs no account, and the project's own site). Shown in
 * the pilot build only, where a round is the whole app: on the sign-in page
 * before an account is made, on "Your rounds" with no round, and on an empty
 * list of communities. `signedOut` adds the line for a member who is back.
 */
const InviteOnlyNote: React.FC<{ signedOut?: boolean; className?: string }> = ({ signedOut, className }) => {
  const t = useT();
  // The sign-in page can be drawn outside the router.
  const routed = useInRouterContext();
  const sample = t('pilot.join.inviteOnly.sample', 'See a sample round');
  return (
    <Banner tone="info" className={className} title={t('pilot.join.inviteOnly.title', 'This pilot is by invitation')}>
      <p className={styles.words}>
        {t(
          'pilot.join.inviteOnly.body',
          'This site is for a pilot round planned for 2027 with a small invited group. To take part, open the invite link an organizer sent you. Without one there is nothing to do here yet.',
        )}
        {signedOut && ` ${t('pilot.join.inviteOnly.returning', 'Already in a round? Sign in on this page.')}`}
      </p>
      <p className={styles.links}>
        {routed ? <Link to="/rounds?demo=true">{sample}</Link> : <a href={`${import.meta.env.BASE_URL}rounds?demo=true`}>{sample}</a>}
        <a href={SITE_URL} target="_blank" rel="noopener noreferrer">
          {t('pilot.join.inviteOnly.about', 'About the project')}
        </a>
      </p>
    </Banner>
  );
};

export default InviteOnlyNote;
