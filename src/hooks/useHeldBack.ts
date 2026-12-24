// Others' new items wait behind a pill; yours show at once (PLAN.md 5.1, W0-4).
//
// A list that reads again while someone reads it must not move under their
// finger: the items shown keep their order (their content updates in place),
// other people's new items wait behind `NewItemsPill` ("New causes: 2 · Show"),
// and the reader's own new item shows at once, where the list's order puts it.
// "Show" takes the list's own order again. The order logic is pure
// (`heldBackOrder`), checked by useHeldBack.test.ts.
import { useState } from 'react';

/** One item of the list as it reads now, in the list's own order. */
export interface HeldItem {
  key: string;
  /** The reader wrote it. */
  mine: boolean;
}

/**
 * The keys to show, in order, given those shown before (null: nothing yet)
 * and the list as it reads now. Before the first load (`loaded` false) there
 * is nothing to hold back; the first loaded list is shown whole. After that:
 * items gone from the list go, shown items keep their places, the reader's
 * own new items go in after the shown item the list puts before them (or
 * first), and other people's new items are left out (they wait).
 */
export function heldBackOrder(shown: readonly string[] | null, list: readonly HeldItem[], loaded: boolean): string[] | null {
  if (shown === null) return loaded ? list.map((item) => item.key) : null;
  const present = new Set(list.map((item) => item.key));
  const order = shown.filter((key) => present.has(key));
  const placed = new Set(order);
  let before: string | null = null;
  for (const item of list) {
    if (placed.has(item.key)) {
      before = item.key;
      continue;
    }
    if (!item.mine) continue;
    order.splice(before === null ? 0 : order.indexOf(before) + 1, 0, item.key);
    placed.add(item.key);
    before = item.key;
  }
  return order;
}

/** The keys in the list that `order` does not show yet, in the list's order. */
export function waitingKeys(order: readonly string[] | null, list: readonly HeldItem[]): string[] {
  if (order === null) return [];
  const placed = new Set(order);
  return list.filter((item) => !placed.has(item.key)).map((item) => item.key);
}

const sameOrder = (a: readonly string[] | null, b: readonly string[] | null): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((key, i) => key === b[i]));

export interface HeldBack<T> {
  /** The items to show: in the order frozen at the last "Show", updated in place, with your own new ones. */
  visible: T[];
  /** How many of other people's new items wait (the pill's number). */
  pending: number;
  /**
   * Shows the waiting items and takes the list's own order again (call it from
   * the pill, and when the reader changes the sort). Returns the key of the
   * first item it brought in, to move focus to, or null.
   */
  showAll: () => string | null;
}

/**
 * Holds back other people's new items in a list that reads again (see the
 * file's head). `items` in the list's own order; `loaded` false while the
 * first read is on its way, so the first answer is shown whole.
 */
export function useHeldBack<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  isMine: (item: T) => boolean,
  loaded = true,
): HeldBack<T> {
  const list: HeldItem[] = items.map((item) => ({ key: keyOf(item), mine: isMine(item) }));
  const [shown, setShown] = useState<string[] | null>(null);
  const order = heldBackOrder(shown, list, loaded);
  // Kept in state so the next render starts from it (React allows this during render).
  if (!sameOrder(order, shown)) setShown(order);

  const byKey = new Map(items.map((item) => [keyOf(item), item] as const));
  const visible = order === null ? [...items] : order.map((key) => byKey.get(key)).filter((item): item is T => item !== undefined);
  const waiting = waitingKeys(order, list);

  const showAll = (): string | null => {
    setShown(list.map((item) => item.key));
    return waiting[0] ?? null;
  };

  return { visible, pending: waiting.length, showAll };
}
