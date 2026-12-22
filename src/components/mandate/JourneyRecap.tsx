import React from 'react';
import { Users, MessagesSquare, Lightbulb, Vote, ScrollText, ArrowRight } from 'lucide-react';
import { Button } from '../shared';
import { useT, type TFunction } from '../../i18n';
import type {
  DiscussionSummary,
  ProposalsSummary,
  VoteSummary,
} from '../collaboration/flows/shared/stageMetrics';
import styles from './JourneyRecap.module.scss';

interface JourneyRecapProps {
  /**
   * Compact horizontal arc (icons + short labels, no per-step text, no CTA) for
   * embedding — e.g. inside MandateCard. The data props are unused when compact.
   */
  compact?: boolean;
  /** Upvotes ("seconds") on the problem, if known. */
  problemUp?: number;
  discussion?: DiscussionSummary | null;
  proposals?: ProposalsSummary | null;
  vote?: VoteSummary | null;
  onViewMandate?: () => void;
}

/** Single source of the five journey steps (icons + labels) for both variants. */
const STEP_META = [
  { Icon: Users, labelKey: 'mandate.recapChoseTitle', labelDefault: 'Chosen together', shortKey: 'mandate.recapShortChose', shortDefault: 'Chosen' },
  { Icon: MessagesSquare, labelKey: 'mandate.recapDelibTitle', labelDefault: 'Discussed together', shortKey: 'mandate.recapShortDelib', shortDefault: 'Deliberated' },
  { Icon: Lightbulb, labelKey: 'mandate.recapProposeTitle', labelDefault: 'Proposed solutions', shortKey: 'mandate.recapShortPropose', shortDefault: 'Proposed' },
  { Icon: Vote, labelKey: 'mandate.recapVoteTitle', labelDefault: 'Voted', shortKey: 'mandate.recapShortVote', shortDefault: 'Voted' },
  { Icon: ScrollText, labelKey: 'mandate.recapMandateTitle', labelDefault: 'Published as a mandate', shortKey: 'mandate.recapShortMandate', shortDefault: 'Mandate' },
] as const;

/** How the vote ended, once its summary is read: null until then, or when it says neither. */
type Outcome = 'winner' | 'tied' | 'empty' | null;
function outcomeOf(vote: VoteSummary | null): Outcome {
  if (!vote) return null;
  if (vote.winnerText) return 'winner';
  if (vote.tied.length > 1) return 'tied';
  if (vote.voters === 0) return 'empty';
  return null;
}

/** The per-step narration (full variant only) — enriched by live data where present. */
function stepTexts(
  t: TFunction,
  problemUp: number,
  discussion: DiscussionSummary | null,
  proposals: ProposalsSummary | null,
  vote: VoteSummary | null,
): string[] {
  const outcome = outcomeOf(vote);
  return [
    problemUp > 0
      ? t('mandate.recapChoseData', 'Members who agreed this is a shared problem: {n}.', { n: problemUp })
      : t('mandate.recapChoseGeneric', 'The community agreed this was a shared problem worth taking on.'),
    discussion
      ? t('mandate.recapDelibData', 'People who took part: {participants}. Comments: {comments}.', {
          participants: discussion.participants,
          comments: discussion.comments,
        })
      : t('mandate.recapDelibGeneric', 'Members discussed the problem and its causes.'),
    proposals
      ? t('mandate.recapProposeCount', 'Solutions proposed: {n}.', { n: proposals.proposals })
      : t('mandate.recapProposeGeneric', 'Solutions were proposed, merged, and refined together.'),
    // Nothing for the vote and its outcome until the vote's summary is read.
    vote?.winnerText
      ? t('mandate.recapVoteData', '“{winner}” received the most hearts.', { winner: vote.winnerText })
      : vote && vote.tied.length > 1
        ? t('mandate.recapVoteTied', 'The vote was a tie, so no solution won.')
        : vote && vote.voters === 0
          ? t('mandate.recapVoteNone', 'No votes were counted, so there is no result.')
          : vote
            ? t('mandate.recapVoteGeneric', 'The community voted on the strongest solutions.')
            : '',
    outcome === 'winner'
      ? t('pathway.mandate.recapWinner', "Published as the community's mandate.")
      : outcome === 'tied'
        ? t('pathway.mandate.recapTied', 'The vote was tied, so there is no mandate.')
        : outcome === 'empty'
          ? t('pathway.mandate.recapEmpty', 'Nobody voted, so there is no mandate.')
          : '',
  ];
}

/**
 * E3 — "the story so far". Stitches the completed-stage summaries into one
 * readable arc that culminates in the published mandate. The full variant is the
 * dashboard's vertical timeline; the compact variant is a condensed horizontal
 * strip embedded in MandateCard. Single source of step data/icons.
 */
const JourneyRecap: React.FC<JourneyRecapProps> = ({
  compact = false,
  problemUp = 0,
  discussion = null,
  proposals = null,
  vote = null,
  onViewMandate,
}) => {
  const t = useT();

  if (compact) {
    return (
      <ol className={styles.compactSteps} aria-label={t('mandate.recapTitle', 'The story so far')}>
        {STEP_META.map((s, i) => {
          const Icon = s.Icon;
          return (
            <li key={i} className={styles.compactStep}>
              <span className={styles.compactDot}>
                <Icon size={14} aria-hidden />
              </span>
              <span className={styles.compactLabel}>{t(s.shortKey, s.shortDefault)}</span>
              {i < STEP_META.length - 1 && <span className={styles.compactConnector} aria-hidden />}
            </li>
          );
        })}
      </ol>
    );
  }

  const texts = stepTexts(t, problemUp, discussion, proposals, vote);
  const outcome = outcomeOf(vote);
  // "Published as a mandate" only once the vote is read and a solution won; a tie or an empty vote publishes none.
  const MANDATE_STEP = STEP_META.length - 1;
  const labelOf = (s: (typeof STEP_META)[number], i: number) =>
    i === MANDATE_STEP && outcome !== 'winner' ? t(s.shortKey, s.shortDefault) : t(s.labelKey, s.labelDefault);

  return (
    <section className={styles.recap} aria-labelledby="journey-heading">
      <h2 id="journey-heading" className={styles.title}>
        {t('mandate.recapTitle', 'The story so far')}
      </h2>
      <ol className={styles.steps}>
        {STEP_META.map((s, i) => {
          const Icon = s.Icon;
          return (
            <li key={i} className={styles.step}>
              <span className={styles.marker}>
                <span className={styles.dot}>
                  <Icon size={15} aria-hidden />
                </span>
                {i < STEP_META.length - 1 && <span className={styles.line} aria-hidden />}
              </span>
              <div className={styles.body}>
                <span className={styles.stepLabel}>{labelOf(s, i)}</span>
                {texts[i] && <span className={styles.stepText}>{texts[i]}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      {onViewMandate && outcome !== 'tied' && outcome !== 'empty' && (
        <Button variant="primary" fullWidth rightIcon={<ArrowRight size={16} aria-hidden />} onClick={onViewMandate}>
          {t('mandate.viewPublished', 'View the published mandate')}
        </Button>
      )}
    </section>
  );
};

export default JourneyRecap;
