// What a person is writing in an issue's form, kept in this tab until it is
// sent (PLAN.md 5.1, W0-4): it survives a remount (a stage change, a list that
// reads again) and a reload in the same tab, and goes once the form succeeds.
// One entry per issue and form, `gloki.draft.{issueId}.{form}`, in
// sessionStorage: never sent anywhere, gone when the tab closes.
//
// Pure apart from the storage, which tests pass in (drafts.test.ts).

/** The part of Storage a draft needs. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const draftKey = (issueId: string, form: string): string => `gloki.draft.${issueId}.${form}`;

/** The tab's storage, or none (a browser that keeps nothing, or no browser). */
function tabStorage(): DraftStorage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Whether a draft holds any words: a non-blank string anywhere in it. */
export function hasText(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.some(hasText);
  if (value && typeof value === 'object') return Object.values(value).some(hasText);
  return false;
}

/** The kept draft, or null when there is none (or it cannot be read). */
export function readDraft<T>(issueId: string, form: string, storage: DraftStorage | null = tabStorage()): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftKey(issueId, form));
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

/** Keeps a draft; one with no words is forgotten instead. */
export function writeDraft<T>(issueId: string, form: string, value: T, storage: DraftStorage | null = tabStorage()): void {
  if (!storage) return;
  try {
    if (hasText(value)) storage.setItem(draftKey(issueId, form), JSON.stringify(value));
    else storage.removeItem(draftKey(issueId, form));
  } catch {
    // Storage full or refused: the form still works, the draft is just not kept.
  }
}

/** The issue's forms that hold words, of those whose name starts with `prefix` ('reply.': its replies). */
export function draftForms(issueId: string, prefix: string, storage: (DraftStorage & Pick<Storage, 'length' | 'key'>) | null = tabStorage() as Storage | null): string[] {
  if (!storage) return [];
  try {
    const before = draftKey(issueId, '');
    return Array.from({ length: storage.length }, (_, i) => storage.key(i))
      .filter((key): key is string => !!key?.startsWith(before + prefix))
      .map((key) => key.slice(before.length))
      .filter((form) => hasText(readDraft(issueId, form, storage)));
  } catch {
    return [];
  }
}

/** Forgets every draft in the tab: at sign-out, so the next person finds none. */
export function clearAllDrafts(storage: (DraftStorage & Pick<Storage, 'length' | 'key'>) | null = tabStorage() as Storage | null): void {
  if (!storage) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) if (key?.startsWith('gloki.draft.')) storage.removeItem(key);
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/** Forgets a draft: after the form succeeded, or "Discard". */
export function clearDraft(issueId: string, form: string, storage: DraftStorage | null = tabStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(draftKey(issueId, form));
  } catch {
    // Nothing kept, nothing to forget.
  }
}
