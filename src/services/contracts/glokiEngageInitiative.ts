// An initiative (an issue): GlokiEngageInitiative.sol, deployed by its
// creator on their own node and made public. The community keeps only a
// reference to it ({address, agent, contract}). Members read the creator's
// public copy, and become guests on their first write.
//
// The flows call it by the names, values and result shapes they always used
// (contractRead / contractWrite); the adapter below maps them onto the
// Solidity functions, which live in three contracts of one world: the root,
// Solutions and Decision.
import { addInitiative } from './glokiEngageCommunity';
import { registerHostedContract } from '../contractHosts';
import { isDemoContract } from '../demo/demoRegistry';
import { currentAgent, deploy, read, write, type ContractHost, type ContractSource } from '../ibc';
import { INITIATIVE } from '../contractSources';
import type { IMethod } from '../interfaces';
import {
  SECRET_BALLOT_PROPERTY,
  issueBallotLink,
  issuePoll,
  myChoices,
  rememberIssueBallot,
  readSecretBallot,
  resultsAreOut,
  secretVoteAvailable,
  type BallotLink,
  type SecretPoll,
} from './secretBallot';

export interface InitiativeDetails {
  description: string;
  explanation: string;
  links: string[];
  countries: string[];
}

type Part = 'root' | 'solutions' | 'decision';

const SOLUTIONS = new Set([
  'add_proposal', 'approve', 'withdraw_approval', 'get_proposals', 'get_approvals', 'request_expert_review',
  'add_expert_review', 'suggest_proposal_merge', 'decide_merge_suggestion', 'add_impact_assessment',
  'get_impact_assessments',
]);
const DECISION = new Set([
  'get_config', 'allocate', 'get_allocations', 'get_my_allocation', 'stake', 'update_stake', 'withdraw_stake',
  'get_my_stake', 'get_stakes',
]);

const partOf = (method: string): Part => (SOLUTIONS.has(method) ? 'solutions' : DECISION.has(method) ? 'decision' : 'root');

type Row = Record<string, unknown>;

// The node returns every integer as a decimal string: the adapter turns the
// ones the flows count with back into numbers, and ids into strings.

const ms = (seconds: unknown): number => Number(seconds ?? 0) * 1000;
const idOf = (value: unknown): number => (value === '' || value === null || value === undefined ? 0 : Number(value));
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);

function json(text: unknown): unknown {
  if (typeof text !== 'string' || !text) return [];
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

function proposalView(p: Row): Row {
  return {
    ...p,
    id: String(p.id),
    timestamp: ms(p.timestamp),
    sources: json(p.sources),
    expertReviews: rows(p.expertReviews).map((r) => ({ ...r, sources: json(r.sources), timestamp: ms(r.timestamp) })),
    mergeSuggestions: rows(p.mergeSuggestions).map((s) => ({
      target: String(s.target),
      suggester: s.suggester,
      timestamp: ms(s.timestamp),
      ...(s.decision ? { decision: s.decision } : {}),
    })),
    mergedInto: Number(p.mergedInto) ? String(p.mergedInto) : null,
  };
}

function stakeView(s: Row): Row {
  return { ...s, amount: Number(s.amount), timestamp: ms(s.timestamp), weight: Number(s.weight) / 1000 };
}

/** The flows' values for a method, as its Solidity function takes them. */
function toValues(method: string, v: Row, commentExtras: () => Row): Row {
  switch (method) {
    case 'set_stage':
      return { next: v.stage };
    case 'add_comment':
      return {
        text: v.text,
        parent_id: idOf(v.parent_id),
        category: v.category ?? '',
        sources: JSON.stringify(v.sources ?? []),
        ...commentExtras(),
      };
    case 'delete_comment':
    case 'like_comment':
      return { comment_id: idOf(v.comment_id) };
    case 'vote_comment':
      return { comment_id: idOf(v.comment_id), direction: v.direction };
    case 'add_proposal':
      return {
        text: v.text,
        co_authors: v.co_authors ?? [],
        commitments: v.commitments ?? [],
        sources: JSON.stringify(v.sources ?? []),
        metrics: v.metrics ?? [],
        cause_id: String(v.cause_id ?? ''),
      };
    case 'approve':
    case 'withdraw_approval':
    case 'request_expert_review':
      return { proposal_id: idOf(v.proposal_id) };
    case 'add_expert_review':
      return {
        proposal_id: idOf(v.proposal_id),
        metrics: v.metrics ?? [],
        note: v.note ?? '',
        assessment: v.assessment ?? '',
        sources: JSON.stringify(v.sources ?? []),
        credentials: v.credentials ?? '',
      };
    case 'suggest_proposal_merge':
      return { source_id: idOf(v.source_id), target_id: idOf(v.target_id) };
    case 'decide_merge_suggestion':
      return { source_id: idOf(v.source_id), target_id: idOf(v.target_id), decision: v.decision };
    case 'add_impact_assessment':
      return { ...v, proposal_id: idOf(v.proposal_id) };
    case 'allocate': {
      const entries = Object.entries((v.allocations ?? {}) as Record<string, number>);
      return { proposal_ids: entries.map(([id]) => idOf(id)), credits: entries.map(([, credits]) => credits) };
    }
    default:
      return v;
  }
}

type Combined = 'get_overview' | 'get_discussion';
/** Readers of one page mount within a moment of each other; a later look asks again. */
const COMBINED_SHARE_MS = 300;
const NO_COMBINED_READS = 'gloki.issues.plainReads';

function plainReadIssues(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(NO_COMBINED_READS) ?? '[]');
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
const lacksCombinedReads = (contractId: string): boolean => plainReadIssues().includes(contractId);
function rememberNoCombinedReads(contractId: string): void {
  try {
    localStorage.setItem(NO_COMBINED_READS, JSON.stringify([...new Set([...plainReadIssues(), contractId])].slice(-500)));
  } catch {
    // A browser that keeps nothing asks again next time.
  }
}

function initiativeAdapter(contractId: string, host: ContractHost, source: ContractSource, commentExtras: () => Row) {
  let parts: Promise<Record<Part, string | undefined>> | null = null;
  const at = async (part: Part): Promise<string | undefined> => {
    if (part === 'root') return undefined;
    parts ??= (read(contractId, 'get_parts', {}, { host }) as Promise<string[]>)
      .then(([solutions, decision]) => ({ root: undefined, solutions, decision }))
      .catch((err) => {
        parts = null;
        throw err;
      });
    return (await parts)[part];
  };
  const call = async (method: string, values: Row = {}): Promise<unknown> =>
    read(contractId, method, values, { host, at: await at(partOf(method)) });
  const me = () => currentAgent() ?? '';

  // What a list shows of an issue (details, stage, roles, tally, properties)
  // comes in one read, and its discussion in another, from issues deployed
  // with those two views. A contract never changes, so one that lacks them is
  // remembered and read function by function, as before. Readers that mount
  // together share the answer.
  const together = new Map<Combined, { at: number; value: Promise<Row | null> }>();
  function combined(method: Combined): Promise<Row | null> {
    if (source !== INITIATIVE || lacksCombinedReads(contractId)) return Promise.resolve(null);
    const recent = together.get(method);
    if (recent && Date.now() - recent.at < COMBINED_SHARE_MS) return recent.value;
    const value = (call(method) as Promise<Row>).catch((err) => {
      if (/unknown method/i.test(err instanceof Error ? err.message : '')) rememberNoCombinedReads(contractId);
      return null;
    });
    together.set(method, { at: Date.now(), value });
    return value;
  }

  async function approvals(): Promise<Row[]> {
    return rows(await call('get_approvals'));
  }
  async function stakes(): Promise<Row[]> {
    return rows(await call('get_stakes')).map(stakeView);
  }

  // An issue whose organizer set up a secret vote (secretBallot.ts) points to
  // its ballot with one property. The vote's readers then answer from the
  // ballot, in the shapes the flows always read, so the vote's screens, the
  // mandate and the stage metrics all show the secret vote's outcome. Ballots
  // cast openly on this contract are then left out of every count.
  //
  // Any value in that property means the issue votes in secret. When this app
  // cannot use what it points to (a build without ballot boxes, a link or a
  // poll it cannot read, a ballot about something else, a node that does not
  // answer) the vote reads as closed and empty: never as an open vote.
  async function ballotLink(): Promise<BallotLink | 'open' | 'unusable'> {
    const value = ((await readers.get_properties()) as Record<string, string>)[SECRET_BALLOT_PROPERTY];
    return issueBallotLink(contractId, value, secretVoteAvailable());
  }
  async function secretVote(): Promise<{ link: BallotLink; poll: SecretPoll } | 'unusable' | null> {
    const link = await ballotLink();
    if (link === 'open') return null;
    if (link === 'unusable') return 'unusable';
    try {
      const poll = issuePoll(await readSecretBallot(link), contractId);
      if (poll) rememberIssueBallot(contractId, link);
      return poll ? { link, poll } : 'unusable';
    } catch (err) {
      console.error('Failed to read the issue\'s secret ballot:', err);
      return 'unusable';
    }
  }

  const readers: Record<string, () => Promise<unknown>> = {
    get_details: async () => {
      const d = ((await combined('get_overview'))?.details ?? (await call('get_details'))) as Row;
      return { ...d, createdAt: ms(d.createdAt) };
    },
    get_stage: async () => (await combined('get_overview'))?.stage ?? call('get_stage'),
    // The Python contract's reader. This one has no such function: asking the node only spends a read.
    get_initiative: async () => {
      throw new Error('unknown method "get_initiative"');
    },
    get_roles: async () => {
      const r = ((await combined('get_overview'))?.roles ?? (await call('get_roles'))) as Row;
      const endorsements: Record<string, string[]> = {};
      const endorsementCounts: Record<string, number> = {};
      for (const e of rows(r.endorsements)) {
        const keys = (e.keys as string[]) ?? [];
        endorsements[String(e.voter)] = keys;
        for (const key of keys) endorsementCounts[key] = (endorsementCounts[key] ?? 0) + 1;
      }
      return { ...r, endorsements, endorsementCounts, mergedInto: r.mergedInto || null };
    },
    get_votes: async () => Object.fromEntries(rows(await call('get_votes')).map((v) => [v.agent, v.vote])),
    get_my_vote: async () => (await call('get_my_vote', { agent: me() })) || null,
    get_tally: async () => {
      const o = await combined('get_overview');
      if (o) return { up: Number(o.up), down: Number(o.down), total: Number(o.up) + Number(o.down) };
      const [up, down, total] = ((await call('get_tally')) as string[]).map(Number);
      return { up, down, total };
    },
    get_comments: async () =>
      Object.fromEntries(rows((await combined('get_discussion'))?.comments ?? (await call('get_comments'))).map((c) => [String(c.id), {
        ...c,
        id: String(c.id),
        parentId: Number(c.parentId) ? String(c.parentId) : '',
        timestamp: ms(c.timestamp),
        sources: json(c.sources),
      }])),
    get_comment_votes: async () =>
      Object.fromEntries(rows((await combined('get_discussion'))?.votes ?? (await call('get_comment_votes'))).map((v) => [`${v.voter}:${v.commentId}`, { ...v, commentId: String(v.commentId) }])),
    get_properties: async () =>
      Object.fromEntries(rows((await combined('get_overview'))?.properties ?? (await call('get_properties'))).map((p) => [p.key, p.value])),
    get_proposals: async () => Object.fromEntries(rows(await call('get_proposals')).map((p) => [String(p.id), proposalView(p)])),
    get_approvals: async () => {
      const out: Record<string, Record<string, boolean>> = {};
      for (const a of await approvals()) (out[String(a.voter)] ??= {})[String(a.proposalId)] = true;
      return out;
    },
    get_approval_counts: async () => {
      const out: Record<string, number> = {};
      for (const a of await approvals()) out[String(a.proposalId)] = (out[String(a.proposalId)] ?? 0) + 1;
      return out;
    },
    get_my_approvals: async () =>
      Object.fromEntries((await approvals()).filter((a) => a.voter === me()).map((a) => [String(a.proposalId), true])),
    get_impact_assessments: async () =>
      Object.fromEntries(rows(await call('get_impact_assessments')).map((a) => [`${a.proposalId}:${a.author}`, {
        ...a,
        proposalId: String(a.proposalId),
        timestamp: ms(a.timestamp),
      }])),
    get_config: async () => {
      const secret = await secretVote();
      if (secret === 'unusable') return { credits_per_voter: 0, status: 'closed' };
      if (secret) return { credits_per_voter: secret.poll.credits, status: Date.now() / 1000 < secret.poll.closesAt ? 'open' : 'closed' };
      const [credits, status] = (await call('get_config')) as [string, string];
      return { credits_per_voter: Number(credits), status };
    },
    get_allocations: async () => {
      const secret = await secretVote();
      if (secret === 'unusable') return {};
      // A secret ballot names no voter and shows no choices: one empty entry per ballot cast, for the turnout.
      if (secret) return Object.fromEntries(Array.from({ length: secret.poll.cast }, (_, i) => [`ballot-${i + 1}`, {}]));
      const out: Record<string, Record<string, number>> = {};
      for (const b of rows(await call('get_allocations'))) out[String(b.voter)] = ballot(b);
      return out;
    },
    get_my_allocation: async () => {
      const secret = await secretVote();
      if (secret === 'unusable') return {};
      if (secret) {
        // Known to this device only: the ballot it made, as credits (votes squared), like an open ballot.
        return Object.fromEntries((myChoices(secret.link, me()) ?? []).map((votes, i) => [secret.poll.labels[i], votes * votes]).filter(([, credits]) => Number(credits) > 0));
      }
      return ballot((await call('get_my_allocation', { agent: me() })) as Row);
    },
    get_results: async () => {
      const secret = await secretVote();
      if (secret === 'unusable') return {};
      if (secret) return resultsAreOut(secret.poll) ? Object.fromEntries(secret.poll.labels.map((label, i) => [label, secret.poll.totals[i]])) : {};
      const totals: Record<string, number> = {};
      for (const b of rows(await call('get_allocations'))) {
        for (const [id, credits] of Object.entries(ballot(b))) totals[id] = (totals[id] ?? 0) + Math.sqrt(credits);
      }
      return totals;
    },
    get_my_stake: async () => {
      const [found, s] = (await call('get_my_stake', { agent: me() })) as [boolean, Row];
      return found ? stakeView(s) : null;
    },
    get_stakes: async () => Object.fromEntries((await stakes()).map((s) => [s.voter, s])),
    get_total_conviction: async () => {
      const list = await stakes();
      return { total: list.reduce((sum, s) => sum + Number(s.weight), 0), count: list.length, model: 'time_accrual_v1' };
    },
    get_conviction_by_country: async () => {
      const out: Record<string, number> = {};
      for (const s of await stakes()) {
        const country = String(s.country || 'OTHER');
        out[country] = (out[country] ?? 0) + Number(s.weight);
      }
      return out;
    },
  };

  return {
    async read(method: IMethod): Promise<unknown> {
      const reader = readers[method.name];
      return reader ? reader() : call(method.name, method.values ?? {});
    },
    async write(method: IMethod): Promise<unknown> {
      // An open ballot on an issue that votes in secret would show how its voter voted, and count for nothing.
      if (method.name === 'allocate' && (await ballotLink()) !== 'open') throw new Error('This issue votes by secret ballot');
      // Once an issue points to its ballot, this app does not move or remove that link: ballots cast there would be set aside.
      if (method.name === 'set_property' && method.values?.key === SECRET_BALLOT_PROPERTY && (await ballotLink()) !== 'open') {
        throw new Error('This issue\'s secret vote cannot be replaced');
      }
      let result: unknown;
      try {
        result = await write(contractId, method.name, toValues(method.name, method.values ?? {}, commentExtras), {
          at: await at(partOf(method.name)),
          guest: { host, ...source },
        });
      } finally {
        together.clear();
      }
      // New comments and proposals are known to the flows by string ids.
      return method.name === 'add_comment' || method.name === 'add_proposal' ? String(result) : result;
    },
  };
}

function ballot(b: Row | undefined): Record<string, number> {
  const ids = (b?.proposalIds as string[]) ?? [];
  const credits = (b?.credits as string[]) ?? [];
  return Object.fromEntries(ids.map((id, i) => [String(id), Number(credits[i])]));
}

/** Records where an initiative lives, so the flows' calls reach it. */
export function registerInitiativeHost(contractId: string, address: string, agent: string): void {
  if (isDemoContract(contractId) || !/^https?:\/\//.test(address) || !agent) return;
  registerHostedContract(contractId, initiativeAdapter(contractId, { server: address, agent }, INITIATIVE, () => ({})));
}

/**
 * Records where another contract with an initiative's discussion functions
 * lives (the forum), so the discussion flows' calls reach it.
 * `commentExtras` are further values its add_comment takes.
 */
export function registerDiscussionHost(
  contractId: string,
  host: ContractHost,
  source: ContractSource,
  commentExtras: () => Record<string, unknown>,
): void {
  registerHostedContract(contractId, initiativeAdapter(contractId, host, source, commentExtras));
}

/**
 * Deploys a fresh initiative on the creator's own node (silently under their
 * trust, and made public), then records a reference to it on the
 * community. The creator becomes its author.
 */
export async function createInitiativeOnChain({
  serverUrl,
  publicKey,
  communityId,
  details,
}: {
  serverUrl: string;
  publicKey: string;
  communityId: string;
  details: InitiativeDetails;
}): Promise<string> {
  const contractId = await deploy({
    ...INITIATIVE,
    name: details.description,
    args: { ...details },
  });
  registerInitiativeHost(contractId, serverUrl, publicKey);
  await addInitiative(communityId, serverUrl, contractId);
  return contractId;
}
