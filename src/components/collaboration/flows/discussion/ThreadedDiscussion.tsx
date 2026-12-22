import React, { useState, useCallback, useEffect, useMemo, useRef, useId } from 'react';
import {
  Reply, Trash2, Heart, MessageSquare, CornerDownRight, ArrowLeft, ChevronDown, ChevronRight,
  ThumbsUp, ThumbsDown,
} from 'lucide-react';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n, useT, useTn } from '../../../../i18n';
import { useCommunityTrust } from '../../../../hooks/useCommunityTrust';
import { useOrganization } from '../../../../hooks/useOrganization';
import type { StageRule, TrustState } from '../../../../services/trust';
import { EmptyState, ErrorState, SegmentedControl, UserIdentity, SourceLinks, SourcesInput, Banner } from '../../../shared';
import { useAlert } from '../../../shared/useAlert';
import { displayNameFor } from '../../../../utils/displayName';
import { formatDateTime } from '../../../../utils/formatDateTime';
import { normalizeSources, type SourceLink } from '../../../../utils/sources';
import { tallyVotes, myVote, rankCauses, TOP_CAUSES_CARRIED } from '../../../../utils/causes';
import type { VoteTally } from '../../../../utils/causes';
import { computeDiscussionStatus } from '../../../../utils/discussionStatus';
import type { DiscussionStatus } from '../../../../utils/discussionStatus';
import { getHintSeen, markHintSeen } from '../../../onboarding/welcomeHints';
import * as api from './discussionApi';
import type { Comment, CommentVote } from './discussionApi';
import { useContractSync } from '../shared/useContractSync';
import { isDemoDataMode } from '../../../../services/dataMode';
import styles from './ThreadedDiscussion.module.scss';
import { useLoadWhenReady } from '../../../../hooks/useLoadWhenReady';
import { errorText } from '../../../../services/errorText';

// How long "Your cause is added." stays under the Causes composer.
const STATUS_SHOWN_MS = 6000;

// Indent levels 0..DEPTH_CAP render inline; at the cap a node with children
// collapses behind "Continue this thread →" (re-roots locally — no route).
const DEPTH_CAP = 3;

type SortMode = 'top' | 'newest';
type CommentNode = Comment & { children: CommentNode[] };
type ProfileMap = Record<string, { firstName?: string; lastName?: string; country?: string; displayName?: string }>;

function buildTree(flat: Comment[], sort: SortMode, tally: Record<string, VoteTally>, votable: boolean): CommentNode[] {
  const map = new Map<string, CommentNode>();
  flat.forEach((c) => map.set(c.id, { ...c, children: [] }));
  const roots: CommentNode[] = [];
  flat.forEach((c) => {
    const node = map.get(c.id)!;
    if (c.parentId && map.has(c.parentId)) map.get(c.parentId)!.children.push(node);
    else roots.push(node);
  });
  // ROOT comments are Causes candidates: 'top' ranks by vote score (up − down),
  // ties → older first. Replies aren't votable, so child nodes keep the
  // Heart-count comparator under both sort modes (D4).
  const childCmp =
    sort === 'top'
      ? (a: CommentNode, b: CommentNode) => b.likes.length - a.likes.length || a.timestamp - b.timestamp
      : (a: CommentNode, b: CommentNode) => b.timestamp - a.timestamp;
  // S42 forum variant: roots aren't voted on either, so they rank by hearts too.
  const rootCmp = !votable
    ? childCmp
    : sort === 'top'
      ? (a: CommentNode, b: CommentNode) => {
          const scoreA = (tally[a.id]?.up ?? 0) - (tally[a.id]?.down ?? 0);
          const scoreB = (tally[b.id]?.up ?? 0) - (tally[b.id]?.down ?? 0);
          return scoreB - scoreA || a.timestamp - b.timestamp;
        }
      : (a: CommentNode, b: CommentNode) => b.timestamp - a.timestamp;
  const sortChildren = (nodes: CommentNode[]) => {
    nodes.sort(childCmp);
    nodes.forEach((n) => sortChildren(n.children));
  };
  roots.sort(rootCmp);
  roots.forEach((n) => sortChildren(n.children));
  return roots;
}

const displayName = (
  authorKey: string,
  profiles: ProfileMap,
  isOwn: boolean,
  youLabel: string,
): string => {
  if (isOwn) return youLabel;
  return displayNameFor(profiles[authorKey], authorKey);
};

const Composer: React.FC<{
  placeholder: string;
  submitLabel: string;
  onSubmit: (text: string, sources: SourceLink[]) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
  /** Overrides the "public to the community" line (S42 forum variant). */
  disclosure?: string;
  /** S43 — Enter posts (Causes). Off, Enter is a newline and Ctrl/Cmd+Enter posts (forum). */
  enterPosts?: boolean;
  /** The Causes page: Enter and Ctrl/Cmd+Enter make a new line, only the button posts. */
  buttonOnly?: boolean;
  /** Button label while sending; "Posting…" when left out. */
  busyLabel?: string;
  /** S43 — show the "+ Add sources" affordance (Causes). Off in the forum. */
  allowSources?: boolean;
}> = ({ placeholder, submitLabel, onSubmit, onCancel, autoFocus, disclosure, enterPosts = true, buttonOnly = false, busyLabel, allowSources = true }) => {
  const t = useT();
  const [text, setText] = useState('');
  const [sources, setSources] = useState<SourceLink[]>([{ url: '' }]);
  const [showSources, setShowSources] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      // SourcesInput leaves blank rows in place while editing (its own
      // contract: "caller filters on submit") — the untouched default row
      // ({ url: '' }) would otherwise go out on every post that never
      // touches "+ Add sources" at all.
      await onSubmit(trimmed, normalizeSources(sources));
      // Only clear the draft on success — a failed post keeps the text (and
      // sources) in place so nothing typed is silently lost.
      setText('');
      setSources([{ url: '' }]);
      setShowSources(false);
    } catch (err) {
      console.error('[ThreadedDiscussion] Failed to post comment:', err);
      setError(t('deliberation.thread.postFailed', "Your post was not sent. Your text is still here. Try again."));
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <div className={styles.composeBox}>
      <textarea
        className={styles.composeTextarea}
        rows={3}
        placeholder={placeholder}
        aria-label={placeholder}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Causes: Enter in the comment body posts (shift+Enter = newline). Forum
          // (S43 critique): Enter is a newline, as on a phone keyboard; Ctrl/Cmd+Enter
          // posts. Source rows are separate inputs and ride along on submit.
          if (e.key === 'Enter' && !buttonOnly) {
            if (enterPosts ? !e.shiftKey : (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
          }
          if (e.key === 'Escape' && onCancel) onCancel();
        }}
      />
      {!allowSources ? null : showSources
        ? <SourcesInput value={sources} onChange={setSources} label={t('deliberation.thread.sourcesLabel', 'Sources')} />
        : (
          <button type="button" className={styles.addSourcesBtn} onClick={() => setShowSources(true)}>
            {t('deliberation.thread.addSources', '+ Add sources')}
          </button>
        )}
      {error && <p className={styles.composeError} role="alert">{error}</p>}
      <div className={styles.composeActions}>
        <button type="button" className={styles.btnSubmit} onClick={submit} disabled={!text.trim() || submitting}>
          {submitting ? (busyLabel ?? t('deliberation.thread.posting', 'Posting…')) : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={styles.btnCancel} onClick={onCancel}>
            {t('common.cancel', 'Cancel')}
          </button>
        )}
      </div>
      <span className={styles.count}>
        {disclosure ?? t('deliberation.thread.disclosure', 'Comments are public to the community and kept as part of the discussion record.')}
      </span>
    </div>
  );
};

const CommentItem: React.FC<{
  node: CommentNode;
  depth: number;
  currentUserKey: string;
  profiles: ProfileMap;
  trustOf: (pk: string) => TrustState;
  canParticipate: boolean;
  onReply: (parentId: string, text: string, sources: SourceLink[]) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onLike: (id: string) => void | Promise<void>;
  onVote: (id: string, direction: 'up' | 'down') => void | Promise<void>;
  tally: Record<string, VoteTally>;
  voteOf: (id: string) => 'up' | 'down' | null;
  rankOf: (id: string) => number | undefined;
  onFocus: (id: string) => void;
  newCommentId?: string | null;
  newCommentRef?: React.RefCallback<HTMLDivElement>;
  onNewCommentBlur?: (id: string) => void;
  /** id of the "voting is locked" explanation (P15); undefined when the
   *  viewer can participate. Only consumed by the root vote buttons. */
  lockedId?: string;
  /** False in the S42 forum variant: roots get a Like like replies, no cause vote or rank. */
  votable: boolean;
  /** The reply disclosure line (the S42 forum variant and the Causes page). */
  disclosure?: string;
  /** True on an issue's Causes page: counted Agree and Disagree, no hearts, no rank. */
  causesPage: boolean;
}> = ({ node, depth, currentUserKey, profiles, trustOf, canParticipate, onReply, onDelete, onLike, onVote, tally, voteOf, rankOf, onFocus, newCommentId, newCommentRef, onNewCommentBlur, lockedId, votable, disclosure, causesPage }) => {
  const { t, locale } = useI18n();
  const [replying, setReplying] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const isOwn = node.author === currentUserKey && !node.deleted;
  // The Causes page never shows an address for a writer with no public name.
  const name = causesPage && !isOwn && !displayNameFor(profiles[node.author])
    ? t('pathway.causes.aMember', 'A member')
    : displayName(node.author, profiles, isOwn, t('deliberation.you', 'You'));
  const likeCount = node.likes.length;
  const liked = node.likes.includes(currentUserKey);
  const atCap = depth >= DEPTH_CAP;
  const hasChildren = node.children.length > 0;

  // Root-only Causes voting (D4): candidate causes are the ROOT comments.
  const nodeTally = tally[node.id] ?? { up: 0, down: 0 };
  const score = nodeTally.up - nodeTally.down;
  const mine = voteOf(node.id);
  const rank = rankOf(node.id);

  const isNewComment = node.id === newCommentId;
  const [voteFailed, setVoteFailed] = useState(false);
  const react = async (direction: 'up' | 'down') => {
    setVoteFailed(false);
    try {
      await onVote(node.id, direction);
    } catch (err) {
      console.error('[ThreadedDiscussion] Failed to record a reaction to a cause:', err);
      setVoteFailed(true);
    }
  };
  // The forum keeps its own wording; every causes list (the Causes page and the other threads) says it in words.
  const deletedText = votable ? t('pathway.causes.deleted', 'Deleted by its writer') : '[deleted]';

  return (
    <div
      className={`${styles.commentItem} ${depth > 0 ? styles.nested : ''}`}
      ref={isNewComment && newCommentRef ? newCommentRef : undefined}
      tabIndex={isNewComment ? -1 : undefined}
      onBlur={isNewComment && onNewCommentBlur ? () => onNewCommentBlur(node.id) : undefined}
    >
      {depth > 0 && <div className={styles.threadLine} aria-hidden />}
      <div className={styles.commentBody}>
        <div className={styles.commentHeader}>
          <UserIdentity
            name={name}
            countryCode={profiles[node.author]?.country}
            trustState={node.deleted ? undefined : trustOf(node.author)}
            size="sm"
          />
          <span className={styles.timestamp}>{formatDateTime(node.timestamp, locale)}</span>
          {hasChildren && !atCap && (
            <button
              type="button"
              className={styles.collapseBtn}
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? t('deliberation.thread.expand', 'Expand replies') : t('deliberation.thread.collapse', 'Collapse replies')}
            >
              {collapsed ? <><ChevronRight size={16} aria-hidden /> {node.children.length}</> : <ChevronDown size={16} aria-hidden />}
            </button>
          )}
        </div>

        <p className={styles.commentText}>{node.deleted ? deletedText : node.text}</p>

        {!node.deleted && (node.sources?.length ?? 0) > 0 && (
          <SourceLinks sources={node.sources!} className={styles.commentSources} />
        )}

        {!node.deleted && (
          <div className={styles.commentActions}>
            {/* Counts stay readable for someone who cannot take part: aria-disabled, not disabled (faded). */}
            {causesPage ? (!node.parentId && (
              <div className={styles.reactGroup} role="group" aria-label={t('pathway.causes.group', 'Agree or disagree with this cause')}>
                <button type="button" className={`${styles.reactBtn} ${mine === 'up' ? styles.voteOn : ''}`}
                  aria-pressed={mine === 'up'} aria-disabled={!canParticipate || undefined} aria-describedby={lockedId}
                  onClick={() => { if (canParticipate) void react('up'); }}>
                  <ThumbsUp size={16} aria-hidden /> {t('pathway.causes.agreeCount', 'Agree · {n}', { n: nodeTally.up })}
                </button>
                <button type="button" className={`${styles.reactBtn} ${mine === 'down' ? styles.voteOn : ''}`}
                  aria-pressed={mine === 'down'} aria-disabled={!canParticipate || undefined} aria-describedby={lockedId}
                  onClick={() => { if (canParticipate) void react('down'); }}>
                  <ThumbsDown size={16} aria-hidden /> {t('pathway.causes.disagreeCount', 'Disagree · {n}', { n: nodeTally.down })}
                </button>
              </div>
            )) : !node.parentId && votable ? (
              <>
                <div className={styles.voteGroup} role="group" aria-label={t('causes.vote.group', 'Vote on this cause')}>
                  <button type="button" className={`${styles.voteBtn} ${mine === 'up' ? styles.voteOn : ''}`}
                    aria-pressed={mine === 'up'} disabled={!canParticipate} aria-describedby={lockedId}
                    onClick={() => onVote(node.id, 'up')}
                    aria-label={t('causes.vote.up', 'Vote up: this is a real cause')}>
                    <ThumbsUp size={16} aria-hidden />
                  </button>
                  <span className={styles.voteScore} aria-label={t('causes.vote.score', 'Net score {n}', { n: score })}>{score > 0 ? `+${score}` : score}</span>
                  <button type="button" className={`${styles.voteBtn} ${mine === 'down' ? styles.voteOn : ''}`}
                    aria-pressed={mine === 'down'} disabled={!canParticipate} aria-describedby={lockedId}
                    onClick={() => onVote(node.id, 'down')}
                    aria-label={t('causes.vote.down', 'Vote down: this is not a real cause')}>
                    <ThumbsDown size={16} aria-hidden />
                  </button>
                </div>
                {rank != null && (
                  <span className={styles.rankChip}>{t('causes.rank', '#{n}', { n: rank })}</span>
                )}
              </>
            ) : (
              <button
                type="button"
                className={`${styles.actionBtn} ${liked ? styles.liked : ''}`}
                onClick={() => onLike(node.id)}
                aria-pressed={liked}
              >
                {/* Visible "Like" label matches the labeled Reply/Delete neighbors (D5);
                    aria-pressed carries state, so no separate aria-label. */}
                <Heart size={16} fill={liked ? 'currentColor' : 'none'} aria-hidden /> {t('deliberation.thread.like', 'Like')}{likeCount > 0 && <span> ({likeCount})</span>}
              </button>
            )}
            {canParticipate && (
              <button type="button" className={styles.actionBtn} onClick={() => setReplying((v) => !v)}>
                <Reply size={16} aria-hidden /> {t('deliberation.thread.reply', 'Reply')}
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                onClick={() => onDelete(node.id)}
              >
                <Trash2 size={16} aria-hidden /> {t('deliberation.thread.delete', 'Delete')}
              </button>
            )}
          </div>
        )}
        {voteFailed && (
          <p className={styles.composeError} role="alert">{t('pathway.causes.voteFailed', 'That did not work. Try again.')}</p>
        )}

        {replying && (
          <Composer
            placeholder={t('deliberation.thread.replyPlaceholder', 'Reply to {name}…', { name })}
            submitLabel={t('deliberation.thread.reply', 'Reply')}
            autoFocus
            disclosure={disclosure}
            enterPosts={votable}
            buttonOnly={causesPage}
            allowSources={votable}
            onCancel={() => setReplying(false)}
            onSubmit={async (text, sources) => { await onReply(node.id, text, sources); setReplying(false); }}
          />
        )}
      </div>

      {!collapsed && hasChildren && (
        atCap ? (
          <button type="button" className={styles.continueBtn} onClick={() => onFocus(node.id)}>
            <CornerDownRight size={16} aria-hidden /> {t('deliberation.thread.continue', 'Continue this thread ({n}) →', { n: node.children.length })}
          </button>
        ) : (
          <div className={styles.children}>
            {node.children.map((child) => (
              <CommentItem
                key={child.id}
                node={child}
                depth={depth + 1}
                currentUserKey={currentUserKey}
                profiles={profiles}
                trustOf={trustOf}
                canParticipate={canParticipate}
                onReply={onReply}
                onDelete={onDelete}
                onLike={onLike}
                onVote={onVote}
                tally={tally}
                voteOf={voteOf}
                rankOf={rankOf}
                onFocus={onFocus}
                newCommentId={newCommentId}
                newCommentRef={newCommentRef}
                onNewCommentBlur={onNewCommentBlur}
                votable={votable}
                disclosure={disclosure}
                causesPage={causesPage}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
};

interface ThreadedDiscussionProps {
  /** The resolved discussion sub-contract id (caller owns useFlowContract). */
  contractId: string;
  /** When known, drives the verified-shield via per-author trust; omit on the collab surface. */
  communityId?: string;
  /** Whether the current user may post/reply (gated upstream). */
  canParticipate: boolean;
  /** Empty-state body copy. */
  emptyHint?: string;
  /** Fires whenever the computed five-band Causes status changes (S35 D6),
   *  so a caller (e.g. the page header subtitle) can mirror it without a
   *  second comments/votes fetch. */
  onStatus?: (status: DiscussionStatus) => void;
  /**
   * S42 — `'causes'` (default) is the Causes stage: root comments are voted up
   * or down and ranked. `'forum'` is the beta's shared forum: plain post →
   * reply → like, with forum wording and no vote, rank or vote hint.
   */
  variant?: 'causes' | 'forum';
  /**
   * Set only by an issue's Causes page, with who may act on causes there. The
   * other users of the default variant (write-together drafts, the collab
   * DiscussionFlow) and the forum leave it out.
   */
  causesPage?: { rule: StageRule };
}

/**
 * One plain Reddit-style threaded chat for a discussion contract: post → reply →
 * heart, Top/Newest sort, indent-to-cap then "Continue this thread →". No
 * categories, no participation gate — discussion is conversation, not a threshold.
 */
const ThreadedDiscussion: React.FC<ThreadedDiscussionProps> = ({ contractId, communityId, canParticipate, emptyHint, onStatus, variant = 'causes', causesPage }) => {
  const t = useT();
  const tn = useTn();
  const votable = variant !== 'forum';
  const onCausesPage = !!causesPage;
  const disclosure = votable
    ? undefined
    : t('beta.forum.disclosure', 'Anyone can read your post, even without an account.');
  const replyDisclosure = onCausesPage
    ? t('pathway.causes.replyDisclosure', 'Anyone who can read this issue sees your reply and your name. Deleting takes it off the page; the issue\'s record keeps it.')
    : disclosure;
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = (useAppSelector((s) => s.communities.profiles) || {}) as ProfileMap;
  const currentUserKey = publicKey || '';
  const { showAlert, showConfirm, alertElement } = useAlert();
  const trust = useCommunityTrust(communityId);
  const { isOrganization } = useOrganization();

  const [flat, setFlat] = useState<Comment[]>([]);
  const [votes, setVotes] = useState<CommentVote[]>([]);
  // D5 fix-round: `onStatus` must not fire on the empty initial state — that
  // would compute a status off zero comments/votes and flash "New" in a host
  // header's subtitle before the first real fetch lands.
  const [loaded, setLoaded] = useState(false);
  // The first read failed: say so with a retry, never "No posts yet" (that is for a read that
  // answered with none).
  const [loadError, setLoadError] = useState<unknown>(null);
  const [sort, setSort] = useState<SortMode>('top');
  const [showVoteHint, setShowVoteHint] = useState(() => !getHintSeen('causesVoteHint'));
  const [focusRootId, setFocusRootId] = useState<string | null>(null);
  const [postedStatus, setPostedStatus] = useState('');
  const lockedId = useId();
  const [newCommentId, setNewCommentId] = useState<string | null>(null);
  const newCommentElRef = useRef<HTMLDivElement | null>(null);
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const newCommentRefCallback: React.RefCallback<HTMLDivElement> = useCallback((el) => {
    newCommentElRef.current = el;
  }, []);

  // Clear any pending announcement timer on unmount.
  useEffect(() => () => {
    if (announceTimer.current) clearTimeout(announceTimer.current);
  }, []);

  const refresh = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    try {
      const [list, v] = await Promise.all([
        api.getComments(serverUrl, publicKey, contractId),
        api.getCommentVotes(serverUrl, publicKey, contractId).catch(() => []),
      ]);
      setFlat(list);
      setVotes(v);
      setLoaded(true);
      setLoadError(null);
    } catch (err) {
      console.error('[ThreadedDiscussion] Failed to fetch comments:', err);
      setLoadError(err);
    }
  }, [serverUrl, publicKey, contractId]);

  useLoadWhenReady(refresh);
  // Real contracts: no refetch after any write below — this SSE listener is
  // the only thing that refreshes afterward (for this contract's own write
  // confirmation event same as anyone else's). Demo contracts emit no
  // events at all, so each handler below falls back to a direct refetch.
  useContractSync(contractId, refresh);

  // Move focus to the newly-posted comment after refresh settles. A short
  // timeout (not rAF — rAF is throttled in backgrounded tabs) lets React commit
  // the ref + paint before we focus the scrolled-to element.
  useEffect(() => {
    if (!newCommentId) return;
    const id = setTimeout(() => {
      newCommentElRef.current?.focus();
    }, 50);
    return () => clearTimeout(id);
  }, [newCommentId]);

  // When the new comment loses focus, drop newCommentId so it no longer carries
  // tabIndex=-1 (no ordinary comment retains the attribute between posts). Only
  // clear if THIS comment is still the target — a newer post may have already
  // set a different id (its blur must not clobber the newer target).
  const handleNewCommentBlur = useCallback((blurredId: string) => {
    setNewCommentId((cur) => (cur === blurredId ? null : cur));
  }, []);

  const handleTopLevel = useCallback(async (text: string, sources: SourceLink[]) => {
    if (!serverUrl || !publicKey || !contractId) return;
    // Clear any prior status/focus before posting.
    if (announceTimer.current) clearTimeout(announceTimer.current);
    setPostedStatus('');
    const result = await api.addComment(serverUrl, publicKey, contractId, text, null, undefined, sources);
    // Demo contracts emit no SSE events — refetch directly, the only way a
    // demo write ever reconciles. Real contracts rely on useContractSync
    // above (fires from this same write's own confirmation event).
    if (isDemoDataMode()) await refresh();
    // Identify the new comment: the contract returns its new id directly as
    // part of the write's own result (not a second read), so this resolves
    // immediately regardless of whether the SSE-driven refresh above has
    // landed in `flat` yet.
    const returnedId = typeof result === 'string'
      ? result
      : result && typeof result === 'object' && 'id' in result
        ? String((result as { id: unknown }).id)
        : null;
    if (returnedId) {
      setNewCommentId(returnedId);
    } else {
      // Fallback: the newest root-level comment by timestamp is ours
      setFlat((prev) => {
        const latest = [...prev].filter((c) => !c.parentId).sort((a, b) => b.timestamp - a.timestamp)[0];
        if (latest) setNewCommentId(latest.id);
        return prev;
      });
    }
    // Announce on a separate commit so AT re-fires even on identical repeat
    // posts: the '' reset above and this set must land in distinct DOM commits.
    announceTimer.current = setTimeout(() => {
      setPostedStatus(onCausesPage
        ? t('pathway.causes.added', 'Your cause is added.')
        : votable ? t('deliberation.thread.posted', 'Comment posted') : t('beta.forum.posted', 'Posted'));
      // On the Causes page the line is visible: it goes again after a few seconds.
      if (onCausesPage) announceTimer.current = setTimeout(() => setPostedStatus(''), STATUS_SHOWN_MS);
    }, 60);
  }, [serverUrl, publicKey, contractId, refresh, t, votable, onCausesPage]);

  const handleReply = useCallback(async (parentId: string, text: string, sources: SourceLink[]) => {
    if (!serverUrl || !publicKey || !contractId) return;
    await api.addComment(serverUrl, publicKey, contractId, text, parentId, undefined, sources);
    if (isDemoDataMode()) await refresh();
  }, [serverUrl, publicKey, contractId, refresh]);

  const handleDelete = useCallback(async (id: string) => {
    if (!serverUrl || !publicKey || !contractId) return;
    // S43 (critique): a post is gone for good; the forum asks first.
    if (!votable) {
      const ok = await showConfirm(
        t('beta.forum.deleteBody', 'Delete this post? You cannot undo this.'),
        { title: t('beta.forum.deleteTitle', 'Delete post'), confirmLabel: t('common.delete', 'Delete'), destructive: true },
      );
      if (!ok) return;
    }
    if (onCausesPage) {
      const isReply = !!flat.find((c) => c.id === id)?.parentId;
      const ok = await showConfirm(
        t('pathway.causes.deleteBody', 'It goes off the page for everyone. The issue\'s record keeps it. You cannot undo this.'),
        {
          title: isReply
            ? t('pathway.causes.deleteReplyTitle', 'Delete this reply?')
            : t('pathway.causes.deleteTitle', 'Delete this cause?'),
          confirmLabel: t('common.delete', 'Delete'),
          destructive: true,
        },
      );
      if (!ok) return;
    }
    try {
      await api.deleteComment(serverUrl, publicKey, contractId, id);
    } catch (err) {
      if (!onCausesPage) throw err;
      console.error('[ThreadedDiscussion] Failed to delete:', err);
      void showAlert(t('pathway.causes.deleteFailed', 'It was not deleted. Try again.'));
      return;
    }
    if (isDemoDataMode()) await refresh();
  }, [serverUrl, publicKey, contractId, refresh, votable, onCausesPage, flat, showAlert, showConfirm, t]);

  const handleLike = useCallback(async (id: string) => {
    if (!serverUrl || !publicKey || !contractId) return;
    await api.likeComment(serverUrl, publicKey, contractId, id);
    if (isDemoDataMode()) await refresh();
  }, [serverUrl, publicKey, contractId, refresh]);

  const handleVote = useCallback(async (id: string, direction: 'up' | 'down') => {
    if (!serverUrl || !publicKey || !contractId) return;
    const current = myVote(votes, publicKey, id);
    const next = current === direction ? 'none' : direction; // tap again to clear
    await api.voteComment(serverUrl, publicKey, contractId, id, next);
    if (isDemoDataMode()) await refresh();
  }, [serverUrl, publicKey, contractId, votes, refresh]);

  const tally = useMemo(() => tallyVotes(votes), [votes]);

  // Five-band Causes status (S35 D6): mirrored up to the caller so the page
  // header can show it without a second comments/votes fetch. Gated on
  // `loaded` (D5 fix-round) — otherwise this fires once on mount with `flat`/
  // `votes` still at their empty initial state, and a host header's subtitle
  // flashes "New" before the first real fetch lands.
  useEffect(() => {
    if (!loaded) return;
    if (onStatus) onStatus(computeDiscussionStatus(flat, votes));
  }, [loaded, flat, votes, onStatus]);

  const ranks = useMemo(() => rankCauses(flat, votes), [flat, votes]);
  // Rank chips are noise on an unvoted root — only show for roots carried into
  // Solutions (rank ≤ TOP_CAUSES_CARRIED) that have at least one vote either way.
  const rankById = useMemo(() => {
    const m: Record<string, number> = {};
    ranks.forEach((r) => {
      if (r.up + r.down > 0 && r.rank <= TOP_CAUSES_CARRIED) m[r.comment.id] = r.rank;
    });
    return m;
  }, [ranks]);
  const voteOf = useCallback((id: string) => myVote(votes, currentUserKey, id), [votes, currentUserKey]);
  const rankOf = useCallback((id: string) => rankById[id], [rankById]);

  const tree = useMemo(() => buildTree(flat, sort, tally, votable), [flat, sort, tally, votable]);
  const liveCount = useMemo(() => flat.filter((c) => !c.deleted).length, [flat]);
  const visibleRoots = useMemo(() => {
    if (!focusRootId) return tree;
    const find = (nodes: CommentNode[]): CommentNode | null => {
      for (const n of nodes) {
        if (n.id === focusRootId) return n;
        const f = find(n.children);
        if (f) return f;
      }
      return null;
    };
    const focused = find(tree);
    return focused ? [focused] : tree;
  }, [tree, focusRootId]);

  // Polite live region for announcements (WCAG 4.1.3). Screen readers only,
  // except on the Causes page, where the line is shown under the composer.
  const statusLine = (
    <span
      className={onCausesPage ? styles.addedStatus : styles.srOnly}
      aria-live="polite"
      aria-atomic="true"
    >
      {postedStatus}
    </span>
  );
  const causeCount = flat.filter((c) => !c.parentId && !c.deleted).length;

  return (
    <div className={styles.container}>
      {!onCausesPage && statusLine}

      {canParticipate && causesPage ? (
        <Composer
          placeholder={t('pathway.causes.placeholder', 'What causes this problem? One cause per post.')}
          submitLabel={t('pathway.causes.add', 'Add cause')}
          busyLabel={t('pathway.causes.adding', 'Adding…')}
          onSubmit={handleTopLevel}
          disclosure={t('pathway.causes.disclosure', 'Anyone who can read this issue sees your cause and your name. Deleting takes it off the page; the issue\'s record keeps it.')}
          buttonOnly
        />
      ) : canParticipate ? (
        <Composer
          placeholder={votable
            ? t('causes.composer.placeholder', 'What is causing this problem?')
            : t('beta.forum.placeholder', 'What do you want to say?')}
          submitLabel={votable ? t('deliberation.thread.comment', 'Comment') : t('beta.forum.post', 'Post')}
          onSubmit={handleTopLevel}
          disclosure={disclosure}
          enterPosts={votable}
          allowSources={votable}
        />
      ) : (
        <p id={lockedId} className={styles.lockedNote}>
          {/* The reason that applies: under "anyone" only an organisation is kept out. */}
          {causesPage
            ? (isOrganization || causesPage.rule === 'anyone'
              ? t('gate.org.title', 'Organisations don’t take part here')
              : causesPage.rule === 'verified'
              ? t('pathway.causes.lockedVerified', 'Only verified members of this community can add causes and agree or disagree with them.')
              : t('pathway.causes.lockedMembers', 'Only members of this community can add causes and agree or disagree with them.'))
            : votable
            ? t('causes.vote.locked', 'Voting on causes is open to verified community members.')
            : t('beta.forum.locked', 'Sign in to post in the forum.')}
        </p>
      )}

      {onCausesPage && statusLine}

      <div className={styles.toolbar}>
        <span className={styles.count}>
          {onCausesPage
            ? tn('pathway.causes.count', causeCount, { one: '{n} cause', other: '{n} causes' })
            : votable
            ? t(liveCount === 1 ? 'deliberation.thread.count.one' : 'deliberation.thread.count.many',
                liveCount === 1 ? '1 comment' : '{n} comments', { n: liveCount })
            : t(liveCount === 1 ? 'beta.forum.count.one' : 'beta.forum.count.many',
                liveCount === 1 ? '1 post' : '{n} posts', { n: liveCount })}
        </span>
        {/* S43 (critique): a sort toggle over one or two posts is noise; the forum shows it from three. */}
        {(votable || liveCount >= 3) && (
          <SegmentedControl<SortMode>
            options={[
              { value: 'top', label: onCausesPage ? t('pathway.causes.sortTop', 'Most agreed') : t('deliberation.thread.sortTop', 'Top') },
              { value: 'newest', label: t('deliberation.thread.sortNewest', 'Newest') },
            ]}
            value={sort}
            onChange={setSort}
            wrap
            ariaLabel={onCausesPage ? t('pathway.causes.sortLabel', 'Sort causes') : votable ? t('deliberation.thread.sortLabel', 'Sort comments') : t('beta.forum.sortLabel', 'Sort posts')}
          />
        )}
      </div>

      {focusRootId && (
        <button type="button" className={styles.backBtn} onClick={() => setFocusRootId(null)}>
          <ArrowLeft size={16} aria-hidden /> {onCausesPage ? t('pathway.causes.back', 'Back to all causes') : t('deliberation.thread.back', 'Back to full discussion')}
        </button>
      )}

      {/* F6: the vote hint only makes sense above a list the viewer can
          actually vote on — an empty discussion, or a viewer who can't
          participate, never shows it. */}
      {votable && showVoteHint && canParticipate && visibleRoots.length > 0 && (
        <Banner
          tone="info"
          onDismiss={() => { markHintSeen('causesVoteHint'); setShowVoteHint(false); }}
          dismissLabel={t('common.dismiss', 'Dismiss')}
        >
          {onCausesPage
            ? t('pathway.causes.hint', 'Agree if you think this really causes the problem. Disagree if you think it does not.')
            : t('causes.hint', "Vote up if this is a real driver of the problem, down if it isn't.")}
        </Banner>
      )}

      {loadError && !loaded ? (
        <ErrorState
          compact
          message={onCausesPage
            ? t('pathway.causes.loadFailed', 'The causes did not load. {detail}', { detail: errorText(loadError, t) })
            : t('deliberation.thread.loadFailed', 'The posts did not load. {detail}', { detail: errorText(loadError, t) })}
          onRetry={() => { void refresh(); }}
        />
      ) : visibleRoots.length === 0 ? (
        <EmptyState
          compact
          icon={<MessageSquare size={28} aria-hidden />}
          title={onCausesPage
            ? t('pathway.causes.emptyTitle', 'No causes yet')
            : votable ? t('deliberation.thread.emptyTitle', 'No comments yet') : t('beta.forum.emptyTitle', 'No posts yet')}
          message={onCausesPage
            ? t('pathway.causes.emptyBody', 'What causes this problem? Add the first cause.')
            : emptyHint || t('deliberation.thread.empty', 'Start the conversation about this problem.')}
        />
      ) : (
        <div className={styles.commentList}>
          {visibleRoots.map((node) => (
            <CommentItem
              key={node.id}
              node={node}
              depth={0}
              currentUserKey={currentUserKey}
              profiles={profiles}
              trustOf={trust.trustOf}
              canParticipate={canParticipate}
              onReply={handleReply}
              onDelete={handleDelete}
              onLike={handleLike}
              onVote={handleVote}
              tally={tally}
              voteOf={voteOf}
              rankOf={rankOf}
              onFocus={setFocusRootId}
              newCommentId={newCommentId}
              newCommentRef={newCommentRefCallback}
              onNewCommentBlur={handleNewCommentBlur}
              lockedId={canParticipate ? undefined : lockedId}
              votable={votable}
              disclosure={replyDisclosure}
              causesPage={onCausesPage}
            />
          ))}
        </div>
      )}
      {alertElement}
    </div>
  );
};

export default ThreadedDiscussion;
