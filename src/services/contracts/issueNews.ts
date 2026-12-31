// "What happened next" notes on a result, written (services/pathway/followUps.ts
// has their shape): the issue's own `set_property`, which the contract lets only
// the issue's author and co-authors call. Read with the issue's properties
// (hooks/useIssueSnapshot.ts). Works on both data layers (api.ts).
import { contractRead, contractWrite } from '../api';
import type { IMethod } from '../interfaces';
import { TAKEN_BACK, followUpsOf, newFollowUp, type FollowUp, type FollowUpRefusal } from '../pathway/followUps';

/** A note this app refuses to post, by its reason (for the screen to word). */
export class FollowUpRefused extends Error {
  readonly why: FollowUpRefusal;
  constructor(why: FollowUpRefusal) {
    super(`The note was not posted: ${why}`);
    this.name = 'FollowUpRefused';
    this.why = why;
  }
}

/** Writes one issue property, on either layer. Throws when it was refused. */
export async function setProperty(serverUrl: string, publicKey: string, issueId: string, key: string, value: string): Promise<void> {
  const result = await contractWrite({ serverUrl, publicKey, contractId: issueId, method: { name: 'set_property', values: { key, value } } as IMethod });
  // The demo layer answers a refusal instead of throwing.
  if (result && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string') {
    throw new Error((result as { error: string }).error);
  }
}

/** The property a note is written as: the same text, writer and time give the same one. */
function noteFor(publicKey: string, text: string, at: Date): { key: string; value: string } {
  const made = newFollowUp(text, publicKey, at);
  if (!made.ok) throw new FollowUpRefused(made.why);
  return made;
}

/**
 * Posts a note, written by the signed-in person. Sent again with the same text and the same `at`
 * (after a lost answer), it is written over itself: never a second note.
 */
export async function postFollowUp(serverUrl: string, publicKey: string, issueId: string, text: string, at: Date): Promise<void> {
  const { key, value } = noteFor(publicKey, text, at);
  await setProperty(serverUrl, publicKey, issueId, key, value);
}

/** The note `postFollowUp` wrote for the same `text` and `at`, read from the issue now; null when it is not there. Throws when the read fails. */
export async function findFollowUp(serverUrl: string, publicKey: string, issueId: string, text: string, at: Date): Promise<FollowUp | null> {
  const { key, value } = noteFor(publicKey, text, at);
  const properties: unknown = await contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_properties', values: {} } as IMethod });
  if (!properties || typeof properties !== 'object') throw new Error('The notes could not be read');
  const held = properties as Record<string, unknown>;
  return held[key] === value ? followUpsOf({ [key]: value })[0] ?? null : null;
}

/** Takes a note back: it leaves the page. The node keeps the earlier value in its record. */
export async function takeBackFollowUp(serverUrl: string, publicKey: string, issueId: string, key: string): Promise<void> {
  await setProperty(serverUrl, publicKey, issueId, key, TAKEN_BACK);
}
