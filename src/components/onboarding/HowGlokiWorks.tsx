import React from 'react';
import clsx from 'clsx';
import { AlertCircle, Lightbulb, Vote, ScrollText, ShieldCheck, type LucideIcon } from 'lucide-react';
import { useT } from '../../i18n';
import { RESULT_LABEL } from '../community/stageMeta';
import {
  PIPELINE_STAGES,
  DEFAULT_STAGE_PERMISSIONS,
  VERIFIED_THRESHOLD,
  ONBOARDING_SEED,
  type PipelineStage,
} from '../../services/trustModel';
import styles from './HowGlokiWorks.module.scss';

interface HowGlokiWorksProps {
  variant: 'compact' | 'full';
  /** compact only — the user's live vouch count for the "you're vouched by N" line. */
  vouchCount?: number;
}

interface StageGuide {
  stage: PipelineStage;
  icon: LucideIcon;
  labelKey: string;
  labelDefault: string;
  descKey: string;
  descDefault: string;
}

// What a new issue does (docs/SHORT_PATHWAY.md): causes are named at the Problem step, so they
// are no step of their own here. Icons mirror StageFooter's stage iconography (StageFooter stays untouched);
// stage NAMES stay single-source via the already-localized `nav.*` keys.
const STAGE_GUIDE: StageGuide[] = [
  { stage: 'problem', icon: AlertCircle, labelKey: 'nav.problem', labelDefault: 'Problem', descKey: 'howGloki.problem.desc', descDefault: 'Name a problem and what causes it, and see who it matters to.' },
  { stage: 'proposals', icon: Lightbulb, labelKey: 'nav.proposals', labelDefault: 'Solutions', descKey: 'howGloki.proposals.desc', descDefault: 'Suggest solutions and back the ones you support.' },
  { stage: 'vote', icon: Vote, labelKey: 'nav.vote', labelDefault: 'Vote', descKey: 'howGloki.vote.desc', descDefault: 'Everyone gets the same say.' },
  { stage: 'mandate', icon: ScrollText, ...RESULT_LABEL, descKey: 'howGloki.mandate.desc', descDefault: 'The winning solution is published. People say if they agree, pledge to act and post updates.' },
];

/**
 * The single-source explainer for what Gloki is and how participation works.
 * `compact` seeds the model in the welcome journey; `full` is the About-page reference.
 * Trust copy is derived from the `trustModel` constants so it can never drift.
 */
const HowGlokiWorks: React.FC<HowGlokiWorksProps> = ({ variant, vouchCount }) => {
  const t = useT();
  const isFull = variant === 'full';

  const nameOf = (s: PipelineStage): string => {
    const g = STAGE_GUIDE.find((x) => x.stage === s)!;
    return t(g.labelKey, g.labelDefault);
  };
  const listJoin = (items: string[]): string =>
    items.length <= 1 ? items[0] ?? '' : `${items.slice(0, -1).join(', ')} ${t('common.and', 'and')} ${items[items.length - 1]}`;

  const steps = PIPELINE_STAGES.filter((s) => STAGE_GUIDE.some((g) => g.stage === s));
  const open = listJoin(steps.filter((s) => DEFAULT_STAGE_PERMISSIONS[s] !== 'verified').map(nameOf));
  const gated = listJoin(steps.filter((s) => DEFAULT_STAGE_PERMISSIONS[s] === 'verified').map(nameOf));

  return (
    <section className={clsx(styles.root, isFull ? styles.full : styles.compact)}>
      {isFull && (
        <p className={styles.intro}>
          {t('howGloki.intro', 'Gloki is a tool for communities to decide together. The aim is that this works across borders.')}
        </p>
      )}

      <h2 className={styles.sectionTitle}>{t('howGloki.pipelineTitle', 'How an issue moves')}</h2>
      <ol className={styles.pipeline}>
        {STAGE_GUIDE.map((g) => {
          const Icon = g.icon;
          return (
            <li key={g.stage} className={styles.stage}>
              <span className={styles.stageIcon} aria-hidden="true">
                <Icon size={20} />
              </span>
              <span className={styles.stageText}>
                <span className={styles.stageName}>{t(g.labelKey, g.labelDefault)}</span>
                <span className={styles.stageDesc}>{t(g.descKey, g.descDefault)}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <h2 className={styles.sectionTitle}>{t('howGloki.trustTitle', 'What you can do')}</h2>
      {isFull ? (
        <ul className={styles.states}>
          <li className={styles.state}>
            {t('howGloki.state.unverified', 'No vouches yet: you can read, and take part in communities you join.')}
          </li>
          <li className={styles.state}>
            {t('howGloki.state.vouched', 'Not verified yet: members can take part in {open}, with or without vouches.', {
              max: VERIFIED_THRESHOLD - 1,
              open,
            })}
          </li>
          <li className={clsx(styles.state, styles.stateVerified)}>
            {t('howGloki.state.verified', 'Verified ({threshold} vouches, fewer while the network is small): you can also take part in {gated}.', {
              threshold: VERIFIED_THRESHOLD,
              gated,
            })}
          </li>
        </ul>
      ) : (
        <p className={styles.trustLine}>
          {t(
            'howGloki.trust.compact',
            'Vouches so far: {count}. In communities you join, you can take part in {open}. Once you are verified, you can also take part in {gated}.',
            { count: vouchCount ?? ONBOARDING_SEED, open, threshold: VERIFIED_THRESHOLD, gated },
          )}
        </p>
      )}

      <p className={styles.onePerson}>
        <ShieldCheck size={16} aria-hidden="true" />
        <span>{t('howGloki.onePersonOneVote', 'The goal is one person, one vote. Nobody should be able to buy more say.')}</span>
      </p>
    </section>
  );
};

export default HowGlokiWorks;
