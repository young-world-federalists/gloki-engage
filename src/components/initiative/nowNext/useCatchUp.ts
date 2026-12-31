// What changed since this device last showed the issue (PLAN.md 5.2 W1-B, O2
// 2.4), from services/lastSeen (localStorage, never sent): the words of the
// box's "Since you last looked: …" (CatchUpLine) and of "{starter} added you
// as someone who can move this issue on.", which the author row says once in
// place of its sentence (MoveOnPanel). The record is kept up to date while the
// box shows the issue.
import { useEffect, useState } from 'react';
import { useI18n } from '../../../i18n';
import { catchUp, deviceStorage, readLastSeen, seenScope, writeLastSeen, type CatchUp, type LastSeen } from '../../../services/lastSeen';
import { isDemoDataMode } from '../../../services/dataMode';
import { useAppSelector } from '../../../store/hooks';
import { heldBack } from './moving';
import type { NowNextState } from './useProgressInput';

export interface CatchUpNews {
  /** "Since you last looked: …", or null when nothing changed. */
  text: string | null;
  /** "{starter} added you as someone who can move this issue on.", or null. */
  addedYou: string | null;
}

/**
 * What changed since this device last showed the issue, worked out once per
 * visit; keeps the record up to date (`remember`: the box does, a preview would not).
 */
export function useCatchUp(state: NowNextState, remember = true): CatchUpNews {
  const { t } = useI18n();
  const { input, issueId } = state;
  // This person's records on this data layer: a shared phone keeps each person's apart.
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const scope = seenScope(isDemoDataMode(), publicKey);
  // The record as it was when the box first showed this issue.
  const [before] = useState<{ id: string; seen: LastSeen | null }>(() => ({ id: issueId, seen: readLastSeen(issueId, deviceStorage(), scope) }));
  const record = before.id === issueId ? before.seen : null;

  const ready = state.status === 'ready' && !!input;
  const now = ready ? { stage: state.stage, causes: input.counts.causes, solutions: input.counts.solutions, mover: input.isMover } : null;
  const nowKey = now ? JSON.stringify(now) : '';

  useEffect(() => {
    if (!remember || !nowKey || !scope) return;
    const seen = JSON.parse(nowKey) as Omit<LastSeen, 'at'>;
    writeLastSeen(issueId, { ...seen, at: new Date().toISOString() }, deviceStorage(), scope);
  }, [remember, nowKey, issueId, scope]);

  // Worked out once, when the counts of the step are in: what the reader does
  // or sees happen during this visit is not news to them.
  const complete = !!now
    && (now.stage !== 'discussion' && now.stage !== 'proposals' || now.causes !== null)
    && (now.stage !== 'proposals' || now.solutions !== null);
  const [frozen, setFrozen] = useState<{ id: string; at: NowNextState['stage']; news: CatchUp | null } | null>(null);
  if (complete && nowKey && frozen?.id !== issueId) {
    // Set while rendering: React renders again at once with it, before anything shows.
    setFrozen({ id: issueId, at: state.stage, news: catchUp(record, JSON.parse(nowKey) as Omit<LastSeen, 'at'>, state.isStarter) });
  }

  // The step the reader is held on is not news yet: the live notice speaks for it. Once the page
  // shows a later step than the one the news was worked out on (the issue moved, or its result showed
  // by itself, during this visit), the news is old: "It moved to Vote" on the Result would mislead.
  const news = frozen?.id === issueId && frozen.at === state.stage ? frozen.news : null;
  if (!news || heldBack(state)) return { text: null, addedYou: null };

  const parts: string[] = [];
  if (news.movedTo) parts.push(t('pathway.nowNext.sinceMoved', 'It moved to {stage}.', { stage: state.format.stage(news.movedTo) }));
  if (news.newCauses) parts.push(t('pathway.nowNext.sinceCauses', 'New causes: {c}.', { c: news.newCauses }));
  if (news.newSolutions) parts.push(t('pathway.nowNext.sinceSolutions', 'New solutions: {s}.', { s: news.newSolutions }));
  const starter = state.starterId ? state.nameOf(state.starterId) : '';
  return {
    text: parts.length > 0 ? `${t('pathway.nowNext.sinceLast', 'Since you last looked:')} ${parts.join(' ')}` : null,
    addedYou: news.addedAsMover && starter && input?.isMover
      ? t('pathway.nowNext.addedYou', '{starter} added you as someone who can move this issue on.', { starter })
      : null,
  };
}
