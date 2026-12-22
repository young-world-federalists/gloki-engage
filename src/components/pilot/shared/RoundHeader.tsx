import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../contexts/useAuth';
import { PILOT_HOME } from '../../../appMode';
import { useT } from '../../../i18n';
import AppHeader from '../../AppHeader';
import bar from '../../AppHeader.module.scss';
import { GlokiMark, LanguageSwitcher } from '../../shared';

interface RoundHeaderProps {
  title?: string;
  eyebrow?: string;
}

/**
 * The header of a round's pages: the app's own for a signed-in person. A
 * visitor of the sample round has no account, so theirs has the languages in
 * place of the menu, whose rows all need one.
 */
const RoundHeader: React.FC<RoundHeaderProps> = (props) =>
  (useAuth().isAuthenticated ? <AppHeader {...props} /> : <VisitorHeader {...props} />);

const VisitorHeader: React.FC<RoundHeaderProps> = ({ title, eyebrow }) => {
  const t = useT();
  const navigate = useNavigate();
  return (
    <>
      <a className={bar.skipLink} href="#main">{t('nav.skipToContent', 'Skip to content')}</a>
      <header className={bar.header}>
        <div className={bar.bar}>
          <button type="button" className={bar.brand} onClick={() => navigate(PILOT_HOME)} aria-label={t('nav.brandHome', 'Gloki, home')}>
            <GlokiMark size={28} />
            <span className={bar.wordmark}>Gloki</span>
          </button>
          <div className={bar.actions}><LanguageSwitcher /></div>
        </div>
      </header>
      {title && (
        <div className={bar.titleBand}>
          <div className={bar.titleBlock}>
            {eyebrow && <span className={bar.eyebrow}>{eyebrow}</span>}
            <h1 className={bar.title} tabIndex={-1}>{title}</h1>
          </div>
        </div>
      )}
    </>
  );
};

export default RoundHeader;
