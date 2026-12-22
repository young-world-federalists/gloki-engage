import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, ChevronRight } from 'lucide-react';
import { Banner, Button, PersonFigure, VouchFigure } from '../../components/shared';
import ProvenanceLine from '../../components/identity/ProvenanceLine';
import SignedOutTop from '../../components/identity/SignedOutTop';
import { useT } from '../../i18n';
import type { AccountKind } from '../../services/interfaces';
import { getBetaDoor, setBetaDoor } from '../../components/onboarding/betaDoor';
import LoginPage from '../LoginPage';
import styles from './BetaDoorsPage.module.scss';

/**
 * The beta's front door, shown while the visitor is signed out. It says the
 * idea in one line (people who know you vouch for you), draws it with the
 * parent site's figures, says what the test has today, and offers one main
 * door and two quiet ones. Each door records the choice (betaDoor.ts) and
 * opens the sign-in screen, which is LoginPage; onboarding reads the choice back.
 *
 * Laid out like the site's first screen: left aligned, a big Jost line, the
 * picture beside it from 1024px. Everything said here must be true today.
 */
const BetaDoorsPage: React.FC = () => {
  const t = useT();
  // A session that ended on its own left its reason for the sign-in screen
  // (AuthContext, `loginError`): open that screen, where the message shows.
  const [showKeys, setShowKeys] = useState(
    () => getBetaDoor() !== null || localStorage.getItem('loginError') !== null,
  );
  // A vouch link (`?ask=`) was opened by someone who has no account yet. This
  // page renders outside the router, so read the address directly.
  const [hasAsk] = useState(() => new URLSearchParams(window.location.search).has('ask'));

  // Set once the person has moved between the two screens by their own choice:
  // from then on a screen change moves focus to the new screen's heading.
  const [moved, setMoved] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const heading = t('beta.doors.h1', 'You get in when people who know you vouch for you.');

  const choose = (kind: AccountKind | null) => {
    setBetaDoor(kind);
    setMoved(true);
    setShowKeys(true);
  };

  // The tab names the screen (the sign-in screen names itself).
  useEffect(() => {
    if (showKeys) return;
    document.title = `${heading} | Gloki`;
    if (moved) headingRef.current?.focus();
    return () => {
      document.title = 'Gloki';
    };
  }, [showKeys, heading, moved]);

  if (showKeys) {
    return (
      <LoginPage
        focusHeading={moved}
        onBack={() => {
          setBetaDoor(null);
          setMoved(true);
          setShowKeys(false);
        }}
      />
    );
  }

  return (
    <div className={styles.page}>
      <SignedOutTop wide />

      <main id="main" className={styles.wrap}>
        {hasAsk && (
          <Banner tone="info" className={styles.ask} title={t('beta.doors.askBanner.title', 'Someone who knows you sent you this link')}>
            {t('beta.doors.askBanner.body', 'Create your account first. Then you can ask them to vouch for you.')}
          </Banner>
        )}

        <div className={styles.hero}>
          <h1 className={styles.h1} tabIndex={-1} ref={headingRef}>{heading}</h1>
          <figure className={styles.figure}>
            <VouchFigure
              received={4}
              required={4}
              verified
              className={styles.picture}
              label={t('beta.doors.figureAlt', 'Picture: four people in blue, each linked to one person in the middle.')}
            />
            <figcaption className={styles.caption}>
              {t('beta.doors.figureCaption', 'The aim is four people who know you. While the network is small, it takes fewer.')}
            </figcaption>
          </figure>
        </div>

        <div className={styles.words}>
          <p className={styles.aim}>
            {t('beta.doors.aim', 'Our aim is that every person on Earth can have an equal say in the problems no country can solve alone.')}
          </p>
          <p className={styles.today}>
            {t(
              'beta.doors.today',
              'This is a test version. Today you can make an account, get vouched for and talk in one shared forum. There is no voting yet.',
            )}
          </p>
        </div>

        <div className={styles.doors}>
          <Button variant="primary" size="lg" fullWidth rightIcon={<ArrowRight size={20} />} onClick={() => choose('person')}>
            {t('beta.doors.person', 'Join as a person')}
          </Button>
          <p className={styles.mainHint}>
            {t('beta.doors.person.hint', 'One account for one real person. Most people start here.')}
          </p>

          <h2 className={styles.otherLabel}>{t('beta.doors.otherLabel', 'Other ways to join')}</h2>
          <button type="button" className={styles.door} onClick={() => choose('organisation')}>
            <span className={styles.doorMark} aria-hidden>
              <Building2 size={28} strokeWidth={1.75} />
            </span>
            <span className={styles.doorText}>
              <span className={styles.doorTitle}>{t('beta.doors.organisation', 'Join as an organisation')}</span>
              <span className={styles.doorHint}>
                {t('beta.doors.organisation.hint', 'Speak for a group. In this test nobody checks that the group is real.')}
              </span>
            </span>
            <ChevronRight size={20} aria-hidden className={styles.doorArrow} />
          </button>
          <button type="button" className={styles.door} onClick={() => choose('contributor')}>
            <span className={styles.doorMark} aria-hidden>
              <PersonFigure state="notYet" hue="carrier" size={14} />
            </span>
            <span className={styles.doorText}>
              <span className={styles.doorTitle}>{t('beta.doors.contributor', 'Offer to host a node')}</span>
              <span className={styles.doorHint}>
                {t('beta.doors.contributor.hint', 'A node is a small server that keeps accounts. Say you would like to host one later.')}
              </span>
            </span>
            <ChevronRight size={20} aria-hidden className={styles.doorArrow} />
          </button>

          <Button variant="secondary" fullWidth className={styles.account} onClick={() => choose(null)}>
            {t('beta.doors.haveIdentity', 'I already have an account')}
          </Button>
        </div>

        <ProvenanceLine as="footer" className={styles.provenance} />
      </main>
    </div>
  );
};

export default BetaDoorsPage;
