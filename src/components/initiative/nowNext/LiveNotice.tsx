// The live notice at the top of the box (PLAN.md 5.2 W1-B, O2 2.4): the issue
// moved while the page was open. The page keeps showing the step the reader
// was on until they choose "Show {stage}" (useIssueSnapshot holds it), so
// nothing they were writing goes. Said once through the page's status region.
// A move this page made itself is no news: nothing shows or is said (the
// panel that made it shows the step and its success row), as long as the
// move's record names the reader or nobody yet; a record that names someone
// else wins over the page's own mark. A move the reader made elsewhere
// (another tab) says "you".
import { useEffect, useRef } from 'react';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { pageStatus } from '../../../services/liveSync';
import { hasText, readDraft } from '../../../services/drafts';
import { logEntryFor } from '../../../services/pathway/plan';
import { pathStage } from '../../../services/pathway/shortPath';
import { heldBack, isOwnMove } from './moving';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';

const DRAFT_PREFIX = 'gloki.draft.';

/** Whether this tab keeps words written in any of the issue's forms. */
function draftKept(issueId: string): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const prefix = `${DRAFT_PREFIX}${issueId}.`;
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix) && hasText(readDraft<unknown>(issueId, key.slice(prefix.length)))) return true;
    }
  } catch {
    // A browser that keeps nothing keeps no draft either.
  }
  return false;
}

export interface LiveNoticeProps {
  state: NowNextState;
  /** After "Show {stage}": the box puts focus on its heading. */
  onShown?: () => void;
}

/** "Just now: {name} moved this issue to {stage}." with "Show {stage}"; nothing while the shown step is the live one. */
export default function LiveNotice({ state, onShown }: LiveNoticeProps) {
  const { t } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey);
  const { snapshot, format } = state;
  const change = snapshot.stageChange;
  const to = snapshot.liveStage;
  const short = !!state.short;
  const step = pathStage(to, short);
  const moved = snapshot.loadState === 'ready' && heldBack(state);
  // A short issue's solutions open in two moves: whoever made the first opened them, when that is on record.
  const opened = short && step === 'proposals';
  const by = moved ? ((opened ? logEntryFor(state.log, 'discussion') : null) ?? logEntryFor(state.log, to))?.by : undefined;
  const byMe = !!by && !!me && by.toLowerCase() === me.toLowerCase();
  const own = isOwnMove(state.issueId, to) || (opened && isOwnMove(state.issueId, 'discussion'));
  const held = moved && !((!by || byMe) && own);
  const stageName = format.stage(to);
  const text = byMe
    ? t('pathway.nowNext.justMovedByYou', 'Just now: you moved this issue to {stage}.', { stage: stageName })
    : by
      ? t('pathway.nowNext.justMovedBy', 'Just now: {name} moved this issue to {stage}.', { name: state.nameOf(by), stage: stageName })
      : t('pathway.nowNext.justMoved', 'Just now: this issue moved to {stage}.', { stage: stageName });
  const kept = held && draftKept(state.issueId);

  // Said once for each move; the two moves that open a short issue's solutions are one piece of news.
  const said = useRef<string | null>(null);
  const moveKey = held ? (short ? step : `${change?.at ?? ''} ${to}`) : null;
  useEffect(() => {
    if (!moveKey || said.current === moveKey) return;
    said.current = moveKey;
    pageStatus.say(text);
  }, [moveKey, text]);

  if (!held) return null;
  return (
    <div className={styles.strip}>
      <p className={styles.stripText}>{text}</p>
      {kept && <p className={styles.stripText}>{t('pathway.nowNext.draftKept', 'What you were writing is kept.')}</p>}
      <button
        type="button"
        className={styles.textButton}
        onClick={() => {
          snapshot.show();
          onShown?.();
        }}
      >
        {t('pathway.nowNext.showStage', 'Show {stage}', { stage: stageName })}
      </button>
    </div>
  );
}
