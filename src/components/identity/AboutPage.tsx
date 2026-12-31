import React from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../i18n';
import { isBeta } from '../../appMode';
import { hasPeople } from '../../features';
import { useAppSelector } from '../../store/hooks';
import HowGlokiWorks from '../onboarding/HowGlokiWorks';
import { NODE_SOURCE_URL, SITE_URL, SOURCE_URL } from './projectLinks';
import styles from './InfoPage.module.scss';

/** A web address without its scheme, for reading: github.com/org/repo. */
function readable(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/**
 * About: the aim (said as an aim), where the software stands today and what is
 * not done, who makes it, how to check that for yourself, and how it works.
 * Every sentence here is true of the build it shows in; change the "today"
 * blocks when the software changes.
 */
const AboutPage: React.FC = () => {
  const t = useT();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  return (
    <div className={styles.container}>
      <div className={styles.content}>
        {/* The title renders in the AppHeader block (D3). */}
        <section className={styles.block} aria-labelledby="about-aim">
          <h2 id="about-aim" className={styles.aimTitle}>
            {t('about.aim.title', 'Democracy that reaches as far as the problems do')}
          </h2>
          <p className={styles.aim}>
            {t('about.aim.body', 'Our aim is that every person on Earth can have an equal say in the problems no country can solve alone.')}
          </p>
          <p className={styles.note}>{t('about.aim.note', 'That is an aim, not something Gloki does today.')}</p>
        </section>

        <section className={styles.block} aria-labelledby="about-today">
          <h2 id="about-today" className={styles.blockTitle}>{t('about.today.title', 'Where it stands today')}</h2>
          <p className={styles.text}>
            {isBeta
              ? t(
                  'about.today.beta',
                  'This is a test version. It has sign-up with a passkey, vouching by people who know you, and one shared forum. Communities, issues and voting are being built and are not part of this test.',
                )
              : t(
                  'council.c.about.today',
                  'This is an early version. Communities can raise an issue, discuss it, propose solutions and vote. A result here is a test result. It is not a binding decision, and it is not a law.',
                )}
          </p>
          <p className={styles.text}>
            {hasPeople('messages') ? t(
              'people.about.notYet',
              'Not done yet: apart from the words of messages, what you store is not encrypted, so whoever runs your node can read it. A lost passkey cannot be recovered. The software has not had a security audit.',
            ) : t(
              'about.today.notYet',
              'Not done yet: what you store is not encrypted, so whoever runs your node can read it. A lost passkey cannot be recovered. The software has not had a security audit.',
            )}
          </p>
          {/* Not in the beta: the page speaks of communities and votes, which the beta does not have. */}
          {!isBeta && (
            <p className={styles.text}>
              <Link className={styles.link} to="/identity/keeps">{t('council.c.keeps.title', 'What Gloki keeps')}</Link>
            </p>
          )}
        </section>

        <section className={styles.block} aria-labelledby="about-who">
          <h2 id="about-who" className={styles.blockTitle}>{t('about.who.title', 'Who makes it')}</h2>
          <p className={styles.text}>
            {t('council.c.provenance.short', 'Gloki is the app. The Global Democracy Initiative is the team that makes it.')}
          </p>
          <p className={styles.text}>
            <a className={styles.link} href={SITE_URL} target="_blank" rel="noopener noreferrer">
              {t('provenance.who', 'Who we are')}
            </a>
          </p>
        </section>

        <section className={styles.block} aria-labelledby="about-check">
          <h2 id="about-check" className={styles.blockTitle}>{t('about.check.title', 'Check it yourself')}</h2>
          <dl className={styles.rows}>
            <div className={styles.row}>
              <dt>{t('about.check.source', 'Source code')}</dt>
              <dd>
                <a className={styles.link} href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{readable(SOURCE_URL)}</a>
              </dd>
            </div>
            <div className={styles.row}>
              <dt>{t('about.check.node', 'Node software')}</dt>
              <dd>
                <a className={styles.link} href={NODE_SOURCE_URL} target="_blank" rel="noopener noreferrer">{readable(NODE_SOURCE_URL)}</a>
              </dd>
            </div>
            <div className={styles.row}>
              <dt>{t('about.check.licence', 'Licence')}</dt>
              <dd>MIT</dd>
            </div>
            {serverUrl && (
              <div className={styles.row}>
                <dt>{t('about.check.yourNode', 'Your node')}</dt>
                <dd className={styles.mono}>{hostOf(serverUrl)}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className={styles.block} aria-labelledby="about-how">
          <h2 id="about-how" className={styles.blockTitle}>{t('about.how.title', 'How Gloki works')}</h2>
          {isBeta && (
            <p className={styles.planned}>
              {t('about.how.planned', 'The steps below are the plan. In this test only sign-up, vouching and the forum are open.')}
            </p>
          )}
          <HowGlokiWorks variant="full" />
        </section>
      </div>
    </div>
  );
};

export default AboutPage;
