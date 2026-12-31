// What other people see of a person: photo or figure, name, country, their few
// lines and links. The same on their page and in the preview on your own.
// Everything here may come from another person's node: it is shown as plain
// text, the photo through safePhoto, and only https links.
import React from 'react';
import { CountryFlag, PersonFigure } from '../shared';
import { SmartImage } from '../shared/connectivity';
import { isBlank, withoutTurns } from '../../utils/plainText';
import { safePhoto } from '../../utils/safePhoto';
import { webLinks } from './webLinks';
import styles from './PersonPage.module.scss';

interface PersonViewProps {
  name: string;
  photo?: string;
  country?: string;
  about?: string;
  links?: string[];
}

const PersonView: React.FC<PersonViewProps> = ({ name, photo, country, about = '', links = [] }) => {
  const picture = safePhoto(photo);
  const shown = webLinks(links);
  return (
    <div className={styles.view}>
      <div className={styles.top}>
        <div className={styles.avatar} aria-hidden>
          {picture ? (
            <SmartImage src={picture} alt="" fallbackLabel={name} size={72} rounded />
          ) : (
            <PersonFigure size={20} state="counted" />
          )}
        </div>
        <div className={styles.who}>
          <h2 className={styles.name} dir="auto">{name}</h2>
          {country && <CountryFlag code={country} showName />}
        </div>
      </div>
      {!isBlank(about) && <p className={styles.about} dir="auto">{withoutTurns(about)}</p>}
      {shown.length > 0 && (
        <ul className={styles.links} role="list">
          {shown.map((url, i) => (
            <li key={`${i} ${url}`}>
              <a className={styles.link} href={url} target="_blank" rel="noopener noreferrer nofollow ugc">{url}</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default PersonView;
