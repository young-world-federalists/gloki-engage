// Reads a finished, published round the way the public result page does, and
// turns it into the `RoundExport` the dataset is built from (dataset.mjs).
//
// The page's own readers (src/services/pilot/real/record.ts and twoBallots.ts)
// are written for the browser and answer totals; here every ballot is needed.
// So the same reads are made here, in the same order and with the same checks,
// and everything that decides or counts is the app's own code: rules.ts,
// twoBallotsCore.ts and the ballot library. No session, no key, no community:
// unsigned reads of what anyone can read.
import { recordRefFromParams } from '../../src/services/pilot/paths.ts';
import { checkLabel, sameAgent, splitDraftText } from '../../src/services/pilot/rules.ts';
import { draftIdsOf, pairProblem, parseLink } from '../../src/services/pilot/real/twoBallotsCore.ts';
import * as B from '../../src/services/ballot/index.ts';

const NO_PASS = `0x${'00'.repeat(32)}`;
/** Ballots per read: an unsigned read runs out of gas somewhere above a hundred of them (about 140 on ibc 0.3.0). */
const PAGE = 50;

/** The record a public address names: the whole link or its path, read as the result page reads it, or the three parts. */
export function recordAddress(parts) {
  const [host, agentId, recordId] = parts;
  const ref = recordRefFromParams(parts.length === 1
    ? { '*': /\/result\/([^?#]+)/.exec(parts[0])?.[1] ?? '' }
    : { host, agent: agentId, recordId });
  const { server, agent, record } = ref ?? {};
  const fits = /^https?:\/\/[^\s]+$/.test(server ?? '') && /^0x[0-9a-fA-F]{40}$/.test(agent ?? '') && /^0x[0-9a-f]{64}$/.test(record ?? '');
  if (!fits) throw new Error('This is not the address of a published result. Give the link of the public result page, or its three parts: the node, the publisher and the record.');
  return { server: server.replace(/\/+$/, ''), agent, record };
}

/** The beacon chain this build's ballot boxes seal to, and where to ask for its signatures, from `VITE_BALLOT_NETWORK`. */
export function networkOf(setting) {
  const raw = JSON.parse(setting);
  const boxes = (raw.boxes ?? []).map((b) => B.trimBoxUrl(typeof b === 'string' ? b : b.url));
  if (!raw.chain || boxes.length === 0) throw new Error('The ballot network setting needs a chain and at least one box.');
  return { chain: B.beaconChainOf(raw.chain), sources: raw.sources ?? boxes };
}

async function readRecord(read, ref) {
  const ask = (method, at) => read(ref, ref.record, method, { pass: NO_PASS }, at ? { at } : {});
  const details = await ask('get_details');
  const properties = await ask('get_properties');
  const [solutions] = await read(ref, ref.record, 'get_parts', {});
  const proposals = await ask('get_proposals', solutions);
  let value = null;
  try { value = JSON.parse(properties.find((p) => p.key === 'pilot_public')?.value ?? 'null'); } catch { /* not a record */ }
  const link = parseLink(value?.ballot);
  if (value?.v !== 1 || !link || !sameAgent(details.author, ref.agent) || !['approval', 'quadratic'].includes(value.decides) || !Array.isArray(value.texts)) {
    throw new Error('This address is not a published round.');
  }
  const texts = value.texts.map(([id, at]) => {
    const found = proposals.find((p) => Number(p.id) === at && p.causeId === String(id) && sameAgent(p.author, ref.agent));
    if (!found) throw new Error(`The record does not hold the text of draft ${id}.`);
    return { id, ...splitDraftText(found.text) };
  });
  return { title: String(value.title ?? ''), decides: value.decides, link, texts };
}

async function readPoll(read, link, number, chain) {
  const vote = await read(link, link.contract, 'get_vote', { poll_id: number });
  const poll = B.pollOf(number, vote.poll);
  let safe = true;
  try { B.assertSafeToSeal(poll.timelock, poll.closes_at, poll.opening_ends_at, { trustedBeacons: [chain.hash] }); } catch { safe = false; }
  const roll = vote.commitments.map(BigInt);
  const [cast, counted, spoiled] = [vote.poll.cast, vote.poll.counted, vote.poll.spoiled].map(Number);
  return {
    poll, vote, roll,
    facts: {
      poll: number, kind: poll.kind, labels: poll.labels, credits: poll.credits, minRoll: poll.min_roll, closesAt: poll.closes_at,
      opensAt: B.opensAt(poll), openingEndsAt: poll.opening_ends_at, cast, counted, spoiled, safe,
      subject: vote.subject, scope: poll.scope, ownScope: B.pollScope(vote.subject, number), roll,
    },
  };
}

/** Every ballot of a poll, opened here, and this machine's own recount against the ledger. */
async function openPoll(read, link, { poll, vote, roll }, { signatureOf, recount, verificationKey }) {
  const ballots = [];
  for (let next = 1; ; next += PAGE) {
    const page = await read(link, link.contract, 'get_ballots', { poll_id: poll.id, first: next, limit: PAGE });
    ballots.push(...B.castBallotsOf(page, next));
    if (page.length < PAGE) break;
  }
  const signature = await signatureOf(poll.timelock);
  // As if none were opened yet: each is opened here, whatever the ledger says of it.
  const { openings } = await B.openBallots(poll, ballots.map((b) => ({ ...b, state: 0 })), signature);
  const reported = { totals: vote.poll.totals.map(BigInt), counted: Number(vote.poll.counted), spoiled: Number(vote.poll.spoiled) };
  const { agrees } = await recount(poll, ballots, signature, reported, { root: B.rollOf(roll).root, verificationKey });
  return { cast: ballots.length, agrees, choices: openings.map((o) => o.choices).filter((c) => B.choicesProblem(poll, c) === null).map((c) => c.map(Number)) };
}

/**
 * What a published round holds, read and counted on this machine.
 *
 * @param {(host: {server: string, agent: string}, contract: string, method: string, values: object, options?: {at?: string}) => Promise<any>} read
 *   an unsigned read of a contract's public copy
 * @param {{server: string, agent: string, record: string}} ref
 * @param {{chain: object, signatureOf: (timelock: object) => Promise<string>, verificationKey: unknown, recount?: typeof B.recount}} using
 */
export async function readPublishedRound(read, ref, using) {
  const record = await readRecord(read, ref);
  const { link, decides } = record;
  const deciding = await readPoll(read, link, link.deciding, using.chain);
  const comparison = await readPoll(read, link, link.comparison, using.chain);
  const problem = pairProblem(deciding.facts, comparison.facts, { decides });
  if (problem) throw new Error(`The ballot of this round cannot be used: ${problem}.`);
  const how = { recount: B.recount, ...using };
  const polls = {};
  for (const one of [deciding, comparison]) polls[one.poll.kind] = { ...one.facts, ...(await openPoll(read, link, one, how)) };
  return { ...record, subject: deciding.vote.subject, labels: deciding.poll.labels, polls };
}

/** By content, highest first. The ledger's order stays out of the export: with it, two ballots of one person could be paired. */
const byContent = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };

/**
 * A round as read, as the export. Refuses a count the recount does not confirm.
 * @returns {{ data: import('./dataset.mjs').RoundExport, notes: string[] }}
 */
export function roundExport({ title, decides, texts, subject, labels, polls }) {
  const wrong = Object.values(polls).filter((p) => !p.agrees).map((p) => p.kind);
  if (wrong.length > 0) {
    throw new Error(`This machine’s own count does not match the ledger’s for: ${wrong.join(', ')}. Ballots may still be waiting to be opened, which can take a day. Open the public result page and see what it says. Nothing was written.`);
  }
  const notes = [];
  const drafts = draftIdsOf(labels).map((id, i) => {
    const published = texts.find((d) => d.id === id);
    if (published && checkLabel(labels[i], published)) return { id, title: published.title, cosigners: null, text: published.body };
    notes.push(`Draft ${id}: the published text is not the text people voted on, so its text is left out.`);
    return { id, title: published?.title || `Draft ${id}`, cosigners: null };
  });
  notes.push('Co-signers are not on the public record. Fill in `cosigners` by hand from the organizer’s page, or leave them at null.');
  return {
    notes,
    data: {
      format: 'pilot-round-export',
      v: 1,
      synthetic: false,
      round: {
        id: subject, title, decides, credits: polls.quadratic.credits, eligible: polls[decides].roll.length,
        closesAt: new Date(polls[decides].closesAt * 1000).toISOString(),
      },
      drafts,
      ballots: { approval: [...polls.approval.choices].sort(byContent), quadratic: [...polls.quadratic.choices].sort(byContent) },
      cast: { approval: polls.approval.cast, quadratic: polls.quadratic.cast },
    },
  };
}

