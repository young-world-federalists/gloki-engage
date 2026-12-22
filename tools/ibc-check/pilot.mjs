// A pilot round (docs/PILOT.md) at contract level: the calls that
// src/services/pilot/real/round.ts and record.ts make, in their order, by an
// organizer, three members and a newcomer. The rules (which revision counts,
// what a label hashes) are the app's own, from src/services/pilot/rules.ts.
import { randomBytes } from 'node:crypto';
import { agent, deploy, guestJoin, partnerJoin, ok, refused, eq, finish, Ibc, NODE } from './lib.mjs';
import * as rules from '../../src/services/pilot/rules.ts';
import { commitmentOfKey, newVoterSecret, voterIdentityFor } from '../../src/services/ballot/identity.ts';
import { rollFrom } from '../../src/services/ballot/crowd.ts';

const C = 'GlokiEngageCommunity';
const I = 'GlokiEngageInitiative';
const NONE = `0x${'00'.repeat(32)}`;
const PASS = `0x${randomBytes(32).toString('hex')}`;
const ONLY = 'members only';
const HOUR = 3600_000;
const iso = (ms) => new Date(Date.now() + ms).toISOString();
// A node takes ten unsigned reads a second from one address.
const unsigned = async (host, id, method, values, opt = {}) => {
  await new Promise((r) => setTimeout(r, 120));
  return Ibc.publicRead(NODE, host.agent, id, method, values, opt);
};
/** A node that has just joined replays the history first, and may refuse until it is done. */
async function soon(ask) {
  for (let i = 0; ; i++) {
    try {
      return await ask();
    } catch (err) {
      if (i === 15) throw err;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

console.log('A members-only community');
const [organizer, ana, ben, cleo, newcomer] = await Promise.all(Array.from({ length: 5 }, agent));
const com = await deploy(organizer, C, { name: 'Pilot', description: '', node: '', profile: '', members_only: true });
await organizer.write(com, 'set_up', { reader_pass: PASS, description: '', node: NODE, profile: 'p' });
const papers = new Map();
async function comeIn(who) {
  eq((await partnerJoin(who, organizer, com, C)).reply, true);
  await soon(() => who.write(com, 'enroll', { node: NODE, profile: 'p' }));
  const [key_x, key_y] = voterIdentityFor(newVoterSecret(), com).publicKey.map(String);
  await who.write(com, 'take_ballot_paper', { key_x, key_y });
  papers.set(who.agent, key_x);
}
await ok('three people are let in, join, enroll and take a ballot paper', async () => {
  for (const who of [ana, ben, cleo]) {
    await organizer.write(com, 'let_in', { who: [who.agent] });
    await comeIn(who);
  }
  eq((await organizer.read(com, 'get_members')).length, 4);
  const listed = await organizer.read(com, 'get_ballot_papers');
  eq(listed.map((p) => [p.agent, p.key_x]), [...papers]);
});

console.log('-- the organizer creates a round');
const settings = { ...rules.defaultSettings(iso(24 * HOUR), iso(48 * HOUR)), maxDraftsPerPerson: 2 };
const round = await ok('the issue: deployed bare, public, then its text and pass, then listed', async () => {
  eq(await organizer.read(com, 'get_access'), [true, PASS]);
  const id = await deploy(organizer, I, { description: '', explanation: '', links: [], countries: [], members_only: true });
  await organizer.setPublic(id, true);
  await organizer.write(id, 'set_up', { reader_pass: PASS, description: 'Which resolution do we take?', explanation: 'Context', links: [], countries: [] });
  await organizer.write(com, 'add_initiative', { node: NODE, contract_id: id });
  return id;
});
await ok('its rules, as the property pilot_round', async () => {
  await organizer.write(round, 'set_property', { key: 'pilot_round', value: JSON.stringify(settings) });
});
const [S] = await organizer.read(round, 'get_parts');
const sol = { at: S };
await ok('a member finds it in their copy of the community, on that node, under that agent', () => soon(async () => {
  const [r] = await ana.read(com, 'get_initiatives');
  eq([r.node, r.agent, r.contract_id], [NODE, organizer.agent, round]);
}));
await ok('one unsigned read with the pass gives title, author, stage and rules', async () => {
  const o = await unsigned(organizer, round, 'get_overview', { pass: PASS });
  eq([o.details.description, o.details.author, o.stage], ['Which resolution do we take?', organizer.agent, 'problem']);
  eq(rules.parseSettings(o.properties.find((p) => p.key === 'pilot_round').value), settings);
});
await refused('a member cannot change the rules', 'can change this initiative', async () => {
  eq((await guestJoin(ana, organizer, round, I)).reply, true);
  await ana.write(round, 'set_property', { key: 'pilot_round', value: '{}' });
});

console.log('-- drafts, in the first stage');
// As the issue's adapter sends it: `sources` is JSON, so a mark is stored in quotes.
const propose = (who, text, sources = []) => who.write(round, 'add_proposal', {
  text: rules.joinDraftText(text), co_authors: [], commitments: [], sources: JSON.stringify(sources), metrics: [], cause_id: '',
}, sol);
const say = (who, text, category = '', parent_id = 0) => who.write(round, 'add_comment', { text, parent_id, category, sources: '[]' });
/** As round.ts reads them: proposals and approvals, through the app's revision rule. */
async function drafts() {
  const proposals = await unsigned(organizer, round, 'get_proposals', { pass: PASS }, sol);
  const approvals = await unsigned(organizer, round, 'get_approvals', { pass: PASS }, sol);
  return rules.linkRevisions(proposals.map((p) => {
    const sources = JSON.parse(p.sources);
    return {
      id: Number(p.id), ...rules.splitDraftText(p.text), author: p.author, authorName: '', country: '', at: Number(p.timestamp) * 1000,
      replaces: typeof sources === 'string' ? rules.replacesIn(sources) : null,
      cosigners: approvals.filter((a) => a.proposalId === p.id && a.voter !== p.author).map((a) => ({ agent: a.voter, name: '', country: '' })),
    };
  }));
}
const cosigners = async (id) => (await drafts()).find((d) => d.id === id).cosigners.map((s) => s.agent);

await refused('a member who has not entered cannot write', 'Enter this issue', () => propose(ana, { title: 'A', body: 'x' }));
await ok('members enter once as guests, with the pass', async () => {
  for (const who of [ben, cleo]) eq((await guestJoin(who, organizer, round, I)).reply, true);
  for (const who of [ana, ben, cleo]) {
    eq(await who.read(round, 'has_entered', { agent: who.agent, pass: PASS }), false);
    await who.write(round, 'enter', { pass: PASS });
  }
});
const OCEAN = { title: 'A  parliament for the oceans ', body: 'We resolve…\r\n\r\nSecond paragraph, with é and 中.' };
await ok('two members write drafts', async () => {
  eq([Number(await propose(ana, OCEAN)), Number(await propose(ben, { title: 'Peace corps', body: 'We resolve to…' }))], [1, 2]);
});
await ok('a revision by the same author takes the draft\'s place', async () => {
  eq(Number(await propose(ana, { ...OCEAN, body: `${OCEAN.body}\nRevised.` }, rules.replacesMark(1))), 3);
  const all = await drafts();
  eq([all[2].replaces, all[2].rootId, all[2].revision], [1, 1, 2]);
  eq(rules.currentDrafts(all).map((d) => d.id), [3, 2]);
});
await ok('a "replaces" by someone else is ignored: a draft of its own', async () => {
  eq(Number(await propose(cleo, { title: 'Mine now', body: 'x' }, rules.replacesMark(2))), 4);
  const all = await drafts();
  eq([all[3].replaces, all[3].rootId], [null, 4]);
  eq(rules.currentDrafts(all).map((d) => d.id), [3, 2, 4]);
});
await ok('the device\'s limit counts current drafts, not revisions', async () => {
  const all = await drafts();
  eq(rules.draftsOf(all, ana.agent).length, 1);
  eq(rules.mayAddDraft(all, ana.agent, settings), true);
  eq(rules.mayAddDraft(all, ana.agent, { maxDraftsPerPerson: 1 }), false);
});

console.log('-- co-signing');
await ok('co-sign, twice is once', async () => {
  await ben.write(round, 'approve', { proposal_id: 3 }, sol);
  await ben.write(round, 'approve', { proposal_id: 3 }, sol);
  await cleo.write(round, 'approve', { proposal_id: 3 }, sol);
  await ana.write(round, 'approve', { proposal_id: 2 }, sol);
  eq(await cosigners(3), [ben.agent, cleo.agent]);
});
await ok('withdraw', async () => { await cleo.write(round, 'withdraw_approval', { proposal_id: 3 }, sol); eq(await cosigners(3), [ben.agent]); });
await ok('the contract takes an author\'s approval of their own draft; the app does not count it', async () => {
  await cleo.write(round, 'approve', { proposal_id: 4 }, sol);
  eq(await cosigners(4), []);
});
await ok('the ballot list: drafts with a co-signer, in the order of first writing', async () => eq(rules.ballotList(await drafts(), settings).map((d) => d.id), [3, 2]));

console.log('-- talk and credit');
await ok('a comment on the round, one on a draft, and an answer', async () => {
  const first = Number(await say(ben, 'Good start'));
  await say(cleo, 'Shorter?', 'draft:3');
  await say(ana, 'Yes', '', first);
});
await ok('credit choices: the newest per person counts, and the thread leaves them out', async () => {
  await say(ana, 'full', 'pilot-credit');
  await say(ben, 'country', 'pilot-credit');
  await say(ana, 'first', 'pilot-credit');
  const { comments } = await unsigned(organizer, round, 'get_discussion', { pass: PASS });
  const newest = {};
  for (const c of comments) if (c.category === 'pilot-credit' && !c.deleted) newest[c.author] = c.text;
  eq(newest, { [ana.agent]: 'first', [ben.agent]: 'country' });
  eq(comments.filter((c) => c.category !== 'pilot-credit').map((c) => [c.text, c.category, c.parentId]), [['Good start', '', '0'], ['Shorter?', 'draft:3', '0'], ['Yes', '', '1']]);
});

console.log('-- a newcomer');
await refused('the community answers no unsigned read, so a stranger cannot see whether they are let in', 'no public contract', () => unsigned(organizer, com, 'is_let_in', { who: newcomer.agent }));
await ok('their join is refused', async () => {
  const { reply, reason } = await partnerJoin(newcomer, organizer, com, C);
  eq(reply, false);
  return { reason };
});
await ok('a member who is not the organizer lets them in; they join, enroll and take a paper', async () => {
  await ana.write(com, 'let_in', { who: [newcomer.agent] });
  await soon(async () => eq(await organizer.read(com, 'is_let_in', { who: newcomer.agent }), true));
  eq((await partnerJoin(newcomer, organizer, com, C)).reply, true);
  eq(await soon(() => newcomer.read(com, 'is_let_in', { who: newcomer.agent })), true);
  eq(await newcomer.read(com, 'is_member', { agent: newcomer.agent }), false);
  await comeInAfterJoin();
  eq(await newcomer.read(com, 'is_member', { agent: newcomer.agent }), true);
});
async function comeInAfterJoin() {
  await newcomer.write(com, 'enroll', { node: NODE, profile: 'p' });
  const [key_x, key_y] = voterIdentityFor(newVoterSecret(), com).publicKey.map(String);
  await newcomer.write(com, 'take_ballot_paper', { key_x, key_y });
}

console.log('-- a second phone');
await ok('a new ballot paper takes the place of the one on the first phone, on the list a vote would go by', async () => {
  const roll = async () => {
    const [members, listed] = [await organizer.read(com, 'get_members'), await organizer.read(com, 'get_ballot_papers')];
    const all = listed.map((p) => ({ agent: p.agent, x: BigInt(p.key_x), y: BigInt(p.key_y), commitment: commitmentOfKey(BigInt(p.key_x), BigInt(p.key_y)) }));
    return rollFrom(all, members.map((m) => m.agent)).map((p) => [p.agent, p.x.toString()]);
  };
  const before = await soon(async () => { const r = await roll(); eq(r.length, 4); return r; });
  const [key_x, key_y] = voterIdentityFor(newVoterSecret(), com).publicKey.map(String);
  await ben.write(com, 'replace_ballot_paper', { key_x, key_y });
  await soon(async () => eq(new Map(await roll()).get(ben.agent), key_x));
  eq((await roll()).filter(([who]) => who !== ben.agent), before.filter(([who]) => who !== ben.agent));
});

console.log('-- strangers and the round');
for (const [method, opt] of [['get_overview', {}], ['get_discussion', {}], ['get_properties', {}], ['get_proposals', sol], ['get_approvals', sol]]) {
  await refused(`${method}, unsigned and with no pass`, ONLY, () => unsigned(organizer, round, method, { pass: NONE }, opt));
}

console.log('-- the published record: an open issue');
const onBallot = rules.ballotList(await drafts(), settings);
const labels = onBallot.map(rules.labelFor);
const outsider = await agent();
let record, rsol;
await ok('deployed open and public, a text per label, then pilot_public, then the round points to it', async () => {
  record = await deploy(organizer, I, { description: 'Which resolution do we take?', explanation: 'Context', links: [], countries: [], members_only: false });
  await organizer.setPublic(record, true);
  rsol = { at: (await organizer.read(record, 'get_parts'))[0] };
  // Anyone may add a proposal to an open issue, also between the organizer's own.
  eq((await guestJoin(outsider, organizer, record, I)).reply, true);
  const texts = [];
  for (const d of onBallot) {
    const values = { co_authors: [], commitments: [], sources: '[]', metrics: [], cause_id: String(d.id) };
    texts.push([d.id, Number(await organizer.write(record, 'add_proposal', { text: rules.joinDraftText(d), ...values }, rsol))]);
    await outsider.write(record, 'add_proposal', { text: 'Not on the ballot', ...values }, rsol);
  }
  eq(texts, [[3, 1], [2, 3]]);
  await organizer.write(record, 'set_property', { key: 'pilot_public', value: JSON.stringify({ v: 1, title: 'Which resolution do we take?', texts }) });
  await organizer.write(round, 'set_property', { key: 'pilot_record', value: JSON.stringify({ v: 1, server: NODE, agent: organizer.agent, record }) });
});
await ok('unsigned, with the empty pass: the texts match their labels\' hashes, the stranger\'s are left out', async () => {
  const { author } = await unsigned(organizer, record, 'get_details', { pass: NONE });
  const properties = await unsigned(organizer, record, 'get_properties', { pass: NONE });
  const [at] = await unsigned(organizer, record, 'get_parts', {});
  const proposals = await unsigned(organizer, record, 'get_proposals', { pass: NONE }, { at });
  eq(proposals.length, 4);
  const { texts } = JSON.parse(properties.find((p) => p.key === 'pilot_public').value);
  const read = texts.map(([id, n]) => {
    const p = proposals.find((q) => Number(q.id) === n && q.causeId === String(id) && q.author === author);
    if (rules.joinDraftText(rules.splitDraftText(p.text)) !== p.text) throw new Error('the text is not stored as it was hashed');
    return rules.splitDraftText(p.text);
  });
  eq(read.map((text, i) => rules.checkLabel(labels[i], text)), [true, true]);
  eq(rules.checkLabel(labels[0], { ...read[0], body: `${read[0].body}.` }), false);
});
await ok('nothing of the record holds the community\'s pass', async () => {
  const all = JSON.stringify([await unsigned(organizer, record, 'get_overview', { pass: NONE }), await outsider.contracts()]);
  if (all.includes(PASS.slice(2))) throw new Error('the pass is in the record');
});

console.log('-- no one else can close or alter it');
const text = { description: 'x', explanation: '', links: [], countries: [] };
await refused('its text', 'Only the author or a co-author', () => outsider.write(record, 'set_details', text));
await refused('its properties', 'Only the author or a co-author', () => outsider.write(record, 'set_property', { key: 'pilot_public', value: '{}' }));
await refused('its stage', 'Only the author or a co-author', () => outsider.write(record, 'set_stage', { next: 'discussion' }));
await refused('its authors', 'Only the author or a co-author', () => outsider.write(record, 'add_co_author', { public_key: outsider.agent }));
await refused('it cannot be made members-only by others', 'Only the author can set up', () => outsider.write(record, 'set_up', { reader_pass: PASS, ...text }));
await refused('nor by its author', 'already set up', () => organizer.write(record, 'set_up', { reader_pass: PASS, ...text }));

console.log('-- and the round itself stays closed');
await refused('its proposals, unsigned', ONLY, () => unsigned(organizer, round, 'get_proposals', { pass: NONE }, sol));

finish(organizer, ana, ben, cleo, newcomer, outsider);
