import React, { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Reply, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchCommunityMembers } from '../../store/slices/communitiesSlice';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useOrganization } from '../../hooks/useOrganization';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { useHeldBack } from '../../hooks/useHeldBack';
import { useDraft } from '../../hooks/useDraft';
import { usePersonNames } from '../../hooks/usePersonNames';
import { useLoadWhenReady } from '../../hooks/useLoadWhenReady';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { clearDraft, draftForms, hasText, readDraft } from '../../services/drafts';
import { pageStatus } from '../../services/liveSync';
import { isDemoDataMode } from '../../services/dataMode';
import { errorText } from '../../services/errorText';
import { failureText, settleWrite, writeOutcome, type Settled } from '../../services/lostAnswer';
import { readOrder } from '../../services/pathway/readOrder';
import { isPostedCause } from '../../services/pathway/causeDraft';
import { resolveInitiativeStageContract } from '../../services/contracts/initiative';
import type { StageRule, TrustState } from '../../services/trust';
import type { Step } from '../../types/pathway';
import { ContextCard, DiscardDraftDialog, ErrorState, Modal, NewItemsPill, SourceLinks, SourcesInput, UserIdentity } from '../shared';
import { useAlert } from '../shared/useAlert';
import * as api from '../collaboration/flows/discussion/discussionApi';
import type { Comment, CommentVote } from '../collaboration/flows/discussion/discussionApi';
import { useContractSync } from '../collaboration/flows/shared/useContractSync';
import { useFlowContract } from '../collaboration/flows/shared/useFlowContract';
import { causeCounts, myVote, orderCauses, repliesByCause, tallyVotes, type CauseSort, type VoteTally } from '../../utils/causes';
import { computeDiscussionStatus, type DiscussionStatus } from '../../utils/discussionStatus';
import { formatDateTime } from '../../utils/formatDateTime';
import { checkSources, type SourceLink } from '../../utils/sources';
import { BOX, msgText } from '../../services/pathway/progressMessages';
import { useJoinPath } from './nowNext/join';
import styles from './CausesSection.module.scss';

// How long "Your cause is added." stays on screen under the button.
const ADDED_SHOWN_MS = 6000;
// How long the page waits for a cause it just added to arrive before it gives up moving focus to it.
const FOCUS_WAIT_MS = 15_000;

const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
const stepAt = (step: Step) => STEPS.indexOf(step);

/** "4 causes · 6 replies", for the section's heading (IssueSection's count). */
export interface CauseCounts {
  causes: number;
  replies: number;
}

/**
 * What the list lets people do.
 * - `open`: add, agree, disagree, reply, delete (Causes and Solutions).
 * - `closedStep`: someone moved the issue to the vote while this page still
 *   shows the earlier step: "This step is closed. You can still read it.", the
 *   buttons stay where they were but do nothing, and a draft is kept.
 * - `closedVote`: from the Vote on: no composer and no buttons, "Causes closed
 *   when the vote started.", the counts as words.
 * - `readOnly`: no buttons and no line (an issue still at Problem).
 */
type CausesMode = 'open' | 'closedStep' | 'closedVote' | 'readOnly';

interface DraftForm {
  text: string;
  sources: SourceLink[];
}
const EMPTY_FORM: DraftForm = { text: '', sources: [{ url: '' }] };

const REPLY = 'reply.';

/** A draft's words to copy, its links included. */
const draftWords = (draft: DraftForm): string =>
  [draft.text, ...draft.sources.map((s) => [s.label, s.url].filter(Boolean).join(' '))].filter((line) => line.trim()).join('\n');

/**
 * A cause or a reply being sent, until its words change (services/lostAnswer.ts). The list keeps it, not the
 * sheet: the person may close the sheet to look, and press again after that.
 */
interface Posting {
  text: string;
  /** The comments on the page at the first press: a post among them is an earlier one. */
  known: Set<string>;
  /** The error of a send that may have been saved. */
  lost: unknown;
}
/** A post that was not sent, or nobody knows. */
interface NotPosted {
  settled: Settled<unknown>;
  err: unknown;
}

const sameId = (a: string, b: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** The new item's id from a write's answer: the id (real) or the stored item (demo). */
function idFrom(result: unknown): string | null {
  if (typeof result === 'string' && result) return result;
  if (result && typeof result === 'object' && 'id' in result) return String((result as { id: unknown }).id);
  return null;
}

// ─── Composer ────────────────────────────────────────────────────────────────

/** What a post answers, shown right above the text: the problem for a cause, the cause for a reply. */
export interface WritingAbout {
  /** The card's first line: the problem's title, or "{name}'s cause". */
  title: string;
  /** The problem's text, or the cause's. */
  text: string;
  /** The card's name for screen readers ("The problem", "The cause you reply to"). */
  label: string;
}

interface ComposerProps {
  /** Drafts are kept per issue (`gloki.draft.{draftKey}.{form}`). */
  draftKey: string;
  form: string;
  /** The sheet's title: "Add a cause", "Reply". */
  title: string;
  /** What the post answers, right above the text, so a phone's keyboard leaves it in sight. */
  about: WritingAbout | null;
  /** The text's label: "Your cause", "Your reply". */
  fieldLabel: string;
  placeholder: string;
  submitLabel: string;
  busyLabel: string;
  disclosure: string;
  failedText: string;
  /** Said in the sheet when the step closed under the writer. */
  blockedText: string;
  allowSources: boolean;
  /** The step closed under the writer: the text stays, nothing is sent. */
  blocked: boolean;
  /** Changes to move focus to the text again (the box's "Add a cause"). */
  focusKey?: number;
  /** Null once it is posted. */
  onSubmit: (text: string, sources: SourceLink[]) => Promise<NotPosted | null>;
  /** After a send that worked, or "Cancel" (asking first when there is text; not after "could not confirm" or once the step closed, when the text is kept). */
  onClose: (sent: boolean) => void;
}

/**
 * A cause's or a reply's writing sheet (Modal `fullScreen`: on a phone it fills
 * the screen above the keyboard). From the top: what the post answers, the
 * text, sources, a short line on who sees it; the send button stays above the
 * keyboard. The text is kept in the tab while it is written (useDraft): a
 * reload, Cancel or a closed step loses nothing. Enter makes a new line; only
 * the button sends. Closing with text asks first, while it can still be sent.
 */
const Composer: React.FC<ComposerProps> = ({
  draftKey, form, title, about, fieldLabel, placeholder, submitLabel, busyLabel, disclosure, failedText, blockedText, allowSources, blocked, focusKey, onSubmit, onClose,
}) => {
  const { t } = useI18n();
  const draft = useDraft<DraftForm>(draftKey, form, EMPTY_FORM);
  const [showSources, setShowSources] = useState(() => draft.value.sources.some((s) => (s.url + (s.label ?? '')).trim() !== ''));
  const [sending, setSending] = useState(false);
  // Presses of the button with a wrong source: `SourcesInput` says so at the row.
  const [sourceTry, setSourceTry] = useState(0);
  // `unsure`: it may have been saved, and the person is told to look at the page.
  const [failed, setFailed] = useState<{ text: string; unsure: boolean } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const disclosureId = useId();

  // The sheet focuses itself when it opens (Modal); the text takes the focus after it.
  useEffect(() => {
    area.current?.focus();
  }, []);
  useEffect(() => {
    if (!focusKey) return;
    area.current?.focus();
  }, [focusKey]);

  const text = draft.value.text;
  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending || blocked) return;
    const links = checkSources(draft.value.sources);
    if (links.bad.length > 0) {
      setSourceTry((n) => n + 1);
      return;
    }
    setSending(true);
    setFailed(null);
    const not = await onSubmit(trimmed, links.sources);
    if (not) {
      console.error('[CausesSection] A post was not sent:', not.err);
      const unsure = not.settled.state === 'unknown';
      setFailed({ text: unsure ? failureText(not.settled, not.err, t) : failedText, unsure });
      setSending(false);
      return;
    }
    draft.clear();
    onClose(true);
  };
  const close = () => {
    // On its way already: nothing can be discarded any more.
    if (sending) return;
    // The list is behind this sheet: they get there without giving up their words, which wait for them.
    // Once the step has closed nothing can be sent any more, and the list shows the words to copy.
    if (failed?.unsure || blocked) onClose(false);
    else draft.requestClose(() => onClose(false));
  };

  return (
    <>
      <Modal
        isOpen
        onClose={close}
        fullScreen
        closeOnBackdrop={false}
        title={title}
        closeLabel={t('common.close', 'Close')}
        footer={(
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => void submit()}
            disabled={!text.trim() || blocked}
            aria-busy={sending || undefined}
          >
            {sending ? busyLabel : submitLabel}
          </button>
        )}
      >
        <div className={styles.composer}>
          {blocked && <p className={styles.warning} role="status">{blockedText}</p>}
          {about && (
            <ContextCard title={about.title} body={about.text} ariaLabel={about.label} titleAs="p" lines={5} className={styles.about} />
          )}
          <label htmlFor={fieldId} className={styles.fieldLabel}>{fieldLabel}</label>
          <textarea
            ref={area}
            id={fieldId}
            className={styles.textarea}
            rows={4}
            placeholder={placeholder}
            aria-describedby={disclosureId}
            value={text}
            // What is written while the post is on its way would not go with it.
            readOnly={sending}
            onChange={(e) => draft.setValue((was) => ({ ...was, text: e.target.value }))}
          />
          {allowSources && (showSources ? (
            <div inert={sending}>
              <SourcesInput
                value={draft.value.sources}
                onChange={(sources) => draft.setValue((was) => ({ ...was, sources }))}
                label={t('deliberation.thread.sourcesLabel', 'Sources')}
                attempt={sourceTry}
              />
            </div>
          ) : (
            <button type="button" className={styles.textBtn} disabled={sending} onClick={() => setShowSources(true)}>
              {t('deliberation.thread.addSources', '+ Add sources')}
            </button>
          ))}
          {failed && <p className={styles.error} role="alert">{failed.text}</p>}
          <p id={disclosureId} className={styles.disclosure}>{disclosure}</p>
        </div>
      </Modal>
      <DiscardDraftDialog {...draft.discardDialog} />
    </>
  );
};

// ─── One cause, with its replies ─────────────────────────────────────────────

interface CauseItemProps {
  cause: Comment;
  replies: Comment[];
  first: boolean;
  me: string;
  draftKey: string;
  tally: VoteTally;
  mine: 'up' | 'down' | null;
  mode: CausesMode;
  canParticipate: boolean;
  /** The id of the line that says why someone cannot take part (or that the step closed). */
  whyId?: string;
  name: (id: string) => string;
  countryOf: (id: string) => string | undefined;
  trustOf: (id: string) => TrustState;
  register: (id: string, el: HTMLElement | null) => void;
  onReact: (id: string, direction: 'up' | 'down') => Promise<void>;
  onDelete: (id: string, isReply: boolean) => void;
  onReply: (causeId: string, text: string, sources: SourceLink[]) => Promise<NotPosted | null>;
  /** The reply sheet opens. */
  onReplyOpened: (causeId: string) => void;
  /** After the reply sheet closes (sent or not): the list moves the focus to a sent reply. */
  onReplyClosed: (sent: boolean) => void;
}

const CauseItem: React.FC<CauseItemProps> = ({
  cause, replies, first, me, draftKey, tally, mine, mode, canParticipate, whyId, name, countryOf, trustOf, register, onReact, onDelete, onReply, onReplyOpened, onReplyClosed,
}) => {
  const { t, locale } = useI18n();
  const replyForm = `${REPLY}${cause.id}`;
  // A reply that was being written (before a reload) waits behind "Continue your reply".
  const [replying, setReplying] = useState(false);
  const replyKept = !replying && hasText(readDraft(draftKey, replyForm));
  const [pending, setPending] = useState<'up' | 'down' | null>(null);
  const [failed, setFailed] = useState(false);
  const replyBtn = useRef<HTMLButtonElement>(null);

  const controls = mode === 'open' || mode === 'closedStep';
  const acts = mode === 'open' && canParticipate;

  const react = async (direction: 'up' | 'down') => {
    if (!acts || pending) return;
    setPending(direction);
    setFailed(false);
    try {
      await onReact(cause.id, direction);
    } catch (err) {
      console.error('[CausesSection] An agreement was not recorded:', err);
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  const byline = (item: Comment) => (
    <div className={styles.byline}>
      <UserIdentity name={name(item.author)} countryCode={countryOf(item.author)} trustState={trustOf(item.author)} size="sm" />
      <span className={styles.time}>{formatDateTime(item.timestamp, locale)}</span>
    </div>
  );

  return (
    <li className={styles.item}>
      <article
        ref={(el) => register(cause.id, el)}
        tabIndex={-1}
        className={styles.cause}
        data-pathway={first ? 'first-item' : undefined}
      >
        {cause.deleted ? (
          <p className={styles.deleted}>{t('pathway.causes.deleted', 'Deleted by its writer')}</p>
        ) : (
          <>
            {byline(cause)}
            <p className={styles.text}>{cause.text}</p>
            {(cause.sources?.length ?? 0) > 0 && <SourceLinks sources={cause.sources!} className={styles.sources} />}
            {controls ? (
              <div className={styles.actions}>
                <div className={styles.reactGroup} role="group" aria-label={t('pathway.causes.group', 'Agree or disagree with this cause')}>
                  {(['up', 'down'] as const).map((direction) => (
                    <button
                      key={direction}
                      type="button"
                      className={`${styles.reactBtn} ${mine === direction ? styles.reactOn : ''}`}
                      aria-pressed={mine === direction}
                      aria-disabled={!acts || undefined}
                      aria-busy={pending === direction || undefined}
                      aria-describedby={acts ? undefined : whyId}
                      onClick={() => void react(direction)}
                    >
                      {direction === 'up' ? <ThumbsUp size={16} aria-hidden /> : <ThumbsDown size={16} aria-hidden />}
                      {direction === 'up'
                        ? t('pathway.causes.agreeN', 'Agree {n}', { n: tally.up })
                        : t('pathway.causes.disagreeN', 'Disagree {n}', { n: tally.down })}
                    </button>
                  ))}
                </div>
                {acts && (
                  <button
                    ref={replyBtn}
                    type="button"
                    className={styles.textBtn}
                    aria-expanded={replying}
                    onClick={() => {
                      setReplying(true);
                      onReplyOpened(cause.id);
                    }}
                  >
                    <Reply size={16} aria-hidden /> {replyKept
                      ? t('pathway.causes.continueReply', 'Continue your reply')
                      : t('deliberation.thread.reply', 'Reply')}
                  </button>
                )}
                {acts && sameId(cause.author, me) && (
                  <button type="button" className={`${styles.textBtn} ${styles.deleteBtn}`} onClick={() => onDelete(cause.id, false)}>
                    <Trash2 size={16} aria-hidden /> {t('deliberation.thread.delete', 'Delete')}
                  </button>
                )}
              </div>
            ) : (
              <p className={styles.counts}>
                <span>{t('pathway.causes.agreeN', 'Agree {n}', { n: tally.up })}</span>
                <span aria-hidden="true"> · </span>
                <span>{t('pathway.causes.disagreeN', 'Disagree {n}', { n: tally.down })}</span>
              </p>
            )}
            {failed && <p className={styles.error} role="alert">{t('pathway.causes.voteFailed', 'That did not work. Try again.')}</p>}
          </>
        )}
      </article>

      {replies.length > 0 && (
        <ul className={styles.replies} aria-label={t('pathway.causes.repliesLabel', 'Replies')}>
          {replies.map((reply) => (
            <li key={reply.id} ref={(el) => register(reply.id, el)} tabIndex={-1} className={styles.reply}>
              {byline(reply)}
              <p className={styles.text}>{reply.text}</p>
              {(reply.sources?.length ?? 0) > 0 && <SourceLinks sources={reply.sources!} className={styles.sources} />}
              {mode === 'open' && canParticipate && sameId(reply.author, me) && (
                <div className={styles.actions}>
                  <button type="button" className={`${styles.textBtn} ${styles.deleteBtn}`} onClick={() => onDelete(reply.id, true)}>
                    <Trash2 size={16} aria-hidden /> {t('deliberation.thread.delete', 'Delete')}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {replying && controls && !cause.deleted && (
        <Composer
          draftKey={draftKey}
          form={replyForm}
          title={t('deliberation.thread.reply', 'Reply')}
          about={{
            title: t('pathway.causes.causeBy', 'Cause by {name}', { name: name(cause.author) }),
            text: cause.text,
            label: t('pathway.causes.aboutCause', 'The cause you are replying to'),
          }}
          fieldLabel={t('pathway.causes.yourReply', 'Your reply')}
          placeholder=""
          submitLabel={t('pathway.causes.postReply', 'Post reply')}
          busyLabel={t('deliberation.thread.posting', 'Posting…')}
          disclosure={t('pathway.causes.replyDisclosure', 'Anyone who can read this issue sees your reply and your name. Deleting takes it off the page; the issue\'s record keeps it.')}
          failedText={t('pathway.causes.replyFailed', 'Your reply was not sent. Your text is still here. Try again.')}
          blockedText={t('pathway.causes.stepClosed', 'This step is closed. You can still read it.')}
          allowSources={false}
          blocked={mode !== 'open'}
          onSubmit={(text, sources) => onReply(cause.id, text, sources)}
          // The sheet gives the focus back to "Reply"; a sent reply takes it once it shows.
          onClose={(sent) => {
            setReplying(false);
            onReplyClosed(sent);
          }}
        />
      )}
    </li>
  );
};

// ─── The list ────────────────────────────────────────────────────────────────

/**
 * "Most agreed" / "Newest": in the list's own toolbar, or (`inRow`) in the Causes heading row of
 * the issue page (CausesSection's `sort`), drawn as tall as that row with 44 px targets.
 */
export const CauseSortControl: React.FC<{ sort: CauseSort; onChange: (sort: CauseSort) => void; inRow?: boolean }> = ({
  sort,
  onChange,
  inRow = false,
}) => {
  const { t } = useI18n();
  const labelId = useId();
  const options: { value: CauseSort; label: string }[] = [
    { value: 'top', label: t('pathway.causes.sortTop', 'Most agreed') },
    { value: 'newest', label: t('deliberation.thread.sortNewest', 'Newest') },
  ];
  return (
    <div className={`${styles.sort} ${inRow ? styles.sortInRow : ''}`} role="group" aria-labelledby={labelId}>
      <span id={labelId} className={styles.srOnly}>{t('pathway.causes.sortLabel', 'Sort causes')}</span>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={`${styles.sortBtn} ${sort === o.value ? styles.sortOn : ''}`}
          aria-pressed={sort === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
};

interface CausesListProps {
  /** The contract that holds the causes: the issue itself on a real page, its discussion part in demo. */
  contractId: string;
  /** The issue's id: drafts are kept under it. */
  draftKey: string;
  communityId?: string;
  /** Whether the reader may add causes and agree with them (the community's Causes rule). */
  canParticipate: boolean;
  /** The community's rule for Causes, for the line that says who may take part. */
  rule: StageRule;
  /** Default 'open'. */
  mode?: CausesMode;
  /** False while the reader's membership or verification is still being read: no button and no "only members" line yet. */
  accessKnown?: boolean;
  /** A reader who has not joined: the line that says so and where "Join" goes, in place of the rule's line. */
  join?: { text: string; to: string };
  /** Open the composer on the first render (`?add=1`). */
  openComposer?: boolean;
  /** Each new value opens the composer and moves focus to it (the box's "Add a cause"). */
  addSignal?: number;
  /**
   * The order, when the section's heading row holds the sort ({@link CauseSortControl}) and
   * the count: the list then shows neither. Left out, the list keeps its own counts and sort.
   */
  sort?: CauseSort;
  /** A short issue: the button says "Name a cause". */
  short?: boolean;
  /** The counts after each read, for the section's heading. */
  onCounts?: (counts: CauseCounts) => void;
  /** Demo only: the five-band causes status, for a header that shows it. */
  onStatus?: (status: DiscussionStatus) => void;
  /** After each of the reader's own writes that worked (a demo page reads its snapshot again). */
  onWrote?: () => void;
  /** The problem, shown right above a new cause's text. */
  problem?: { title: string; text: string } | null;
}

/**
 * The causes of one issue (W1-C): the composer behind "Add a cause", the causes
 * with "Agree 3" and "Disagree 1", one level of replies (oldest first), others'
 * new causes behind "New causes: 2 · Show", the reader's own at once. Three
 * grey shapes only while the first read is on its way; a later read keeps
 * what is shown and changes nothing that is mounted.
 *
 * Used by {@link CausesSection} on the issue page.
 */
const CausesList: React.FC<CausesListProps> = ({
  contractId, draftKey, communityId, canParticipate, rule, mode = 'open', accessKnown = true, join, openComposer = false, addSignal, sort: sortGiven, short = false, onCounts, onStatus, onWrote, problem,
}) => {
  const { t, tn } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const me = publicKey || '';
  const trust = useCommunityTrust(communityId);
  const { isOrganization } = useOrganization();
  const { showAlert, showConfirm, alertElement } = useAlert();

  const [flat, setFlat] = useState<Comment[]>([]);
  const [votes, setVotes] = useState<CommentVote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [ownSort, setSort] = useState<CauseSort>('top');
  const sort = sortGiven ?? ownSort;
  // A cause that was being written (before a reload) waits behind "Continue your cause".
  const [composerOpen, setComposerOpen] = useState(openComposer);
  const [focusComposer, setFocusComposer] = useState(0);
  const [added, setAdded] = useState(false);
  // The kept drafts are read from the tab as the list renders: this renders it again after one is forgotten.
  const [, readKeptAgain] = useReducer((n: number) => n + 1, 0);
  // The cause whose reply sheet is open.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [reads] = useState(readOrder);
  const addBtn = useRef<HTMLButtonElement>(null);
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const whyId = useId();

  useEffect(() => () => {
    if (addedTimer.current) clearTimeout(addedTimer.current);
  }, []);

  const refresh = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    const turn = reads.start();
    try {
      const [list, v] = await Promise.all([
        api.getComments(serverUrl, publicKey, contractId),
        api.getCommentVotes(serverUrl, publicKey, contractId).catch(() => null),
      ]);
      if (!reads.lands(turn)) return;
      setFlat(list);
      // Agreements that did not read keep their last answer rather than dropping to none.
      if (v) setVotes(v);
      setLoaded(true);
      setLoadError(null);
    } catch (err) {
      // A later read that fails keeps what is shown; only the first one says so.
      console.error('[CausesSection] The causes did not load:', err);
      setLoadError(err);
    }
  }, [serverUrl, publicKey, contractId, reads]);

  useLoadWhenReady(refresh);
  // Real contracts: every write (anyone's, the reader's own too) arrives as an
  // event and reads the list again; `catchUp` reads it after a gap in events,
  // so others' new causes show within a minute. Demo contracts send no events:
  // each write below reads again itself.
  useContractSync(contractId, refresh, { catchUp: true });

  const tally = useMemo(() => tallyVotes(votes), [votes]);
  const replies = useMemo(() => repliesByCause(flat), [flat]);
  const ordered = useMemo(() => orderCauses(flat, votes, sort), [flat, votes, sort]);
  const counts = useMemo(() => causeCounts(flat), [flat]);
  const held = useHeldBack(ordered, (c) => c.id, (c) => sameId(c.author, me), loaded);

  // A new sort takes the list's own order again (and shows what waited).
  const sortWas = useRef(sort);
  useEffect(() => {
    if (sortWas.current === sort) return;
    sortWas.current = sort;
    held.showAll();
  }, [sort, held]);

  useEffect(() => {
    if (loaded) onCounts?.(counts);
  }, [loaded, counts, onCounts]);
  useEffect(() => {
    if (loaded && onStatus) onStatus(computeDiscussionStatus(flat, votes));
  }, [loaded, flat, votes, onStatus]);

  const ids = useMemo(() => flat.map((c) => c.author), [flat]);
  const name = usePersonNames(ids, communityId);
  const countryOf = useCallback((id: string) => profiles?.[id]?.country, [profiles]);

  // Focus goes to an item once it is on screen: the cause or reply just written,
  // or the first of the causes the pill showed.
  const els = useRef(new Map<string, HTMLElement>());
  const register = useCallback((id: string, el: HTMLElement | null) => {
    if (el) els.current.set(id, el);
    else els.current.delete(id);
  }, []);
  const focusWanted = useRef<{ id: string; until: number } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // The post a sheet just sent. The sheet gives the focus back to the button that opened it as it
  // closes; in the same commit the focus then goes on to the new post, once it is on screen.
  const sentId = useRef<string | null>(null);
  const focusWhenShown = useCallback((id: string | null) => {
    if (!id) return;
    focusWanted.current = { id, until: Date.now() + FOCUS_WAIT_MS };
    setFocusTick((n) => n + 1);
  }, []);
  useEffect(() => {
    const wanted = focusWanted.current;
    if (!wanted) return;
    if (Date.now() > wanted.until) {
      focusWanted.current = null;
      return;
    }
    const el = els.current.get(wanted.id);
    if (!el) return;
    focusWanted.current = null;
    el.focus();
  }, [focusTick, held.visible, replies]);

  // The box's "Add a cause": open the composer, or bring the focus back to it
  // (worked out while rendering, when the signal changes).
  const [signalSeen, setSignalSeen] = useState(addSignal);
  if (addSignal !== signalSeen) {
    setSignalSeen(addSignal);
    if (addSignal && mode === 'open' && canParticipate) {
      setComposerOpen(true);
      setFocusComposer((n) => n + 1);
    }
  }

  const afterWrite = useCallback(async () => {
    if (isDemoDataMode()) await refresh();
    onWrote?.();
  }, [refresh, onWrote]);

  // Sends a cause or a reply. When the answer is lost it looks for the post before it says anything,
  // and a second press looks before it sends again: nothing is posted twice (services/lostAnswer.ts).
  const postings = useRef(new Map<string | null, Posting>());
  const post = useCallback(async (parentId: string | null, text: string, sources: SourceLink[]): Promise<NotPosted | null> => {
    const before = postings.current.get(parentId);
    const posting: Posting = before?.text === text ? before : { text, known: new Set(flat.map((c) => c.id)), lost: null };
    postings.current.set(parentId, posting);
    const { known } = posting;
    const look = async () => (await api.getComments(serverUrl!, publicKey!, contractId)).find((c) =>
      sameId(c.author, me) && c.text === text && (c.parentId ?? null) === parentId && !c.deleted && !known.has(c.id));
    let id: string | null;
    try {
      if (!serverUrl || !publicKey || !contractId) throw new Error('Not signed in');
      const earlier = posting.lost ? await settleWrite(posting.lost, look, { pausesMs: [] }) : null;
      if (earlier?.state === 'unknown') return { settled: earlier, err: posting.lost };
      id = earlier?.state === 'saved'
        ? earlier.item.id
        : idFrom(await api.addComment(serverUrl, publicKey, contractId, text, parentId, undefined, sources));
      if (earlier?.state === 'saved') await refresh();
    } catch (err) {
      const settled = await settleWrite(err, look);
      if (settled.state !== 'saved') {
        // A certain "no" speaks of this press alone: an earlier one may still have been saved.
        if (writeOutcome(err) === 'maybeWritten') posting.lost = err;
        return { settled, err };
      }
      id = settled.item.id;
      // Its event may have been lost with the answer.
      await refresh();
    }
    postings.current.delete(parentId);
    await afterWrite();
    sentId.current = id;
    return null;
  }, [serverUrl, publicKey, contractId, me, flat, refresh, afterWrite]);

  const addCause = useCallback(async (text: string, sources: SourceLink[]) => {
    if (addedTimer.current) clearTimeout(addedTimer.current);
    setAdded(false);
    const not = await post(null, text, sources);
    if (not) return not;
    const said = t('pathway.causes.added', 'Your cause is added.');
    pageStatus.say(said);
    setAdded(true);
    addedTimer.current = setTimeout(() => setAdded(false), ADDED_SHOWN_MS);
    return null;
  }, [post, t]);

  const react = useCallback(async (id: string, direction: 'up' | 'down') => {
    if (!serverUrl || !publicKey || !contractId) return;
    const next = myVote(votes, publicKey, id) === direction ? 'none' : direction; // tap again to clear
    await api.voteComment(serverUrl, publicKey, contractId, id, next);
    await afterWrite();
  }, [serverUrl, publicKey, contractId, votes, afterWrite]);

  const remove = useCallback(async (id: string, isReply: boolean) => {
    if (!serverUrl || !publicKey || !contractId) return;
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
    try {
      await api.deleteComment(serverUrl, publicKey, contractId, id);
    } catch (err) {
      console.error('[CausesSection] Not deleted:', err);
      void showAlert(t('pathway.causes.deleteFailed', 'It was not deleted. Try again.'));
      return;
    }
    await afterWrite();
  }, [serverUrl, publicKey, contractId, afterWrite, showAlert, showConfirm, t]);

  const afterSheet = useCallback((sent: boolean) => {
    const id = sentId.current;
    sentId.current = null;
    if (sent) focusWhenShown(id);
    // Closed to look whether it was saved: its event may have been lost with the answer.
    else if ([...postings.current.values()].some((p) => p.lost)) void refresh();
  }, [focusWhenShown, refresh]);
  // The form whose sheet was closed after its step did: the button that opened it is gone, so the focus goes to its kept words.
  const [leftForm, setLeftForm] = useState<string | null>(null);
  const closeReply = useCallback((sent: boolean) => {
    if (mode === 'closedStep' && replyingTo) setLeftForm(REPLY + replyingTo);
    setReplyingTo(null);
    afterSheet(sent);
  }, [afterSheet, mode, replyingTo]);
  const closeComposer = useCallback((sent: boolean) => {
    if (mode === 'closedStep') setLeftForm('cause');
    setComposerOpen(false);
    afterSheet(sent);
  }, [afterSheet, mode]);
  const causeKept = !composerOpen && hasText(readDraft(draftKey, 'cause'));

  const controls = mode === 'open' || mode === 'closedStep';
  const lockedText = isOrganization || rule === 'anyone'
    ? t('gate.org.title', 'Organisations don’t take part here')
    : !trust.isMember(me)
    ? t('pathway.causes.lockedNonMember', 'Only members can add and agree with causes. Join the community to take part.')
    : rule === 'verified'
    ? t('pathway.causes.lockedVerified', 'Only verified members of this community can add causes and agree or disagree with them.')
    : t('pathway.causes.lockedMembers', 'Only members of this community can add causes and agree or disagree with them.');
  // Words that no sheet can open again are shown, to copy or discard: a cause or a reply once the
  // reader can add none, and a reply whose cause is gone.
  const canWrite = mode === 'open' && canParticipate;
  const writeKnown = !controls || accessKnown;
  const live = useMemo(() => new Set(flat.filter((c) => !c.parentId && !c.deleted).map((c) => c.id)), [flat]);
  // A kept cause or reply that stands in the list already (the page was closed, or the answer lost, right after
  // it was sent) goes: one press would post it again. Never while a sheet is open.
  const sheetOpen = controls && ((composerOpen && canParticipate) || (!!replyingTo && live.has(replyingTo)));
  useEffect(() => {
    if (!loaded || sheetOpen) return;
    const own = flat.filter((c) => sameId(c.author, me) && !c.deleted);
    const posted = ['cause', ...draftForms(draftKey, REPLY)].filter((form) => {
      const draft = readDraft<DraftForm>(draftKey, form);
      const parentId = form === 'cause' ? null : form.slice(REPLY.length);
      return !!draft && own.some((c) => isPostedCause(draft, parentId, c));
    });
    if (posted.length === 0) return;
    posted.forEach((form) => clearDraft(draftKey, form));
    readKeptAgain();
  }, [loaded, sheetOpen, flat, me, draftKey]);
  const keptForms = !writeKnown ? [] : [
    ...(canWrite || (composerOpen && controls && canParticipate) ? [] : ['cause']),
    ...draftForms(draftKey, REPLY).filter((form) => {
      const id = form.slice(REPLY.length);
      const writing = replyingTo === id && controls && live.has(id);
      return !writing && (!canWrite || (loaded && !live.has(id)));
    }),
  ];
  const kept = keptForms.flatMap((form) => {
    const draft = readDraft<DraftForm>(draftKey, form);
    return draft && hasText(draft) ? [{ form, words: draftWords(draft), gone: form !== 'cause' && loaded && !live.has(form.slice(REPLY.length)) }] : [];
  });
  // The cause was deleted under an open reply: its sheet is gone, and the focus goes to the words.
  const cutForm = replyingTo && kept.some((k) => k.form === REPLY + replyingTo && k.gone) ? REPLY + replyingTo : leftForm;
  const keptEls = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (cutForm) keptEls.current.get(cutForm)?.focus();
  }, [cutForm]);

  let body: React.ReactNode;
  if (!loaded) {
    body = loadError ? (
      <ErrorState
        compact
        message={t('pathway.causes.loadFailed', 'The causes did not load. {detail}', { detail: errorText(loadError, t) })}
        onRetry={() => { void refresh(); }}
      />
    ) : (
      <CausesLoading />
    );
  } else if (held.visible.length === 0) {
    body = held.pending > 0 ? null : mode === 'closedVote' || mode === 'readOnly' ? (
      <p className={styles.note}>{t('pathway.causes.noneAtAll', 'No causes were named.')}</p>
    ) : (
      <div className={styles.empty}>
        <h3 className={styles.emptyTitle}>{t('pathway.causes.emptyTitle', 'No causes yet')}</h3>
        <p className={styles.note}>{t('pathway.causes.emptyBody', 'What causes this problem? Add the first cause.')}</p>
      </div>
    );
  } else {
    body = (
      <ul className={styles.list}>
        {held.visible.map((cause, i) => (
          <CauseItem
            key={cause.id}
            cause={cause}
            replies={replies.get(cause.id) ?? []}
            first={i === 0}
            me={me}
            draftKey={draftKey}
            tally={tally[cause.id] ?? { up: 0, down: 0 }}
            mine={myVote(votes, me, cause.id)}
            mode={mode}
            canParticipate={canParticipate}
            whyId={mode === 'closedStep' || (accessKnown && !canParticipate) ? whyId : undefined}
            name={name}
            countryOf={countryOf}
            trustOf={trust.trustOf}
            register={register}
            onReact={react}
            onDelete={(id, isReply) => void remove(id, isReply)}
            onReply={post}
            onReplyOpened={setReplyingTo}
            onReplyClosed={closeReply}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className={styles.causes}>
      {mode === 'closedVote' && (
        <p className={styles.note}>{t('pathway.causes.closedAtVote', 'Causes closed when the vote started.')}</p>
      )}
      {mode === 'closedStep' && (
        <p id={whyId} className={styles.warning}>{t('pathway.causes.stepClosed', 'This step is closed. You can still read it.')}</p>
      )}

      {controls && accessKnown && (canParticipate ? (
        composerOpen && (
          <Composer
            draftKey={draftKey}
            form="cause"
            title={t('pathway.nowNext.addCause', 'Add a cause')}
            about={problem ? { title: problem.title, text: problem.text, label: t('pathway.causes.aboutProblem', 'The problem') } : null}
            fieldLabel={t('pathway.causes.yourCause', 'Your cause')}
            placeholder={t('pathway.causes.placeholderShort', 'One cause per post.')}
            submitLabel={t('pathway.causes.postCause', 'Post cause')}
            busyLabel={t('pathway.causes.adding', 'Adding…')}
            disclosure={t('pathway.causes.disclosure', 'Anyone who can read this issue sees your cause and your name. Deleting takes it off the page; the issue\'s record keeps it.')}
            failedText={t('pathway.causes.addFailed', 'Your cause was not added. Your text is still here. Try again.')}
            blockedText={t('pathway.causes.stepClosed', 'This step is closed. You can still read it.')}
            allowSources
            blocked={mode !== 'open'}
            focusKey={focusComposer}
            onSubmit={addCause}
            onClose={closeComposer}
          />
        )
      ) : mode === 'open' && (join ? (
        <p id={whyId} className={styles.note}>
          {join.text}{' '}
          <Link className={styles.inlineLink} to={join.to}>{t('members.join', 'Join')}</Link>
        </p>
      ) : (
        <p id={whyId} className={styles.note}>{lockedText}</p>
      )))}

      {kept.map(({ form, words, gone }) => (
        <div
          key={form}
          ref={(el) => {
            if (el) keptEls.current.set(form, el);
            else keptEls.current.delete(form);
          }}
          tabIndex={-1}
          className={styles.kept}
        >
          {gone && <p className={styles.note}>{t('pathway.causes.keptGone', 'The cause you were replying to is no longer here.')}</p>}
          <p className={styles.note}>{t('pathway.causes.keptText', 'Your text is kept on this page: copy it if you want it.')}</p>
          <textarea className={styles.textarea} readOnly rows={3} value={words} aria-label={form === 'cause' ? t('pathway.causes.keptLabel', 'What you were writing') : t('pathway.causes.yourReply', 'Your reply')} />
          <button type="button" className={styles.textBtn} onClick={() => { clearDraft(draftKey, form); readKeptAgain(); }}>
            {t('pathway.live.discard', 'Discard')}
          </button>
        </div>
      ))}

      {added && <p className={styles.added}>{t('pathway.causes.added', 'Your cause is added.')}</p>}

      {loaded && held.visible.length > 0 && !sortGiven && (
        <div className={styles.toolbar}>
          <p className={styles.countLine}>
            <span>{tn('pathway.causes.count', counts.causes, { one: '{n} cause', other: '{n} causes' })}</span>
            {counts.replies > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span>{tn('pathway.causes.replyCount', counts.replies, { one: '{n} reply', other: '{n} replies' })}</span>
              </>
            )}
          </p>
          {held.visible.length + held.pending >= 2 && <CauseSortControl sort={sort} onChange={setSort} />}
        </div>
      )}

      <NewItemsPill kind="causes" count={held.pending} onShow={() => focusWhenShown(held.showAll())} />

      {body}

      {/* The box holds the main "Add a cause"; this one waits after the last cause. Both open the writing sheet. */}
      {controls && accessKnown && canParticipate && (
        <button
          ref={addBtn}
          type="button"
          className={styles.addBtn}
          disabled={mode !== 'open'}
          onClick={() => setComposerOpen(true)}
        >
          <Plus size={18} aria-hidden /> {causeKept
            ? t('pathway.causes.continueCause', 'Continue your cause')
            : short ? t('council.p.page.addCause', 'Name a cause') : t('pathway.causes.addCause', 'Add a cause')}
        </button>
      )}
      {alertElement}
    </div>
  );
};


/** Three grey cause shapes while the first read is on its way (no spinner, no shimmer). */
const CausesLoading: React.FC = () => {
  const { t } = useI18n();
  return (
    <div role="status" className={styles.loading}>
      <span className={styles.srOnly}>{t('pathway.causes.loading', 'Loading the causes…')}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className={styles.shape} aria-hidden="true">
          <span className={styles.shapeName} />
          <span className={styles.shapeLine} />
          <span className={styles.shapeLineShort} />
        </div>
      ))}
    </div>
  );
};

// ─── Where the causes are kept ───────────────────────────────────────────────

interface FoundProps {
  issueId: string;
  children: (contractId: string | null) => React.ReactNode;
}

/**
 * Causes and Solutions: the issue's causes contract through useFlowContract, as
 * the Causes page did (on a real page that is the issue itself; a demo issue
 * gets its discussion part, made on first use).
 */
const WritableCauses: React.FC<FoundProps> = ({ issueId, children }) => {
  const { contractId, isReady, hasError, errorMessage, retry } = useFlowContract(
    `discussion-${issueId}`,
    'discussion',
    'discussion_contract.py',
    '',
    issueId,
    'discussionContractId',
  );
  if (hasError) {
    return <ErrorState compact message={errorMessage} onRetry={retry} />;
  }
  if (!isReady || !contractId) return <CausesLoading />;
  return <>{children(contractId)}</>;
};

/**
 * From the Vote on, at Problem, and in demo for a reader who cannot add causes to a short issue:
 * only looks the causes up, never makes a contract (the S11 lesson).
 */
const ReadOnlyCauses: React.FC<FoundProps> = ({ issueId, children }) => {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [found, setFound] = useState<{ issueId: string; contractId: string | null } | null>(null);
  useEffect(() => {
    if (!serverUrl || !publicKey || !issueId) return;
    let cancelled = false;
    resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'discussionContractId')
      .then((stage) => { if (!cancelled) setFound({ issueId, contractId: stage?.contractId ?? null }); })
      .catch(() => { if (!cancelled) setFound({ issueId, contractId: null }); });
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, issueId]);
  if (!found || found.issueId !== issueId) return <CausesLoading />;
  return <>{children(found.contractId)}</>;
};

// ─── The section ─────────────────────────────────────────────────────────────

interface CausesSectionProps {
  issueId: string;
  communityId: string;
  /** The step the page shows (the snapshot's `shownStage`). */
  stage: Step;
  /**
   * The step on the network now (the snapshot's `liveStage`, once it is
   * 'ready'). When the vote has started there while the page still shows an
   * earlier step, the list says the step closed and takes nothing more.
   */
  liveStage?: Step;
  /** Each new value opens the composer and focuses it: wire the box's "Add a cause" here. */
  addSignal?: number;
  /** The order chosen in the section's heading row (`CauseSortControl`); left out, the list shows its own counts and sort. */
  sort?: CauseSort;
  /** The issue follows the short pathway: its causes are named at the Problem step too. */
  short?: boolean;
  /** The counts after each read: "4 causes · 6 replies" for the section heading. */
  onCounts?: (counts: CauseCounts) => void;
  /** After each of the reader's own writes that worked: on a demo page, call the snapshot's `refresh()`. */
  onWrote?: () => void;
  /**
   * The issue page's answer on membership, as the box takes it: false is a reader who has not
   * joined (whose node cannot read the member list), null while the page reads it. Left out, the
   * community's rule and member list decide.
   */
  member?: boolean | null;
  /** The reader's node holds the community: where "Join" goes (`joinPath`). Default true. */
  holdsCommunity?: boolean;
  /** The community's name as the page knows it, for "To take part, join {community}.". */
  communityName?: string;
}

/**
 * The Causes section of the issue page (W1-C). Renders no heading of its own
 * (the page's IssueSection gives it its h2): the rule line, then the list. A
 * link with `?add=1` opens the composer. Open at Causes and Solutions (a short issue: at
 * Problem too; a draft is kept per issue, so it survives the move to Solutions); from the
 * Vote on the causes are read only, so the mandate cites a fixed list.
 */
const CausesSection: React.FC<CausesSectionProps> = ({
  issueId, communityId, stage, liveStage, addSignal, sort, short = false, onCounts, onWrote, member, holdsCommunity = true, communityName,
}) => {
  const { t, tn } = useI18n();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const membersLoading = useAppSelector((s) => s.communities.membersLoading[communityId]);
  const trust = useCommunityTrust(communityId);
  const { status: registryStatus, error: registryError } = useVerificationRegistry();
  const [params] = useSearchParams();
  const [addFromLink] = useState(() => params.get('add') === '1');
  // The problem above a new cause: the issue's shared snapshot, read anyway by the page.
  const details = useIssueSnapshot(issueId).details;
  const problem = useMemo(() => (details ? { title: details.title, text: details.text } : null), [details]);

  // Who may take part needs the member list; read it once if the page has not.
  const askedMembers = useRef(false);
  useEffect(() => {
    if (askedMembers.current || !serverUrl || !publicKey || !communityId || Array.isArray(members) || membersLoading) return;
    askedMembers.current = true;
    void dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
  }, [serverUrl, publicKey, communityId, members, membersLoading, dispatch]);

  const rule = trust.ruleFor('discussion');
  // The page's answer first, as the box takes it: a reader it says has not joined (whose own read
  // of the member list fails, which says nothing) is told how to join, unless the step is open to anyone.
  const outsider = member === false && trust.isReady && rule !== 'anyone';
  const joinTo = useJoinPath(communityId, holdsCommunity);
  const join = outsider
    ? { text: msgText(t, tn, communityName ? BOX.join(communityName) : BOX.joinThis()), to: joinTo }
    : undefined;
  const canParticipate = !outsider && trust.canCurrentUserParticipate('discussion');
  // Until the answers the rule needs are in, offer nothing and say nothing (StageGate's wait).
  const accessKnown = outsider || (trust.isReady
    && (rule === 'anyone' || Array.isArray(members) || membersLoading === false)
    && (rule !== 'verified' || !!registryStatus || !!registryError));

  const writable = stage === 'discussion' || stage === 'proposals' || (short && stage === 'problem');
  // A demo issue's causes part is made on first use. Every reader opens a short issue's Problem step,
  // so only someone who may add a cause makes it there; the others (and anyone whose membership is
  // still being read) look it up. A real issue is its own part: nothing is ever made for it.
  const lookOnly = !writable || (short && isDemoDataMode() && !(accessKnown && canParticipate));
  const mode: CausesMode = stepAt(stage) >= stepAt('vote')
    ? 'closedVote'
    : !writable
    ? 'readOnly'
    : liveStage && stepAt(liveStage) >= stepAt('vote')
    ? 'closedStep'
    : 'open';

  const list = (contractId: string | null) => contractId ? (
    <CausesList
      contractId={contractId}
      draftKey={issueId}
      communityId={communityId}
      canParticipate={canParticipate}
      rule={rule}
      mode={mode}
      accessKnown={accessKnown}
      join={join}
      openComposer={addFromLink}
      addSignal={addSignal}
      sort={sort}
      short={short}
      onCounts={onCounts}
      onWrote={onWrote}
      problem={problem}
    />
  ) : mode === 'open' ? (
    // A short demo issue whose causes part is not made yet, for a reader who cannot add one.
    <>
      {join && (
        <p className={styles.note}>
          {join.text}{' '}
          <Link className={styles.inlineLink} to={join.to}>{t('members.join', 'Join')}</Link>
        </p>
      )}
      <p className={styles.note}>{t('pathway.causes.emptyTitle', 'No causes yet')}</p>
    </>
  ) : (
    <p className={styles.note}>{t('pathway.causes.noneAtAll', 'No causes were named.')}</p>
  );

  // The rule comes after the list, so the first cause is on the first screen of a phone.
  return (
    <div className={styles.section}>
      {lookOnly
        ? <ReadOnlyCauses issueId={issueId}>{list}</ReadOnlyCauses>
        : <WritableCauses issueId={issueId}>{list}</WritableCauses>}
      {/* At a short issue's Problem step the page says it above the list. */}
      {mode === 'open' && stage !== 'problem' && (
        <p className={styles.rule}>
          {t('pathway.causes.ruleLine', 'A cause moves up when someone agrees with it and down when someone disagrees. The top 5 are shown first to people writing a solution.')}
        </p>
      )}
    </div>
  );
};

export default CausesSection;
