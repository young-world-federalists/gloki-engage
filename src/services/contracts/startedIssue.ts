// An issue whose start was not finished (29 Dec 2026).
//
// Starting an issue on the network is a chain: deploy, the words of a members-only
// one, the community's list. When a step's answer is lost the issue may exist and
// be listed, and an issue cannot be deleted. So the id of the deployed contract is
// kept from the moment there is one until the issue is known to be listed, and the
// next press goes on with that contract (createInitiativeOnChain).
//
// Kept beside the form's text, in this tab (services/drafts.ts): it comes back with
// the text after a reload, and goes with it at sign-out. Never sent anywhere.
import { clearDraft, readDraft, writeDraft } from '../drafts.ts';
import type { InitiativeDetails } from './glokiEngageInitiative.ts';

export interface StartedIssue {
  contractId: string;
  /** The words the contract was sent; null while another text may or may not have reached it. */
  details: InitiativeDetails | null;
  /** Asking the community to list it was sent and not certainly refused: it may be listed. */
  maybeListed: boolean;
}

// A browser that keeps nothing remembers for as long as the page is open.
const held = new Map<string, StartedIssue>();

export interface StartKey {
  person: string;
  communityId: string;
  /** The form it is started from: each has a text of its own. */
  form: string;
}

const formOf = (key: StartKey): string => `started-${key.form}-${key.person.toLowerCase()}`;
const idOf = (key: StartKey): string => `${key.communityId} ${formOf(key)}`;

export function readStarted(key: StartKey): StartedIssue | null {
  const kept = held.get(idOf(key)) ?? readDraft<StartedIssue>(key.communityId, formOf(key));
  return kept && typeof kept.contractId === 'string' && kept.contractId ? kept : null;
}

export function keepStarted(key: StartKey, started: StartedIssue): void {
  held.set(idOf(key), started);
  writeDraft(key.communityId, formOf(key), started);
}

export function forgetStarted(key: StartKey): void {
  held.delete(idOf(key));
  clearDraft(key.communityId, formOf(key));
}

/** Whether two texts are the same, as they are stored. */
export function sameDetails(a: InitiativeDetails | null, b: InitiativeDetails): boolean {
  const flat = (d: InitiativeDetails) => JSON.stringify([d.description, d.explanation, d.links, d.countries]);
  return !!a && flat(a) === flat(b);
}
