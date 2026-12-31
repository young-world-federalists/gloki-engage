// What a result waits for from its starter and co-authors: no aim yet, the review day has come,
// pledges that have gone quiet. The result page works it out from what it has read and keeps it
// here; home shows it from here, so home asks no node for it (the price: it is as old as the last
// time the result was open on this device).
//
// Kept in this browser's localStorage beside services/pledgeDue.ts, per person and data layer (the
// scope of services/lastSeen.ts), and never sent anywhere. Nothing here makes a request.
// Pure apart from the storage, which tests pass in (resultTodo.council.test.ts).
import type { TFunction, TnFunction } from '../i18n';
import type { SeenStorage } from './lastSeen';

export interface ResultTodo {
  issueId: string;
  communityId: string;
  /** No aim is set. */
  noAim: boolean;
  /** The review day, 'YYYY-MM-DD'; null when there is none. */
  review: string | null;
  /** How many pledges had gone quiet when the result was last open here. */
  quiet: number;
}

export type TodoItem = { kind: 'aim' } | { kind: 'review' } | { kind: 'quiet'; n: number };

const KEY = 'gloki.resultTodo';
/** The most results kept; the ones opened last stay. */
const MAX_ENTRIES = 50;

const keyOf = (scope: string): string => `${KEY}.${scope}`;
const isId = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** This person's results (`scope`, services/lastSeen.ts `seenScope`), the one opened last first. */
export function readResultTodos(scope: string, storage: SeenStorage | null): ResultTodo[] {
  if (!storage || !scope) return [];
  try {
    const raw = JSON.parse(storage.getItem(keyOf(scope)) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item): ResultTodo[] => {
      const r = (item ?? {}) as Record<string, unknown>;
      if (!isId(r.issueId) || !isId(r.communityId)) return [];
      return [{
        issueId: r.issueId,
        communityId: r.communityId,
        noAim: r.noAim === true,
        review: isDay(r.review) ? r.review : null,
        quiet: typeof r.quiet === 'number' && Number.isInteger(r.quiet) && r.quiet > 0 ? r.quiet : 0,
      }];
    });
  } catch {
    return [];
  }
}

/** Keeps what the result waits for now, in place of what was kept before. A full storage keeps nothing, quietly. */
export function keepResultTodo(scope: string, todo: ResultTodo, storage: SeenStorage | null): void {
  if (!storage || !scope || !isId(todo.issueId) || !isId(todo.communityId)) return;
  const others = readResultTodos(scope, storage).filter((e) => e.issueId !== todo.issueId);
  try {
    storage.setItem(keyOf(scope), JSON.stringify([todo, ...others].slice(0, MAX_ENTRIES)));
  } catch {
    // Storage full or refused: the reminder is a convenience.
  }
}

/** What is open on `today` ('YYYY-MM-DD'); empty when nothing is. */
export function todoItems(todo: Pick<ResultTodo, 'noAim' | 'review' | 'quiet'>, today: string): TodoItem[] {
  return [
    ...(todo.noAim ? [{ kind: 'aim' } as const] : []),
    ...(todo.review !== null && todo.review <= today ? [{ kind: 'review' } as const] : []),
    ...(todo.quiet > 0 ? [{ kind: 'quiet', n: todo.quiet } as const] : []),
  ];
}

/** One item, for inside a list: "set the aim". */
export function todoText(item: TodoItem, t: TFunction, tn: TnFunction): string {
  switch (item.kind) {
    case 'aim':
      return t('council.r.todo.aim', 'set the aim');
    case 'review':
      return t('council.r.todo.review', 'the review date has come');
    default:
      return tn('council.r.todo.quiet', item.n, { one: '{n} pledge has gone quiet', other: '{n} pledges have gone quiet' }, { n: item.n });
  }
}

/** Home's row for one result, or null when nothing is open. `title`: the issue's. */
export function resultTodoLine(todo: ResultTodo, title: string, today: string, t: TFunction, tn: TnFunction): string | null {
  const items = todoItems(todo, today);
  if (!items.length) return null;
  return t('council.r.home.todo', 'Your part in the result of “{title}”: {todo}', { title, todo: items.map((i) => todoText(i, t, tn)).join(' · ') });
}
