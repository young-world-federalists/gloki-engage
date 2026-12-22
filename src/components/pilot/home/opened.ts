import type { RoundRef } from '../../../services/pilot';

// Which drafts this person has opened on this device, by id: a new version of
// a draft is a new text to read. One entry per layer, person and round, kept
// here and sent nowhere. A blocked storage means every draft counts as unread.

const keyOf = (ref: RoundRef, person: string, demo: boolean) =>
  `gloki.pilot.home.opened.${demo ? 'demo' : 'real'}.${person}.${ref.community}.${ref.round}`.toLowerCase();

export function openedDrafts(ref: RoundRef, person: string, demo: boolean): Set<number> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(keyOf(ref, person, demo)) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter((id): id is number => typeof id === 'number') : []);
  } catch {
    return new Set();
  }
}

export function noteOpened(ref: RoundRef, person: string, demo: boolean, draftId: number): void {
  const ids = openedDrafts(ref, person, demo);
  if (ids.has(draftId)) return;
  try {
    localStorage.setItem(keyOf(ref, person, demo), JSON.stringify([...ids, draftId]));
  } catch { /* it is offered again */ }
}
