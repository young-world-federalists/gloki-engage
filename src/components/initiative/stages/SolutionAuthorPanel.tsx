import React from 'react';
import { Microscope, GitMerge, Check, X } from 'lucide-react';
import { UserIdentity } from '../../shared';
import { useTn, type TFunction } from '../../../i18n';
import styles from './SolutionAuthorPanel.module.scss';

interface AuthorMergeSuggestion {
  target: string;
  suggester: string;
  timestamp: number;
  decision?: 'accepted' | 'declined';
}

interface SolutionAuthorPanelProps {
  /** Real pages: no expert lines (nobody can ask for one there), and nothing at all when nothing waits. */
  real: boolean;
  /**
   * The writer may answer a merge suggestion now: only during Solutions, by someone who may take
   * part. Otherwise suggestions still waiting are not shown (the contract has no stage rule for it).
   */
  answerable: boolean;
  /** Public keys of members who asked for an expert review on this solution (demo). */
  reviewRequests: string[];
  /** Whether an expert has actually reviewed it yet. */
  reviewed: boolean;
  /** Merge suggestions pointing this solution INTO another one (from before members' suggestions left real pages). */
  mergeSuggestions: AuthorMergeSuggestion[];
  /** Resolve a proposal id to its (truncated) text, for naming the merge target. */
  targetTextOf: (proposalId: string) => string;
  authorName: (publicKey: string) => string;
  profiles: Record<string, { country?: string }>;
  /** Decide a merge suggestion. Disabled while a decision is in flight. */
  onDecideMerge: (targetId: string, decision: 'accepted' | 'declined') => void;
  decidingTarget: string | null;
  t: TFunction;
}

/**
 * What the writer sees on their own solution: an old merge suggestion they can
 * still answer (during Solutions only), what they answered before, and in the
 * demo who asked an expert to look at it. On real pages it shows nothing when
 * nothing concerns the writer.
 */
const SolutionAuthorPanel: React.FC<SolutionAuthorPanelProps> = ({
  real, answerable, reviewRequests, reviewed, mergeSuggestions, targetTextOf, authorName, profiles,
  onDecideMerge, decidingTarget, t,
}) => {
  const tn = useTn();
  const openMerges = answerable ? mergeSuggestions.filter((m) => !m.decision) : [];
  const settledMerges = mergeSuggestions.filter((m) => m.decision);
  // Only a merge suggestion waits on the writer. A request for a review is news: the writer
  // cannot grant it, so it is not counted as something to answer.
  const openCount = openMerges.length;
  const showReviewAsks = !real && reviewRequests.length > 0;
  const nothing = openCount === 0 && settledMerges.length === 0 && !showReviewAsks;
  if (nothing && real) return null;

  return (
    <section className={styles.panel} aria-label={t('mechanisms.approval.author.panelLabel', 'Your solution: what needs your answer')}>
      <p className={styles.title}>
        {t('mechanisms.approval.author.title', 'Your solution')}
        {openCount > 0 && (
          <>
            <span aria-hidden="true"> · </span>
            {tn('pathway.solutions.needsAnswer', openCount, { one: '1 needs your answer', other: '{n} need your answer' })}
          </>
        )}
      </p>

      {nothing && (
        <p className={styles.note}>
          {t('mechanisms.approval.author.nothing', 'Nothing needs you right now. You’ll see requests for expert review and merge suggestions here.')}
        </p>
      )}

      {/* Expert review (demo): the writer cannot grant this, so it is news, not an action. */}
      {showReviewAsks && (
        <div className={styles.ask}>
          <p className={styles.askHead}>
            <Microscope size={16} aria-hidden />
            {reviewed
              ? t('mechanisms.approval.author.reviewDone', 'An expert has reviewed your solution.')
              : tn('pathway.solutions.reviewAsked', reviewRequests.length, {
                one: '1 person asked for an expert to review your solution',
                other: '{n} people asked for an expert to review your solution',
              })}
          </p>
          <ul className={styles.who}>
            {reviewRequests.map((k) => (
              <li key={k}>
                <UserIdentity name={authorName(k)} countryCode={profiles[k]?.country} size="sm" />
              </li>
            ))}
          </ul>
          {!reviewed && (
            <p className={styles.note}>
              {t('mechanisms.approval.author.reviewNote', 'You do not need to do anything. An expert has to choose to review it. Adding sources helps.')}
            </p>
          )}
        </div>
      )}

      {/* A merge suggestion from before: this is the writer's decision. */}
      {openMerges.map((m) => (
        <div key={`${m.suggester}:${m.target}`} className={styles.ask}>
          <p className={styles.askHead}>
            <GitMerge size={16} aria-hidden />
            {t('mechanisms.approval.author.mergeAsked', '{name} suggested merging your solution into another one', {
              name: authorName(m.suggester),
            })}
          </p>
          <p className={styles.targetQuote}>“{targetTextOf(m.target)}”</p>
          <p className={styles.note}>
            {t('pathway.solutions.mergeEffect', 'If you accept, yours leaves the ballot and shows under that one. You cannot undo this.')}
          </p>
          <div className={styles.decideRow}>
            <button
              type="button"
              className={styles.acceptBtn}
              onClick={() => onDecideMerge(m.target, 'accepted')}
              disabled={decidingTarget === m.target}
            >
              <Check size={16} aria-hidden />
              {t('mechanisms.approval.author.accept', 'Accept the merge')}
            </button>
            <button
              type="button"
              className={styles.declineBtn}
              onClick={() => onDecideMerge(m.target, 'declined')}
              disabled={decidingTarget === m.target}
            >
              <X size={16} aria-hidden />
              {t('mechanisms.approval.author.decline', 'Keep mine separate')}
            </button>
          </div>
        </div>
      ))}

      {settledMerges.map((m) => (
        <p key={`${m.suggester}:${m.target}`} className={styles.note}>
          {m.decision === 'accepted'
            ? t('pathway.solutions.mergedInto', 'Yours is now part of “{text}”. It is not on the ballot.', { text: targetTextOf(m.target) })
            : t('mechanisms.approval.author.mergeDeclined', 'You kept this separate from “{text}”.', { text: targetTextOf(m.target) })}
        </p>
      ))}
    </section>
  );
};

export default SolutionAuthorPanel;
