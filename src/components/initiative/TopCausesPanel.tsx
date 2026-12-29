import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { resolveInitiativeStageContract } from '../../services/contracts/initiative';
import { getComments, getCommentVotes, type Comment, type CommentVote } from '../collaboration/flows/discussion/discussionApi';
import { useContractSync } from '../collaboration/flows/shared/useContractSync';
import { causeCounts, TOP_CAUSES_ALIGN, rankCauses, type CauseRank } from '../../utils/causes';
import { readOrder } from '../../services/pathway/readOrder';
import { sameCause } from '../../services/pathway/solutionFields';
import styles from './TopCausesPanel.module.scss';

interface MainCausesProps {
  /** The issue. */
  initiativeId: string;
  /**
   * The issue's solutions, to count how many answer each cause. Left out: no
   * counts are shown (the panel reads no solutions itself).
   */
  solutions?: Array<{ id: string; causeId?: string }>;
  /** No longer used (the causes status is not shown). Kept so callers stay as they are. */
  communityName?: string;
  /**
   * Every cause, ranked, after each read: the Solutions board fills its cause
   * picker from it without a second read (S35 D5).
   */
  onCauses?: (ranks: CauseRank[]) => void;
  /**
   * The comments and agreements behind those ranks (Task 14), after each read;
   * with empty lists and `failed` when none has worked yet, so a caller waiting for it goes on.
   */
  onDiscussionData?: (d: { comments: Comment[]; votes: CommentVote[]; failed?: true }) => void;
  /** Raise it to look the causes up and read them again ("Try again"). What is shown stays meanwhile. */
  retry?: number;
  /**
   * A solution must say what it answers (a short-pathway issue): the panel then never says that it
   * need not, and shows nothing when the causes did not load, because the board says so. Null while
   * the board does not know which issue this is: with no causes, nothing is said yet.
   */
  needCauses?: boolean | null;
}

/** Whether the window is a desktop one (the main causes open there when they are few). */
const wideWindow = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches;

/**
 * "Main causes" at the Solutions step (W1-C): the causes most people agree with,
 * at most five, each with "Agree 3 · Disagree 1" and how many solutions answer
 * it. A disclosure row, folded on phones; on a desktop open when there are
 * three or fewer. With no causes, one line says solutions need not answer one.
 *
 * Read-only: it looks up the issue's causes (`resolveInitiativeStageContract`)
 * and never deploys a contract (the S11 lesson). It reads again on every write
 * to the causes and catches up after a gap (`catchUp`), keeping what it shows
 * while it reads. Shows nothing until the first read has answered.
 */
const TopCausesPanel: React.FC<MainCausesProps> = ({ initiativeId, solutions, onCauses, onDiscussionData, retry, needCauses = false }) => {
  const { t, tn } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);

  const [causesId, setCausesId] = useState<string | null>(null);
  const [ranks, setRanks] = useState<CauseRank[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const decided = useRef(false);
  /** A read has worked: a later one that fails keeps what is shown. */
  const readOnce = useRef(false);
  const [reads] = useState(readOrder);
  const panelId = useId();

  // The causes could not be read, or not even looked up. Until a read has worked, the caller gets
  // empty lists marked `failed` (Task 14 F1), or its wait for the causes would never end.
  const sayFailed = useCallback(() => {
    if (readOnce.current) return;
    setRanks([]);
    setTotal(0);
    setLoaded(true);
    setFailed(true);
    onDiscussionData?.({ comments: [], votes: [], failed: true });
  }, [onDiscussionData]);

  const read = useCallback(async (contractId: string | null) => {
    if (!serverUrl || !publicKey) return;
    const turn = reads.start();
    try {
      const [comments, votes] = contractId
        ? await Promise.all([
            getComments(serverUrl, publicKey, contractId),
            getCommentVotes(serverUrl, publicKey, contractId),
          ])
        : [[], []];
      if (!reads.lands(turn)) return;
      const computed = rankCauses(comments, votes);
      setRanks(computed);
      setTotal(causeCounts(comments).causes);
      if (!decided.current) {
        decided.current = true;
        setOpen(wideWindow() && Math.min(computed.length, TOP_CAUSES_ALIGN) <= 3);
      }
      readOnce.current = true;
      setLoaded(true);
      setFailed(false);
      onCauses?.(computed);
      onDiscussionData?.({ comments, votes });
    } catch {
      sayFailed();
    }
  }, [serverUrl, publicKey, onCauses, onDiscussionData, sayFailed, reads]);

  useEffect(() => {
    if (!serverUrl || !publicKey || !initiativeId) return;
    let cancelled = false;
    resolveInitiativeStageContract(serverUrl, publicKey, initiativeId, 'discussionContractId')
      .then((found) => {
        if (cancelled) return;
        const id = found?.contractId ?? null;
        setCausesId(id);
        return read(id);
      })
      .catch(() => {
        if (!cancelled) sayFailed();
      });
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, initiativeId, read, sayFailed, retry]);

  useContractSync(causesId, () => { void read(causesId); }, { catchUp: true });

  if (!loaded || (needCauses && failed)) return null;

  if (ranks.length === 0) {
    if (needCauses === null) return null;
    return (
      <p className={styles.none}>
        {needCauses
          ? t('council.s.noCauses', 'No causes have been named yet.')
          : t('pathway.causes.noneNamed', 'No causes were named. Solutions do not have to answer one.')}
      </p>
    );
  }

  const rows = ranks.slice(0, TOP_CAUSES_ALIGN);
  const answering = (causeId: string) => solutions?.filter((s) => sameCause(s.causeId, causeId)).length ?? null;

  return (
    <div className={styles.panel}>
      <h3 className={styles.heading}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={styles.toggleTitle}>{t('pathway.causes.mainTitle', 'Main causes')}</span>
          <span className={styles.toggleCount}>
            {tn('pathway.causes.count', total, { one: '{n} cause', other: '{n} causes' })}
          </span>
          {open ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
        </button>
      </h3>
      <div id={panelId} hidden={!open} className={styles.body}>
        <p className={styles.explain}>
          {t('pathway.causes.mainExplain', 'The causes most people agree with.')}
        </p>
        <ol className={styles.list}>
          {rows.map((r) => {
            const k = answering(r.comment.id);
            return (
              <li key={r.comment.id} className={styles.row}>
                <p className={styles.rowText}>{r.comment.text}</p>
                <p className={styles.rowMeta}>
                  <span>{t('pathway.causes.agreeN', 'Agree {n}', { n: r.up })}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{t('pathway.causes.disagreeN', 'Disagree {n}', { n: r.down })}</span>
                  {k !== null && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>{tn('pathway.causes.solutionCount', k, { one: '{n} solution', other: '{n} solutions' })}</span>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};

export default TopCausesPanel;
