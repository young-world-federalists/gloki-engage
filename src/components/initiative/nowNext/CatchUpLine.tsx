// "Since you last looked: …" (PLAN.md 5.2 W1-B, O2 2.4): what changed since
// this device last showed the issue, from services/lastSeen (localStorage,
// never sent). Not announced: it is there when the reader gets to it. The
// record is kept up to date while the box shows the issue.
import { useEffect, useState } from 'react';
import { useI18n } from '../../../i18n';
import { catchUp, readLastSeen, writeLastSeen, type CatchUp, type LastSeen } from '../../../services/lastSeen';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';

export interface CatchUpLineProps {
  state: NowNextState;
  /** Keep what the reader sees now for their next visit (the box does; a preview would not). */
  remember?: boolean;
  /** Something above the heading speaks first: keep working, show nothing. */
  hidden?: boolean;
}

export default function CatchUpLine({ state, remember = true, hidden = false }: CatchUpLineProps) {
  const { t } = useI18n();
  const { input, issueId } = state;
  // The record as it was when the box first showed this issue.
  const [before] = useState<{ id: string; seen: LastSeen | null }>(() => ({ id: issueId, seen: readLastSeen(issueId) }));
  const record = before.id === issueId ? before.seen : null;

  const ready = state.status === 'ready' && !!input;
  const now = ready ? { stage: state.stage, causes: input.counts.causes, solutions: input.counts.solutions, mover: input.isMover } : null;
  const nowKey = now ? JSON.stringify(now) : '';

  useEffect(() => {
    if (!remember || !nowKey) return;
    const seen = JSON.parse(nowKey) as Omit<LastSeen, 'at'>;
    writeLastSeen(issueId, { ...seen, at: new Date().toISOString() });
  }, [remember, nowKey, issueId]);

  // Worked out once, when the counts of the step are in: what the reader does
  // or sees happen during this visit is not news to them.
  const complete = !!now
    && (now.stage !== 'discussion' && now.stage !== 'proposals' || now.causes !== null)
    && (now.stage !== 'proposals' || now.solutions !== null);
  const [frozen, setFrozen] = useState<{ id: string; news: CatchUp | null } | null>(null);
  if (complete && nowKey && frozen?.id !== issueId) {
    // Set while rendering: React renders again at once with it, before anything shows.
    setFrozen({ id: issueId, news: catchUp(record, JSON.parse(nowKey) as Omit<LastSeen, 'at'>, state.isStarter) });
  }

  // The step the reader is held on is not news yet: the live notice speaks for it.
  const news = frozen?.id === issueId ? frozen.news : null;
  if (!news || hidden || state.snapshot.liveStage !== state.snapshot.shownStage) return null;

  const parts: string[] = [];
  if (news.movedTo) parts.push(t('pathway.nowNext.sinceMoved', 'It moved to {stage}.', { stage: state.format.stage(news.movedTo) }));
  if (news.newCauses) parts.push(t('pathway.nowNext.sinceCauses', 'New causes: {c}.', { c: news.newCauses }));
  if (news.newSolutions) parts.push(t('pathway.nowNext.sinceSolutions', 'New solutions: {s}.', { s: news.newSolutions }));
  const starter = state.starterId ? state.nameOf(state.starterId) : '';

  return (
    <>
      {parts.length > 0 && (
        <p className={styles.catchUp}>
          {t('pathway.nowNext.sinceLast', 'Since you last looked:')} {parts.join(' ')}
        </p>
      )}
      {news.addedAsMover && starter && (
        <p className={styles.catchUp}>
          {t('pathway.nowNext.addedYou', '{starter} added you as someone who can move this issue on.', { starter })}
        </p>
      )}
    </>
  );
}
