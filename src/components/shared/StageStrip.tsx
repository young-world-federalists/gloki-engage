import React from 'react';
import clsx from 'clsx';
import { AlertCircle, MessageCircle, Lightbulb, Vote, ScrollText } from 'lucide-react';
import { useT } from '../../i18n';
import { RESULT_LABEL } from '../community/stageMeta';
import styles from './StageStrip.module.scss';

// The five steps of an issue (Problem → Causes → Solutions → Vote → Mandate).
// Causes is `discussion` on the wire. Names, order and icons mirror
// `community/stageMeta.ts`; the colours are set in StageStrip.module.scss.
const STAGES = [
  { id: 'problem', icon: AlertCircle, labelKey: 'stage.problem', labelDefault: 'Problem' },
  { id: 'discussion', icon: MessageCircle, labelKey: 'stage.discussion', labelDefault: 'Causes' },
  { id: 'proposals', icon: Lightbulb, labelKey: 'stage.proposals', labelDefault: 'Solutions' },
  { id: 'vote', icon: Vote, labelKey: 'stage.vote', labelDefault: 'Vote' },
  { id: 'mandate', icon: ScrollText, labelKey: 'stage.mandate', labelDefault: 'Mandate' },
] as const;

// A short issue's three steps and its result (docs/SHORT_PATHWAY.md): causes are
// named at the Problem step, and the last step is called "Result".
const SHORT_STAGES = STAGES.filter((s) => s.id !== 'discussion')
  .map((s) => (s.id === 'mandate' ? { ...s, ...RESULT_LABEL } : s));

interface StageStripProps {
  /** Accessible label for the list. Defaults to "The five steps" —
   *  deliberately distinct from the StageFooter nav's "Pipeline stages" so the
   *  two landmarks don't share an accessible name (Wave 5b). */
  ariaLabel?: string;
  /** The steps of a short issue: Problem, Solutions, Vote and the Result. */
  short?: boolean;
  /** Extra class for layout (e.g. margins) at the call site. */
  className?: string;
}

/**
 * Compact, read-only strip of the five steps of an issue
 * (Problem → Causes → Solutions → Vote → Mandate), or of a short issue's
 * three and its result. A glanceable pipeline
 * anchor — NOT navigation and NOT the per-stage explainer (that prose lives
 * behind the page's `(i)`). Used on the task-first create screens so the
 * pipeline context stays visible after the explainer collapses.
 */
const StageStrip: React.FC<StageStripProps> = ({ ariaLabel, short = false, className }) => {
  const t = useT();
  return (
    <ol
      className={clsx(styles.strip, className)}
      aria-label={ariaLabel ?? (short
        ? t('council.p.step.strip', 'The three steps and the result')
        : t('pathway.feed.stripLabel', 'The five steps'))}
    >
      {(short ? SHORT_STAGES : STAGES).map((stage) => {
        const Icon = stage.icon;
        return (
          <li key={stage.id} className={clsx(styles.stage, styles[`stage_${stage.id}`])}>
            <span className={styles.circle} aria-hidden>
              <Icon size={16} />
            </span>
            <span className={styles.label}>{t(stage.labelKey, stage.labelDefault)}</span>
          </li>
        );
      })}
    </ol>
  );
};

export default StageStrip;
