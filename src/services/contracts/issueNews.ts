// "What happened next" notes on a result, written (services/pathway/followUps.ts
// has their shape): the issue's own `set_property`, which the contract lets only
// the issue's author and co-authors call. Read with the issue's properties
// (hooks/useIssueSnapshot.ts). Works on both data layers (api.ts).
import { contractWrite } from '../api';
import type { IMethod } from '../interfaces';
import { TAKEN_BACK, newFollowUp, type FollowUpRefusal } from '../pathway/followUps';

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

/** Posts a note, written by the signed-in person. */
export async function postFollowUp(serverUrl: string, publicKey: string, issueId: string, text: string): Promise<void> {
  const made = newFollowUp(text, publicKey);
  if (!made.ok) throw new FollowUpRefused(made.why);
  await setProperty(serverUrl, publicKey, issueId, made.key, made.value);
}

/** Takes a note back: it leaves the page. The node keeps the earlier value in its record. */
export async function takeBackFollowUp(serverUrl: string, publicKey: string, issueId: string, key: string): Promise<void> {
  await setProperty(serverUrl, publicKey, issueId, key, TAKEN_BACK);
}
