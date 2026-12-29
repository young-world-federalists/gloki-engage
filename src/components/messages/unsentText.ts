import { readDraft, writeDraft } from '../../services/drafts.ts';

/**
 * What stays in the box once `sent` went: whatever was typed while it was on
 * its way. If the text itself was changed meanwhile, all of it stays.
 */
export function afterSent(now: string, sent: string): string {
  if (!now.startsWith(sent)) return now;
  return now.slice(sent.length).trimStart();
}

/** The same for the draft kept in the tab, also when the person has left the page. */
export function keepUnsent(form: string, peer: string, sent: string): void {
  writeDraft(form, peer, afterSent(readDraft<string>(form, peer) ?? '', sent));
}
