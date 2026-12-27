import React from 'react';
import { Link } from 'react-router-dom';
import styles from './CommunityText.module.scss';

interface CommunityTextProps {
  /** The sentence, already in the reader's language, with the community's name in it. */
  text: string;
  /** The community's name as the sentence says it. */
  name: string;
  /** The community: its name becomes a link to its page. Without it the name is only marked. */
  communityId?: string;
}

/**
 * A sentence that names a community, with the name underlined (Eston, 27 Dec 2026: the
 * community's name stands out in body text across the app). The first time the name appears it
 * becomes a quiet link to the community, in the sentence's own colour: a name a reader can tap is
 * a name they can recognise. A sentence without the name, or an empty name, is the sentence alone.
 *
 * Never put this inside another link (a feed card is one link): use the plain sentence there.
 */
const CommunityText: React.FC<CommunityTextProps> = ({ text, name, communityId }) => {
  const at = name ? text.indexOf(name) : -1;
  if (at < 0) return <>{text}</>;
  const shown = communityId
    ? <Link to={`/community/${communityId}`} className={styles.name}>{name}</Link>
    : <span className={styles.name}>{name}</span>;
  return (
    <>
      {text.slice(0, at)}
      {shown}
      {text.slice(at + name.length)}
    </>
  );
};

export default CommunityText;
