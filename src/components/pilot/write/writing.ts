import { useCallback, useEffect, useRef, useState } from 'react';
import { voteNow } from '../../../services/pathway/voteClock';
import { rules, type Draft, type DraftText, type RoundComment } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useAppSelector } from '../../../store/hooks';
import { useLoad, useVoteTime, type Loaded } from '../shared';

// What the writing screens share: whether writing is open, reads that follow
// the round, text kept on this device while it is typed, comment threads.

/** The signed-in person's agent id; empty when signed out, which matches nobody. */
export const useMe = (): string => useAppSelector((s) => s.user.publicKey) ?? '';

const LONGEST_TIMEOUT = 2 ** 31 - 1;

/** Whether drafts, co-signatures and comments are still taken. Turns false by itself at the closing time. */
export function useWritingOpen(): boolean {
  const { round, phase } = useRound();
  const closes = Date.parse(round.settings.joinBy);
  const [now, look] = useVoteTime();
  useEffect(() => {
    const left = closes - voteNow();
    if (left <= 0) return;
    const timer = window.setTimeout(look, Math.min(left + 50, LONGEST_TIMEOUT));
    return () => window.clearTimeout(timer);
  }, [closes, now, look]);
  return phase === 'writing' && !round.ballot && now < closes;
}

/**
 * A read of the round's own lists. Read again each time the layout has read the
 * round, in place: what is on the page stays, so a comment being typed is never lost.
 */
export function useRoundList<T>(read: (ref: ReturnType<typeof useRound>['ref']) => Promise<T>): Loaded<T> {
  const { ref: address, round } = useRound();
  const state = useLoad(() => read(address), [address]);
  const { reload } = state;
  const seen = useRef(round);
  useEffect(() => {
    if (seen.current === round) return;
    seen.current = round;
    reload();
  }, [round, reload]);
  return state;
}

// ─── Text kept on this device ───────────────────────────────────────────────

/** The storage name for something this person is writing in this round. */
export function useKeptName(what: string): string {
  const { ref: address } = useRound();
  const me = useMe();
  return `gloki.pilot.writing.${me}.${address.round}.${what}`;
}

export interface KeptText {
  title: string;
  body: string;
  /** The draft it revises, as it was when the writing began; 0 for a new draft or a comment. */
  base: number;
}

export function readKept(name: string): KeptText | null {
  try {
    const kept = JSON.parse(localStorage.getItem(name) ?? 'null') as Partial<KeptText> | null;
    if (typeof kept?.title !== 'string' || typeof kept.body !== 'string') return null;
    return { title: kept.title, body: kept.body, base: Number(kept.base) || 0 };
  } catch {
    return null;
  }
}

export function forgetKept(name: string): void {
  try { localStorage.removeItem(name); } catch { /* no storage, so nothing was kept */ }
}

/** Keeps the text, or forgets it when nothing is left of it. False when this browser does not let the page keep it. */
function keep(name: string, text: KeptText): boolean {
  try {
    if (text.title || text.body) localStorage.setItem(name, JSON.stringify(text));
    else localStorage.removeItem(name);
    return true;
  } catch {
    return false;
  }
}

/** Text that survives a reload: what was kept, else `start`; written to this device at every change. */
export function useKeptText(name: string, start: KeptText) {
  const [text, setText] = useState(() => readKept(name) ?? start);
  const [canKeep, setCanKeep] = useState(true);
  const change = useCallback((next: KeptText) => {
    setText(next);
    setCanKeep(keep(name, next));
  }, [name]);
  const reset = useCallback((next: KeptText) => {
    forgetKept(name);
    setText(next);
  }, [name]);
  return { text, change, reset, canKeep };
}

// ─── Drafts ─────────────────────────────────────────────────────────────────

export const sameText = (a: DraftText, b: DraftText): boolean => rules.joinDraftText(a) === rules.joinDraftText(b);

/** A draft of this person's that the round has already, word for word: its answer got lost, and the text stayed on this device. */
export const savedTwin = (drafts: Draft[], me: string, words: DraftText): Draft | undefined => (
  rules.currentDrafts(drafts).find((d) => rules.sameAgent(d.author, me) && sameText(d, words))
);

/**
 * The draft of each chain that counts: the newest, or once there is a ballot
 * the very version on it, whatever was written afterwards.
 */
export function standingDrafts(drafts: Draft[], onBallot: number[] | null): Draft[] {
  return rules.currentDrafts(drafts).map((newest) => (
    drafts.find((d) => d.rootId === newest.rootId && onBallot?.includes(d.id)) ?? newest
  ));
}

export const cosignedBy = (draft: Draft, agent: string): boolean => draft.cosigners.some((s) => rules.sameAgent(s.agent, agent));

/** Whether a person co-signed an earlier version of this draft and not this one. */
export function cosignedEarlier(drafts: Draft[], draft: Draft, agent: string): boolean {
  return !cosignedBy(draft, agent)
    && drafts.some((d) => d.rootId === draft.rootId && d.id < draft.id && cosignedBy(d, agent));
}

// ─── Threads ────────────────────────────────────────────────────────────────

export interface Thread {
  start: RoundComment;
  /** Every answer below it, oldest first. */
  replies: RoundComment[];
}

/** Comments as threads one level deep, the one with the newest comment at the top. */
export function threadsOf(comments: RoundComment[]): Thread[] {
  const byId = new Map(comments.map((c) => [c.id, c]));
  const startOf = (comment: RoundComment): RoundComment => {
    let at = comment;
    // An answer always names an earlier comment; anything else starts a thread of its own.
    for (let up = byId.get(at.parentId); up && up.id < at.id; up = byId.get(at.parentId)) at = up;
    return at;
  };
  const threads = new Map<number, Thread>();
  for (const c of [...comments].sort((a, b) => a.at - b.at || a.id - b.id)) {
    const start = startOf(c);
    const thread = threads.get(start.id) ?? { start, replies: [] };
    if (c !== start) thread.replies.push(c);
    threads.set(start.id, thread);
  }
  const newest = ({ start, replies }: Thread) => replies.at(-1) ?? start;
  return [...threads.values()].sort((a, b) => newest(b).at - newest(a).at || newest(b).id - newest(a).id);
}
