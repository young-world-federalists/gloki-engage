// A person's name, which opens their page where the build has public pages
// (`hasPeople`). Elsewhere it is the name alone, as before. Never put it inside
// a link or a button, and never on a verification list, the waiting list or
// let-in: a link from there would say who is verified or unproven.
import React from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../store/hooks';
import { isDemoDataMode } from '../../services/dataMode';
import { hasPeople } from '../../features';
import styles from './PersonName.module.scss';

interface PersonNameProps {
  /** The person's agent id. Without one there is nothing to open. */
  id?: string;
  /** Already composed and translated. */
  name: string;
  className?: string;
}

const PersonName: React.FC<PersonNameProps> = ({ id, name, className }) => {
  // The page is for signed-in people, and it reads the network: no link for a
  // visitor of the forum, or in the demo.
  const signedIn = useAppSelector((s) => !!s.user.publicKey);
  if (!id || !signedIn || !hasPeople('profiles') || isDemoDataMode()) {
    return className ? <span className={className}>{name}</span> : <>{name}</>;
  }
  return (
    <Link to={`/identity/person/${encodeURIComponent(id)}`} className={clsx(styles.link, className)}>
      {name}
    </Link>
  );
};

export default PersonName;
