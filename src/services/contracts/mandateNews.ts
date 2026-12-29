// What can still change under a result once the vote is over: the issue's step, its properties (the
// aim, the review day) and its comments (the pledges, their updates and changes). Read when events
// may have been lost (hooks/useMandate.ts). It never reads a ballot, an open one or a secret one: a
// secret ballot's reads keep their own rhythm (useContractSync.ts, `catchUp`).
//
// Real issues only: they hold every part themselves, and demo issues send no events to lose.
import { contractRead } from '../api';
import type { IMethod } from '../interfaces';
import { issueCommentsOf, type IssueComment } from '../pathway/pledges';
import type { MandateSources } from './mandateReads';

export interface MandateNews {
  /** The issue's step, as the page shows it; null when it says none. */
  stage: string | null;
  properties: Record<string, string>;
  /** Null when they could not be read. */
  comments: IssueComment[] | null;
}

/** Throws when the step or the properties cannot be read. */
export async function readMandateNews(serverUrl: string, publicKey: string, issueId: string): Promise<MandateNews> {
  const ask = (name: string): Promise<unknown> =>
    contractRead({ serverUrl, publicKey, contractId: issueId, method: { name, values: {} } as IMethod });
  const [stage, properties, comments] = await Promise.all([
    ask('get_stage'),
    ask('get_properties'),
    ask('get_comments').then(issueCommentsOf, () => null),
  ]);
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) throw new Error('The properties could not be read');
  return {
    stage: typeof stage === 'string' && stage ? stage : null,
    properties: Object.fromEntries(Object.entries(properties).filter(([, v]) => typeof v === 'string')) as Record<string, string>,
    comments,
  };
}

/** A later read over an earlier one: a part that was read once is not lost because it could not be read again. */
export function keepRead(was: MandateSources | null, next: MandateSources): MandateSources {
  return was ? { ...next, comments: next.comments ?? was.comments, seconders: next.seconders ?? was.seconders } : next;
}
