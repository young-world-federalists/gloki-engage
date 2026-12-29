// An initiative (an issue): GlokiEngageInitiative.sol, deployed by its
// creator on their own node and made public. The community keeps only a
// reference to it ({address, agent, contract}). Members read the creator's
// public copy, and become guests on their first write.
//
// The flows call it by the names, values and result shapes they always used
// (contractRead / contractWrite); the adapter below maps them onto the
// Solidity functions, which live in three contracts of one world: the root,
// Solutions and Decision.
//
// Every read of an issue takes a reader pass. An open issue takes any; an
// issue of a members-only community takes that community's, which the adapter
// asks the community for (issuePass: only for an issue the community lists).
// There a member also enters once, with the pass, before their first act.
// Issues deployed before reads took a pass are remembered and read without.
import { NO_PASS, addInitiative, communityAccess, expectIssue, getInitiativeRefs, issuePass, listedHost } from './glokiEngageCommunity';
import { registerHostedContract } from '../contractHosts';
import { isDemoContract } from '../demo/demoRegistry';
import { currentAgent, deploy, read, write, writesSeen, type ContractHost, type ContractSource } from '../ibc';
import { unchangedBy } from './issueWrites';
import { afterIssueWrite } from '../push/onWrite';
import { INITIATIVE } from '../contractSources';
import { isFirstHome, type IssueHomes } from './issueListing';
import { errorCode } from '../errorText';
import { settleWrite, writeOutcome, type Settled } from '../lostAnswer';
import { forgetStarted, keepStarted, readStarted, sameDetails, type StartKey, type StartedIssue } from './startedIssue';
import type { IMethod } from '../interfaces';
import { plannedSecret, resultDueAt, resultIsOut, shownStage } from '../pathway/plan';
import { ballotMissed } from '../pathway/secretCount';
import { voteClockReady, voteNow } from '../pathway/voteClock';
import { coded } from '../errorText';
import {
  SECRET_BALLOT_PROPERTY,
  SECRET_VOTE_NOT_COUNTED,
  issueBallotLink,
  issuePoll,
  myBallot,
  myChoices,
  rememberIssueBallot,
  readSecretBallot,
  resultsAreOut,
  secretVoteAvailable,
  wentUncounted,
  type BallotLink,
  type SecretBallotState,
  type SecretPoll,
} from './secretBallot';

/** The name of the error an open ballot gets on an issue that votes by secret ballot: nothing was sent. */
export const SECRET_BALLOT_REQUIRED = 'SecretBallotRequired';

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

const NO_PASS_READS = 'gloki.issues.passlessReads';
const ENTERED = 'gloki.issues.entered';

function kept(key: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
function keep(key: string, entry: string): void {
  try {
    localStorage.setItem(key, JSON.stringify([...new Set([...kept(key), entry])].slice(-500)));
  } catch {
    // A browser that keeps nothing asks again next time.
  }
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const nodeOf = (address: string): string => {
  try {
    return new URL(address).origin;
  } catch {
    return address;
  }
};
const takesNoPass = (err: unknown): boolean => /unexpected argument "?pass/i.test(errorText(err));
// The reads that take no pass in any issue: what its parts ask each other, and whether it is members-only.
const PASSLESS = new Set(['get_stage', 'is_members_only']);

/** A counted poll's hearts by solution. No ballot counted is no result: every choice at zero would name the first one the winner. */
const secretTotals = (poll: SecretPoll): Record<string, number> =>
  poll.counted > 0 ? Object.fromEntries(poll.labels.map((label, i) => [label, poll.totals[i]])) : {};

function initiativeAdapter(
  contractId: string,
  host: ContractHost,
  source: ContractSource,
  commentExtras: () => Row,
  communityId?: string,
) {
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
  const me = () => currentAgent() ?? '';

  // The pass this issue's reads take. Once the community has given one it is
  // kept: a pass never changes. Until then (a community that does not list the
  // issue yet, or that the user is not a member of) it is asked for again.
  let known = '';
  const pass = async (): Promise<string> => {
    if (known || !communityId) return known || NO_PASS;
    const given = await issuePass(communityId, contractId, host).catch(() => NO_PASS);
    if (given !== NO_PASS) known = given;
    return given;
  };

  // An issue deployed before reads took a pass refuses the argument. It is
  // then read without, and remembered once such a read has worked: a refusal
  // alone could also be a function that takes no pass in any issue.
  // What this browser remembers of an issue is kept per node and agent it
  // was learnt from: a link can name any node, and another node's answers
  // must not decide how the true one is read.
  const here = `${contractId} ${nodeOf(host.server)} ${host.agent}`.toLowerCase();
  let passless = source !== INITIATIVE || kept(NO_PASS_READS).includes(here);
  const call = async (method: string, values: Row = {}): Promise<unknown> => {
    // An issue's read keeps its answer through the writes that cannot change it (issueWrites.ts).
    const where = { host, at: await at(partOf(method)), ...(source === INITIATIVE ? { unchangedBy: unchangedBy(partOf(method), method) } : {}) };
    if (passless || PASSLESS.has(method)) return read(contractId, method, values, where);
    try {
      return await read(contractId, method, { ...values, pass: await pass() }, where);
    } catch (err) {
      if (!takesNoPass(err)) throw err;
    }
    const answer = await read(contractId, method, values, where);
    passless = true;
    keep(NO_PASS_READS, here);
    return answer;
  };

  // In a members-only issue a member enters once, with the pass, before they
  // act; the issue's author and co-authors need not. Remembered per person.
  const guest = { host, ...source };
  let entered = false;
  async function enterFirst(): Promise<void> {
    if (passless || entered) return;
    const mine = await pass();
    if (mine === NO_PASS) return;
    const entry = `${me()} ${here}`.toLowerCase();
    if (!kept(ENTERED).includes(entry)) {
      if ((await call('has_entered', { agent: me() })) !== true) await write(contractId, 'enter', { pass: mine }, { guest });
      keep(ENTERED, entry);
    }
    entered = true;
  }

  // What a list shows of an issue (details, stage, roles, tally, properties)
  // comes in one read, and its discussion in another, from issues deployed
  // with those two views. A contract never changes, so one that lacks them is
  // remembered and read function by function, as before. Readers that mount
  // together share the answer, until the issue is written to.
  const together = new Map<Combined, { at: number; writes: number; value: Promise<Row | null> }>();
  function combined(method: Combined): Promise<Row | null> {
    if (source !== INITIATIVE || lacksCombinedReads(contractId)) return Promise.resolve(null);
    const recent = together.get(method);
    const writes = writesSeen(contractId);
    if (recent && recent.writes === writes && Date.now() - recent.at < COMBINED_SHARE_MS) return recent.value;
    // Only an issue without the view is read function by function. Any other
    // failure is the read's own, and is reported as it is.
    const value = (call(method) as Promise<Row>).catch((err) => {
      if (!/unknown method/i.test(errorText(err))) throw err;
      rememberNoCombinedReads(contractId);
      return null;
    });
    together.set(method, { at: Date.now(), writes, value });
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
  // answer) the vote reads as closed and empty: never as an open vote. `get_config` says which it was
  // (`count`): 'unread' when the node did not answer, 'unusable' when asking again would not help.
  async function ballotLink(): Promise<BallotLink | 'open' | 'unusable'> {
    const value = ((await readers.get_properties()) as Record<string, string>)[SECRET_BALLOT_PROPERTY];
    return issueBallotLink(contractId, value, secretVoteAvailable());
  }
  async function secretVote(): Promise<{ link: BallotLink; poll: SecretPoll; state: SecretBallotState } | 'unusable' | 'unread' | null> {
    const link = await ballotLink();
    if (link === 'open') return null;
    if (link === 'unusable') return 'unusable';
    try {
      const state = await readSecretBallot(link);
      const poll = issuePoll(state, contractId);
      if (poll) rememberIssueBallot(contractId, link);
      return poll ? { link, poll, state } : 'unusable';
    } catch (err) {
      console.error('Failed to read the issue\'s secret ballot:', err);
      return 'unread';
    }
  }

  const readers: Record<string, () => Promise<unknown>> = {
    get_details: async () => {
      const d = ((await combined('get_overview'))?.details ?? (await call('get_details'))) as Row;
      return { ...d, createdAt: ms(d.createdAt) };
    },
    // The stage every screen shows: a vote whose kept closing time has passed shows its Result, though
    // nobody moved the ledger on (services/pathway/plan.ts `resultIsOut`).
    get_stage: async () => {
      const stage = (await combined('get_overview'))?.stage ?? (await call('get_stage'));
      if (stage !== 'vote') return stage;
      await voteClockReady();
      return shownStage(stage, (await readers.get_properties()) as Record<string, string>);
    },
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
      if (typeof secret === 'string') return { credits_per_voter: 0, status: 'closed', count: secret };
      if (secret) {
        const { poll, state } = secret;
        await voteClockReady();
        const now = voteNow() / 1000;
        // Where the count stands, for a result that shows by itself at the close (services/pathway/secretCount.ts):
        // the roll, who could vote, is the ballot's own, and every number comes from this one reading.
        const count = resultsAreOut(poll, now) ? 'out' : wentUncounted(poll, now) ? 'failed' : 'counting';
        // From this device's own receipt and the list every reader fetches: nothing is asked for it.
        return {
          credits_per_voter: poll.credits,
          status: now < poll.closesAt ? 'open' : 'closed',
          count,
          roll: state.commitments.length,
          cast: poll.cast,
          counted: poll.counted,
          spoiled: poll.spoiled,
          results: count === 'out' ? secretTotals(poll) : {},
          missed: ballotMissed(myBallot(state, me()), poll.closesAt, now),
        };
      }
      const [credits, status] = (await call('get_config')) as [string, string];
      // A vote past its kept closing time is closed, though the ledger still says "vote" (`by_itself`: nobody ended it).
      const byItself = status === 'open' && (await readers.get_stage()) === 'mandate';
      return { credits_per_voter: Number(credits), status: byItself ? 'closed' : status, by_itself: byItself };
    },
    get_allocations: async () => {
      const secret = await secretVote();
      if (typeof secret === 'string') return {};
      // A secret ballot names no voter and shows no choices: one empty entry per ballot cast, for the turnout.
      if (secret) return Object.fromEntries(Array.from({ length: secret.poll.cast }, (_, i) => [`ballot-${i + 1}`, {}]));
      const out: Record<string, Record<string, number>> = {};
      for (const b of rows(await call('get_allocations'))) out[String(b.voter)] = ballot(b);
      return out;
    },
    get_my_allocation: async () => {
      const secret = await secretVote();
      if (typeof secret === 'string') return {};
      if (secret) {
        // Known to this device only: the ballot it made, as credits (votes squared), like an open ballot.
        return Object.fromEntries((myChoices(secret.link, me()) ?? []).map((votes, i) => [secret.poll.labels[i], votes * votes]).filter(([, credits]) => Number(credits) > 0));
      }
      return ballot((await call('get_my_allocation', { agent: me() })) as Row);
    },
    get_results: async () => {
      const secret = await secretVote();
      if (typeof secret === 'string') return {};
      if (secret) return resultsAreOut(secret.poll, voteNow() / 1000) ? secretTotals(secret.poll) : {};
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
      // So would one sent while a vote planned as secret is being set up, before its ballot's link is stored
      // (`vote_plan`, services/pathway/plan.ts; read leniently, so a plan this app cannot read in full still counts;
      // a stale plan, left by a move that failed while the issue reached the Vote another way, does not).
      let timeLeft: (() => number) | undefined;
      if (method.name === 'allocate') {
        await voteClockReady();
        const properties = (await readers.get_properties()) as Record<string, string>;
        const link = issueBallotLink(contractId, properties[SECRET_BALLOT_PROPERTY], secretVoteAvailable());
        if (link !== 'open' || plannedSecret(properties)) {
          const err = new Error('This issue votes by secret ballot');
          err.name = SECRET_BALLOT_REQUIRED;
          throw err;
        }
        // The contract takes a ballot for as long as the ledger's stage is "vote", so also after a kept
        // close, and a ballot carries no time: one sent late would count, unseen. So none is sent late,
        // and the node's page closes when the vote does (services/approvalDeadline.ts).
        if (resultIsOut(properties, 'vote')) throw coded('Voting has closed', 'too-late');
        const due = resultDueAt(properties, 'vote');
        if (due) timeLeft = () => Date.parse(due) - voteNow();
      }
      // Once an issue points to its ballot, this app does not move or remove that link: ballots cast there would be set aside.
      if (method.name === 'set_property' && method.values?.key === SECRET_BALLOT_PROPERTY && (await ballotLink()) !== 'open') {
        throw new Error('This issue\'s secret vote cannot be replaced');
      }
      // Past the Vote stage the ballot is no longer shown, so people who have not voted yet would lose their vote,
      // and the next stage would open with no result.
      // It fails closed: a secret vote this app cannot read, or cannot read just now, does not let the issue move on.
      if (method.name === 'set_stage' && method.values?.stage === 'mandate') {
        const link = await ballotLink();
        if (link !== 'open') {
          const poll = link === 'unusable' ? null : issuePoll(await readSecretBallot(link, true), contractId);
          if (!poll || (!resultsAreOut(poll) && !wentUncounted(poll))) {
            const err = new Error('This issue\'s secret vote has not been counted yet');
            err.name = SECRET_VOTE_NOT_COUNTED;
            throw err;
          }
        }
      }
      let result: unknown;
      try {
        await enterFirst();
        result = await write(contractId, method.name, toValues(method.name, method.values ?? {}, commentExtras), {
          at: await at(partOf(method.name)),
          guest,
          ...(timeLeft ? { timeLeft } : {}),
        });
      } finally {
        together.clear();
      }
      afterIssueWrite({ issueId: contractId, host, communityId, method: method.name, values: method.values, result });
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

// One adapter per issue, node, agent and community: it keeps what it learned
// (the issue's parts, its pass), and pages register an issue on every render.
// `page`: a page or an act went by it, not only a list read in the background.
const registered = new Map<string, { as: string; communityId: string; listed: boolean; reader: string | null; page: boolean }>();

const lower = (text: string | undefined): string => (text ?? '').toLowerCase();

// Which of the reader's communities listed each issue first, of the lists read so far.
let firstHomes: { reader: string | null; homes: IssueHomes } = { reader: null, homes: new Map() };
function homesOfReader(): IssueHomes {
  if (firstHomes.reader !== currentAgent()) firstHomes = { reader: currentAgent(), homes: new Map() };
  return firstHomes.homes;
}

function registerHost(contractId: string, address: string, agent: string, communityId: string | undefined, page: boolean): void {
  if (isDemoContract(contractId) || !/^https?:\/\//.test(address) || !agent) return;
  const as = [address, agent, communityId ?? ''].join(' ');
  const host = communityId ? listedHost(communityId, contractId) : null;
  const listed = !!host && host.server === address && lower(host.agent) === lower(agent);
  const known = registered.get(contractId)?.as === as;
  registered.set(contractId, { as, communityId: lower(communityId), listed, reader: currentAgent(), page });
  if (known) return;
  registerHostedContract(contractId, initiativeAdapter(contractId, { server: address, agent }, INITIATIVE, () => ({}), communityId));
}

/**
 * Records where an initiative lives, so the flows' calls reach it, and which
 * community it is said to belong to: the community its reader pass would come
 * from, if that community lists it. For the page or the act that is about this
 * issue in this community: it replaces what another community said.
 */
export function registerInitiativeHost(contractId: string, address: string, agent: string, communityId?: string): void {
  registerHost(contractId, address, agent, communityId, true);
}

/**
 * The same for every issue of a community's list, as lists read them in the background. Two communities
 * can list one issue at different nodes: the listing a page went by stays, so another community's list
 * never moves an issue under an open page. With no page on it, the community that listed it first says
 * where it is kept, whichever list is read first: a later listing may name a node that does not hold it.
 */
export function registerListedInitiatives(communityId: string, refs: { address: string; agent: string; contract: string; at?: number }[]): void {
  for (const ref of refs) {
    const first = isFirstHome(homesOfReader(), lower(communityId), ref);
    const there = registered.get(ref.contract);
    const own = there?.communityId === lower(communityId);
    if (there?.listed && !own && there.reader === currentAgent() && (there.page || !first)) continue;
    registerHost(ref.contract, ref.address, ref.agent, communityId, own && !!there?.page);
  }
}

/** The page that went by this community's listing is gone: the lists read the issue where it was listed first again. */
export function releaseInitiativeHost(contractId: string, communityId: string): void {
  const there = registered.get(contractId);
  if (!there?.page || there.communityId !== lower(communityId)) return;
  there.page = false;
  const home = homesOfReader().get(lower(contractId))?.community;
  const host = home && home !== there.communityId ? listedHost(home, contractId) : null;
  if (host) registerHost(contractId, host.server, host.agent, home, false);
}

/** Whether calls to the issue go where this community, and no other, says it is kept. */
export const isHostedFrom = (communityId: string, contractId: string): boolean =>
  registered.get(contractId)?.communityId === lower(communityId);

/** Sends calls to the issue where this community's list, as last read, says it is kept. False when that list does not have it. */
export function hostFromCommunity(communityId: string, contractId: string): boolean {
  const host = listedHost(communityId, contractId);
  if (host) registerInitiativeHost(contractId, host.server, host.agent, communityId);
  return !!host;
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

/** What a members-only issue is deployed as: its title is in its text, which strangers cannot read. */
const MEMBERS_ONLY_ISSUE_NAME = 'Issue';

/**
 * The issue is not known to be posted. `settled` says whether it certainly is not (`notSaved`) or
 * nobody knows (`unknown`). Trying again is safe either way: it goes on with the same contract.
 */
export class IssueNotStarted extends Error {
  readonly settled: Exclude<Settled<unknown>, { state: 'saved' }>;
  constructor(settled: Exclude<Settled<unknown>, { state: 'saved' }>, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'IssueNotStarted';
    this.settled = settled;
  }
}

/**
 * An earlier try did post the issue, with the words it had then, and the text has changed since.
 * Nothing was sent: members may have answered those words, and the new text may be another issue's.
 */
export class IssueStartedBefore extends Error {
  readonly issueId: string;
  constructor(issueId: string) {
    super('An earlier try posted this issue with other words');
    this.name = 'IssueStartedBefore';
    this.issueId = issueId;
  }
}

const SET_UP_TRIES = 3;
const SET_UP_PAUSE_MS = 1500;

/** A members-only issue's words and pass. Tried again after a lost answer, as a community's are. */
async function setUpIssue(contractId: string, pass: string, details: InitiativeDetails): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      await write(contractId, 'set_up', { reader_pass: pass, ...details });
      return;
    } catch (err) {
      // An answer that was lost: an earlier try did get through.
      if (/already set up/i.test(errorText(err))) return;
      // A "no" (the person's or the node's) is an answer: only a lost one is worth another try.
      if (tries === SET_UP_TRIES || writeOutcome(err) === 'notWritten') throw err;
      await new Promise((resolve) => setTimeout(resolve, SET_UP_PAUSE_MS));
    }
  }
}

/**
 * Deploys a fresh initiative on the creator's own node (silently under their
 * trust, and made public), then records a reference to it on the
 * community. The creator becomes its author.
 *
 * Each step's lost answer is settled by itself. What is not finished is kept
 * (startedIssue.ts), so calling again for the same `form` goes on with the
 * contract that is there and never makes a second issue while the first may be
 * listed. Throws IssueNotStarted or IssueStartedBefore.
 */
export async function createInitiativeOnChain({
  serverUrl,
  publicKey,
  communityId,
  details,
  form = 'issue',
}: {
  serverUrl: string;
  publicKey: string;
  communityId: string;
  details: InitiativeDetails;
  form?: string;
}): Promise<string> {
  // A community that does not answer gets no issue: created open by mistake,
  // a members-only community's issue would be readable by anyone.
  const { membersOnly, pass } = await communityAccess(communityId);
  const key: StartKey = { person: publicKey, communityId, form };
  const lookFor = (contractId: string) => async (): Promise<boolean> =>
    (await getInitiativeRefs(communityId)).some(
      (r) => r.contract.toLowerCase() === contractId.toLowerCase() && r.agent.toLowerCase() === publicKey.toLowerCase(),
    );
  /** The issue is where its readers' calls reach it, and its pass reaches it before the community lists it. */
  const known = (contractId: string) => {
    expectIssue(communityId, contractId, { server: serverUrl, agent: publicKey });
    registerInitiativeHost(contractId, serverUrl, publicKey, communityId);
  };

  let started = readStarted(key);
  if (started?.maybeListed) {
    // An earlier press may have posted it: look, once, before anything is sent.
    const lost = new Error('no result for request: an earlier try');
    const earlier = await settleWrite(lost, lookFor(started.contractId), { pausesMs: [] });
    if (earlier.state === 'unknown') throw new IssueNotStarted(earlier, lost);
    if (earlier.state === 'saved') {
      known(started.contractId);
      forgetStarted(key);
      if (!sameDetails(started.details, details)) throw new IssueStartedBefore(started.contractId);
      return started.contractId;
    }
  } else if (started && !sameDetails(started.details, details)) {
    // Never listed, so nobody can come across it: the new words get a contract of their own.
    started = null;
  }

  if (!started) {
    // A node sends an issue's deploy (its name and what it was created with) to
    // every guest, and an issue cannot choose its guests. So a members-only
    // issue is deployed with no title and no text, and gets its text and the
    // community's pass in its first transaction, which guests are not sent.
    let contractId: string;
    try {
      contractId = membersOnly
        ? await deploy({
          ...INITIATIVE,
          name: MEMBERS_ONLY_ISSUE_NAME,
          args: { description: '', explanation: '', links: [], countries: [], members_only: true },
        })
        : await deploy({ ...INITIATIVE, name: details.description, args: { ...details, members_only: false } });
    } catch (err) {
      // Whatever became of the contract, the community was never asked to list it: nothing is posted.
      throw new IssueNotStarted({ state: 'notSaved' }, err);
    }
    started = { contractId, details, maybeListed: false };
    keepStarted(key, started);
  }
  const { contractId } = started;
  const keep = (change: Partial<StartedIssue>) => {
    started = { ...started!, ...change };
    keepStarted(key, started);
  };

  try {
    // Also on a contract an earlier press set up: it answers "already set up".
    if (membersOnly && !started.maybeListed) await setUpIssue(contractId, pass, details);
    if (!sameDetails(started.details, details)) {
      // Asked to be listed and not on the list, and the text has changed since: the same contract gets
      // the new words, because a slow node may list it yet and a second issue could not be removed.
      keep({ details: null });
      await write(contractId, 'set_details', { ...details });
      keep({ details });
    }
  } catch (err) {
    // A contract that is not there, or takes no words, would refuse every later press too.
    if (!started.maybeListed && ['refused', 'not-found'].includes(errorCode(err) ?? '')) forgetStarted(key);
    throw new IssueNotStarted({ state: 'notSaved' }, err);
  }
  known(contractId);

  const before = started.maybeListed;
  // Noted before it is sent: the page may be closed while the answer is awaited.
  keep({ maybeListed: true });
  try {
    await addInitiative(communityId, serverUrl, contractId);
  } catch (err) {
    if (!before && writeOutcome(err) === 'notWritten') keep({ maybeListed: false });
    const settled = await settleWrite(err, lookFor(contractId));
    if (settled.state !== 'saved') throw new IssueNotStarted(settled, err);
  }
  forgetStarted(key);
  return contractId;
}
