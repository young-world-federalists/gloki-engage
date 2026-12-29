// Tests of the round exporter against a node made up here: its replies have the
// form of the real contracts' replies, and its ballots are really sealed,
// proven and opened by the ballot library. No network is asked.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../../src/services/ballot/index.ts';
import { artifacts, NOW, testNetwork, verificationKey, WHILE_OPEN } from '../../src/services/ballot/testSupport.ts';
import { joinDraftText, labelFor } from '../../src/services/pilot/rules.ts';
import { buildDataset, exportProblems } from './dataset.mjs';
import { networkOf, readPublishedRound, recordAddress, roundExport } from './round-source.mjs';

after(() => B.shutdownProver());

const hex = (byte, length) => `0x${byte.repeat(length)}`;
const AGENT = hex('ab', 20);
const RECORD = hex('01', 32), SOLUTIONS = hex('02', 20), BALLOT = hex('03', 32), SUBJECT = hex('04', 32);
const NODE = 'https://node.example';
const DRAFTS = [{ id: 4, title: 'Peace', body: 'One.\n\nTwo.' }, { id: 2, title: 'Climate, now', body: 'Three.' }];
const net = testNetwork();
const using = { chain: net.chain, signatureOf: async () => net.signature(), verificationKey };

/** A finished round with these ballots, as its node answers unsigned reads. */
async function finishedNode({ approval, quadratic }) {
  const people = Array.from({ length: 4 }, () => B.voterIdentityFor(B.newVoterSecret(), 'community'));
  const roll = B.rollOf(people.map((p) => p.commitment));
  const labels = DRAFTS.map(labelFor);
  const polls = {};
  for (const [i, [kind, rows]] of [['approval', approval], ['quadratic', quadratic]].entries()) {
    const poll = {
      id: i + 1, kind, labels, options: 2, credits: kind === 'quadratic' ? 25 : 0, min_roll: 3,
      closes_at: NOW - 99_900, opening_ends_at: NOW + 86_400, scope: B.pollScope(SUBJECT, i + 1), timelock: net.timelock,
    };
    const ballots = [];
    for (const [k, row] of rows.entries()) {
      const { ballot } = await B.makeBallot({ identity: people[k], roll, poll, choices: row.map(BigInt), artifacts, rules: net.rules, now: WHILE_OPEN, singleThread: true });
      const { nullifier, commitment, sealed_choices, points } = B.castValues(ballot);
      ballots.push({ nullifier, commitment, sealed_choices, points, state: '1' });
    }
    polls[i + 1] = {
      record: {
        question: 'Vote', kind, labels, options: '2', credits: String(poll.credits), min_roll: '3', closes_at: String(poll.closes_at),
        opening_ends_at: String(poll.opening_ends_at), scope: poll.scope.toString(), timelock: JSON.stringify(net.timelock),
        cast: String(rows.length), counted: String(rows.length), spoiled: '0', totals: labels.map((_, c) => String(rows.reduce((sum, r) => sum + r[c], 0))),
      },
      ballots,
    };
  }
  const property = {
    v: 1, title: 'Which resolution?', decides: 'approval', texts: [[4, 1], [2, 2]],
    ballot: { v: 1, contract: BALLOT, server: NODE, agent: AGENT, deciding: 1, comparison: 2 },
  };
  const proposals = DRAFTS.map((d, i) => ({ id: String(i + 1), text: joinDraftText(d), author: AGENT, causeId: String(d.id) }));
  // Anyone may add to an open issue: what its author did not write is not the record.
  proposals.push({ id: '3', text: 'A stranger’s', author: hex('cd', 20), causeId: '4' });
  const asked = [];
  const read = async (host, contract, method, values, options = {}) => {
    asked.push(method);
    assert.deepEqual([host.server, host.agent], [NODE, AGENT]);
    if (contract === RECORD) {
      if (method === 'get_details') return { author: AGENT };
      if (method === 'get_properties') return [{ key: 'pilot_public', value: JSON.stringify(property) }];
      if (method === 'get_parts') return [SOLUTIONS, hex('05', 20)];
      if (method === 'get_proposals' && options.at === SOLUTIONS) return proposals;
    }
    const poll = contract === BALLOT ? polls[values.poll_id] : null;
    if (poll && method === 'get_vote') return { subject: SUBJECT, commitments: roll.commitments?.map(String) ?? people.map((p) => p.commitment.toString()), poll: poll.record, ballots: poll.ballots.map((b) => b.commitment) };
    if (poll && method === 'get_ballots') return poll.ballots.slice(values.first - 1, values.first - 1 + values.limit);
    throw new Error(`unexpected read: ${method}`);
  };
  return { read, property, proposals, polls, asked };
}

const REF = { server: NODE, agent: AGENT, record: RECORD };
const node = await finishedNode({ approval: [[0, 1], [1, 1], [1, 0]], quadratic: [[0, 5], [4, 3]] });

test('a published round becomes an export the dataset is built from', async () => {
  const { data, notes } = roundExport(await readPublishedRound(node.read, REF, using));
  assert.deepEqual(exportProblems(data), []);
  assert.deepEqual(data, {
    format: 'pilot-round-export', v: 1, synthetic: false,
    round: { id: SUBJECT, title: 'Which resolution?', decides: 'approval', credits: 25, eligible: 4, closesAt: new Date((NOW - 99_900) * 1000).toISOString() },
    drafts: [{ id: 4, title: 'Peace', cosigners: null, text: 'One.\n\nTwo.' }, { id: 2, title: 'Climate, now', cosigners: null, text: 'Three.' }],
    // Sorted by content: the ledger's order is not in the export.
    ballots: { approval: [[1, 1], [1, 0], [0, 1]], quadratic: [[4, 3], [0, 5]] },
    cast: { approval: 3, quadratic: 2 },
  });
  assert.equal(notes.length, 1);
  assert.match(buildDataset(data, []).files['proposals.csv'], /Peace,not_recorded,2,1,4,2,/);
});

test('a long list of ballots is read in pages a node can answer, each ballot once', async () => {
  // The three real ballots over and over: what is tested is the reading, so the recount is not.
  const { ballots } = node.polls[1];
  for (const [count, firsts] of [[3, [1]], [50, [1, 51]], [120, [1, 51, 101]]]) {
    const asked = [];
    const read = async (host, contract, method, values, options) => {
      if (method !== 'get_ballots' || values.poll_id !== 1) return node.read(host, contract, method, values, options);
      asked.push(values.first);
      // About 140 is where a node of ibc 0.3.0 gives up; half of that leaves room.
      if (values.limit > 70) throw new Error('out of gas');
      return Array.from({ length: count }, (_, i) => ballots[i % ballots.length]).slice(values.first - 1, values.first - 1 + values.limit);
    };
    let recounted;
    const recount = async (poll, list) => { if (poll.id === 1) recounted = list.map((b) => b.number); return { agrees: true }; };
    const round = await readPublishedRound(read, REF, { ...using, recount });
    assert.equal(round.polls.approval.cast, count);
    assert.equal(round.polls.approval.choices.length, count);
    assert.deepEqual(recounted, Array.from({ length: count }, (_, i) => i + 1));
    assert.deepEqual(asked, firsts);
  }
});

test('a count this machine cannot confirm is refused', async () => {
  const totals = node.polls[1].record.totals;
  node.polls[1].record.totals = ['3', '2'];
  try {
    const round = await readPublishedRound(node.read, REF, using);
    assert.throws(() => roundExport(round), /does not match the ledger’s for: approval/);
  } finally {
    node.polls[1].record.totals = totals;
  }
});

test('a text that is not the one voted on is left out, and said', async () => {
  const kept = node.proposals[0].text;
  node.proposals[0].text = joinDraftText({ title: 'Peace', body: 'Another text.' });
  try {
    const { data, notes } = roundExport(await readPublishedRound(node.read, REF, using));
    assert.deepEqual(data.drafts[0], { id: 4, title: 'Peace', cosigners: null });
    assert.match(notes[0], /Draft 4/);
  } finally {
    node.proposals[0].text = kept;
  }
});

test('another beacon chain, another author or no record at all is refused', async () => {
  await assert.rejects(readPublishedRound(node.read, REF, { ...using, chain: testNetwork().chain }), /cannot be used/);
  await assert.rejects(readPublishedRound(async (...a) => (a[2] === 'get_details' ? { author: hex('cd', 20) } : node.read(...a)), REF, using), /not a published round/);
  await assert.rejects(readPublishedRound(async (...a) => (a[2] === 'get_properties' ? [] : node.read(...a)), REF, using), /not a published round/);
});

test('the address is read from the page’s link or its three parts', () => {
  const link = `https://app.example/base/result/${encodeURIComponent(NODE)}/${AGENT}/${RECORD}?x=1`;
  assert.deepEqual(recordAddress([link]), REF);
  assert.deepEqual(recordAddress([`${NODE}/`, AGENT, RECORD]), REF);
  assert.throws(() => recordAddress(['https://app.example/round/1']), /not the address/);
  assert.throws(() => recordAddress([NODE, AGENT, 'demo-pilot-record']), /not the address/);
});

test('a link that a mail or chat tool decoded, folded or encoded again is read too, as the page reads it', () => {
  const path = `${encodeURIComponent(NODE)}/${AGENT}/${RECORD}`;
  for (const rest of [`${NODE}/${AGENT}/${RECORD}`, `${NODE.replace('//', '/')}/${AGENT}/${RECORD}`, path.replace(/%/g, '%25'), `${NODE}/${AGENT}/${RECORD}/?x=1#top`]) {
    assert.deepEqual(recordAddress([`https://app.example/result/${rest}`]), REF, rest);
  }
  assert.throws(() => recordAddress([`https://app.example/result/${NODE}/${AGENT}`]), /not the address/);
  assert.throws(() => recordAddress([`https://app.example/result/%E0%A4%A/${AGENT}/${RECORD}`]), /not the address/);
});

test('the ballot network setting gives the chain and the boxes', () => {
  const { chain } = net;
  const made = networkOf(JSON.stringify({ chain: { public_key: chain.public_key, period: chain.period, genesis_time: chain.genesis_time, group_hash: chain.group_hash ?? chain.groupHash, beacon_id: chain.beacon_id ?? chain.metadata?.beaconID }, boxes: [{ url: 'https://box.example/' }] }));
  assert.equal(made.chain.hash, chain.hash);
  assert.deepEqual(made.sources, ['https://box.example']);
  assert.throws(() => networkOf('{}'), /needs a chain/);
});
