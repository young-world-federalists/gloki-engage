import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AlertCircle, Lightbulb, Vote, ScrollText } from 'lucide-react';
import { useT } from '../../i18n';
import styles from './StageFooter.module.scss';

// Discussion is no longer a browse stage — it's reached per-post via "Discuss
// this", so the footer carries the four browseable stages only (Unit 5).
const STAGES = [
  { id: 'problem', labelKey: 'nav.problem', fallback: 'Problem', icon: AlertCircle, path: '/stage/problem' },
  { id: 'proposals', labelKey: 'nav.proposals', fallback: 'Solutions', icon: Lightbulb, path: '/stage/proposals' },
  { id: 'vote', labelKey: 'nav.vote', fallback: 'Vote', icon: Vote, path: '/stage/vote' },
  { id: 'mandate', labelKey: 'nav.mandate', fallback: 'Mandate', icon: ScrollText, path: '/stage/mandate' },
] as const;

const StageFooter: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();

  // Hide on the first-run onboarding flow — its stepper frames the journey on its own.
  if (location.pathname.startsWith('/welcome')) return null;
  // A pilot round has no stages to browse (docs/PILOT.md): its pages show their own three steps.
  if (/^\/(round|rounds|invite|result|create-round)(\/|$)/.test(location.pathname)) return null;

  const activeStage = STAGES.find((s) => location.pathname.startsWith(s.path))?.id ?? null;
  // An issue page shows its own five steps. There the tabs would read as those steps, so
  // below 1024 px they are not shown (CSS), and the rail says it lists every issue.
  const onIssue = location.pathname.startsWith('/initiative/');
  const caption = onIssue
    ? t('pathway.issue.railHeading', 'All issues, by stage')
    : t('nav.browseByStage', 'Browse by stage');

  return (
    <nav className={`${styles.footer} ${onIssue ? styles.onIssue : ''}`} aria-label={caption}>
      {/* A discovery shelf — browse initiatives across communities by stage. NOT
          the next step for the initiative you're in (that's the per-initiative
          stage strip). The caption + lighter weight keep the two distinct. */}
      <span className={styles.caption} aria-hidden>
        {caption}
      </span>
      <div className={styles.tabs}>
        {STAGES.map((stage) => {
          const isActive = stage.id === activeStage;
          return (
            <button
              key={stage.id}
              className={`${styles.tab} ${isActive ? styles.active : ''}`}
              onClick={() => navigate(stage.path)}
              aria-current={isActive ? 'page' : undefined}
            >
              <stage.icon size={20} />
              <span>{t(stage.labelKey, stage.fallback)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default StageFooter;
