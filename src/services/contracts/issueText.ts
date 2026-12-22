// An issue's own words after it started (PLAN.md 5.2 W1-F): who answered the
// problem, and the edit an author makes while it is a problem. Works on both
// data layers (api.ts). The rules are in services/pathway/problemForm.ts.
//
// The contract lets an author or co-author rewrite the text at the Problem step
// (`set_details`, silent), whoever has answered. The app keeps the stricter
// rule: no edit once someone other than an author has answered, checked again
// here right before the write. After the edit, the time goes in the property
// `text_edited_at` (silent `set_property`), so readers see "Edited {date}".
import { contractRead, contractWrite } from '../api';
import { isDemoDataMode } from '../dataMode';
import type { IMethod } from '../interfaces';
import { getInitiativeRoles, isAuthorOrCoAuthor } from '../initiativeRoles';
import { resolveInitiativeStageContract } from './initiative';
import { answeredByOthers, type ProblemText } from '../pathway/problemForm';

/** The property that holds when the text was last edited (ISO time). */
export const TEXT_EDITED_PROPERTY = 'text_edited_at';

/** Why an edit was not sent, for the screen to word. */
export type EditRefusal = 'answered' | 'stage' | 'notAuthor';

export class EditRefused extends Error {
  readonly why: EditRefusal;
  constructor(why: EditRefusal) {
    super(`The issue's text was not changed: ${why}`);
    this.name = 'EditRefused';
    this.why = why;
  }
}

const refusal = (result: unknown): string | null =>
  result && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string'
    ? (result as { error: string }).error
    : null;

/**
 * Every answer to the problem, by person: 'up' ("Second it") or 'down' ("Not
 * for me"). A real issue holds them itself; a demo issue in its problem-vote
 * part, which does not exist until someone first opens the vote (then: none).
 */
export async function readProblemVotes(serverUrl: string, publicKey: string, issueId: string): Promise<Record<string, string>> {
  let contractId = issueId;
  if (isDemoDataMode()) {
    const part = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'problemVoteContractId');
    if (!part) return {};
    contractId = part.contractId;
  }
  const raw = await contractRead({ serverUrl, publicKey, contractId, method: { name: 'get_votes', values: {} } as IMethod });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'),
  );
}

/** Whether the reader may edit the issue's text now, read fresh. */
export async function readEditable(serverUrl: string, publicKey: string, issueId: string): Promise<EditRefusal | null> {
  const [stage, roles, votes] = await Promise.all([
    contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_stage', values: {} } as IMethod }),
    getInitiativeRoles(serverUrl, publicKey, issueId),
    readProblemVotes(serverUrl, publicKey, issueId),
  ]);
  if (stage !== 'problem') return 'stage';
  if (!roles.author || !isAuthorOrCoAuthor(roles, publicKey)) return 'notAuthor';
  if (answeredByOthers(votes, [roles.author, ...roles.coAuthors])) return 'answered';
  return null;
}

// ─── Saved edits, for screens that show the text (the demo layer sends no events) ───

const versions = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();

/** How many times this tab saved the issue's text: a screen re-reads when it changes. */
export function issueTextVersion(issueId: string): number {
  return versions.get(issueId) ?? 0;
}

export function onIssueTextSaved(issueId: string, listener: () => void): () => void {
  const set = listeners.get(issueId) ?? new Set();
  set.add(listener);
  listeners.set(issueId, set);
  return () => {
    set.delete(listener);
  };
}

/**
 * Rewrites the issue's text, after checking again that the reader may
 * (EditRefused otherwise: nothing is sent). Resolves with whether the edit's
 * time was kept too: the text is saved even when that second write fails.
 */
export async function saveIssueText(
  serverUrl: string,
  publicKey: string,
  issueId: string,
  text: ProblemText,
): Promise<{ timeSaved: boolean }> {
  const refused = await readEditable(serverUrl, publicKey, issueId);
  if (refused) throw new EditRefused(refused);

  let result: unknown;
  if (isDemoDataMode()) {
    // The demo issue keeps one details object, under the names the screens use, and is rewritten whole.
    const current = await contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_details', values: {} } as IMethod });
    const details = {
      ...(current && typeof current === 'object' ? (current as Record<string, unknown>) : {}),
      title: text.description,
      description: text.explanation,
      evidence: text.links,
      countries: text.countries,
    };
    result = await contractWrite({ serverUrl, publicKey, contractId: issueId, method: { name: 'set_details', values: { details } } as IMethod });
  } else {
    result = await contractWrite({
      serverUrl,
      publicKey,
      contractId: issueId,
      method: { name: 'set_details', values: { ...text } } as IMethod,
    });
  }
  const error = refusal(result);
  if (error) throw new Error(error);

  versions.set(issueId, issueTextVersion(issueId) + 1);
  listeners.get(issueId)?.forEach((listener) => listener());

  try {
    const stamp = await contractWrite({
      serverUrl,
      publicKey,
      contractId: issueId,
      method: { name: 'set_property', values: { key: TEXT_EDITED_PROPERTY, value: new Date().toISOString() } } as IMethod,
    });
    return { timeSaved: !refusal(stamp) };
  } catch (err) {
    console.error('The edit was saved, but not its time:', err);
    return { timeSaved: false };
  }
}
