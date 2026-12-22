// A community that is for its members only, and one of its issues: who gets
// in, who reads, who acts, and what a stranger is left with.
import { randomBytes } from 'node:crypto';
import { agent, deploy, guestJoin, partnerJoin, ok, refused, eq, finish, Ibc, NODE } from './lib.mjs';

const C = 'GlokiEngageCommunity';
const I = 'GlokiEngageInitiative';
const ZERO = `0x${'00'.repeat(32)}`;
const PASS = `0x${randomBytes(32).toString('hex')}`;
const WRONG = `0x${randomBytes(32).toString('hex')}`;
const ONLY = 'members only';
// A node takes ten unsigned reads a second from one address.
const breath = () => new Promise((r) => setTimeout(r, 120));

console.log('A members-only community');
const founder = await agent();
const bareDeploy = { name: 'Pilot', description: '', node: '', profile: '', members_only: true };
await refused('its deploy, which strangers may see, takes only a name', 'gets the rest in set_up', () => deploy(founder, C, { ...bareDeploy, description: 'd' }));
const com = await deploy(founder, C, bareDeploy);
await refused('before it is set up, no one reads it', ONLY, () => founder.read(com, 'get_details'));
await refused('it needs a pass', 'needs a reader pass', () => founder.write(com, 'set_up', { reader_pass: ZERO, description: 'd', node: NODE, profile: 'pf' }));
await ok('its founder sets it up', () => founder.write(com, 'set_up', { reader_pass: PASS, description: 'd', node: NODE, profile: 'pf' }));
await refused('once', 'already set up', () => founder.write(com, 'set_up', { reader_pass: WRONG, description: 'x', node: NODE, profile: 'pf' }));
await ok('the founder reads it, and its pass', async () => { eq((await founder.read(com, 'get_details')).name, 'Pilot'); eq(await founder.read(com, 'get_access'), [true, PASS]); });

const member = await agent(), stranger = await agent();
await ok('a stranger\'s join as a partner is refused', async () => eq((await partnerJoin(stranger, founder, com, C)).reply, false));
await ok('a stranger\'s join as a guest is refused', async () => eq((await guestJoin(stranger, founder, com, C)).reply, false));
await refused('a stranger cannot let themselves in', 'no contract', () => stranger.write(com, 'let_in', { who: [stranger.agent] }));
await ok('a member lets someone in, by their agent id', async () => { await founder.write(com, 'let_in', { who: [member.agent] }); eq(await founder.read(com, 'is_let_in', { who: member.agent }), true); eq(await founder.read(com, 'is_let_in', { who: stranger.agent }), false); });
await ok('that person joins as a partner', async () => eq((await partnerJoin(member, founder, com, C)).reply, true));
// A node that has just joined answers from the history it has replayed so far: give it a moment.
await ok('and reads before enrolling', async () => {
  for (let i = 0; ; i++) {
    try {
      return eq((await member.read(com, 'get_details')).name, 'Pilot');
    } catch (err) {
      if (i === 10) throw err;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
});
await refused('no one lets the zero address in (an unsigned read comes from it)', "not a person's agent id", () => founder.write(com, 'let_in', { who: [`0x${'00'.repeat(20)}`] }));
await refused('but lets no one in before enrolling', 'Only members', () => member.write(com, 'let_in', { who: [stranger.agent] }));
await ok('they enroll', async () => { await member.write(com, 'enroll', { node: NODE, profile: 'pm' }); eq((await member.read(com, 'get_members')).map((m) => m.profile), ['pf', 'pm']); });
await ok('a member gets the pass', async () => eq(await member.read(com, 'get_access'), [true, PASS]));

console.log('-- its public copy tells a stranger nothing');
await founder.setPublic(com, true);
const pubCom = (m, v = {}) => Ibc.publicRead(NODE, founder.agent, com, m, v);
for (const [m, v] of [['get_details', {}], ['get_access', {}], ['get_members', {}], ['get_ballot_papers', {}], ['get_initiatives', {}], ['is_member', { agent: member.agent }], ['is_let_in', { who: member.agent }]]) {
  await refused(`${m}, unsigned`, ONLY, () => pubCom(m, v));
}

console.log('-- a let-in taken back before it is used');
const late = await agent();
await ok('let in, then kept out: the join is refused', async () => { await member.write(com, 'let_in', { who: [late.agent] }); await founder.write(com, 'keep_out', { who: late.agent }); eq((await partnerJoin(late, founder, com, C)).reply, false); });
await ok('keeping out does not remove a member', async () => { await founder.write(com, 'keep_out', { who: member.agent }); eq(await founder.read(com, 'is_member', { agent: member.agent }), true); eq((await member.read(com, 'get_details')).name, 'Pilot'); });
await ok('a guest who was let in can enroll too', async () => { await founder.write(com, 'let_in', { who: [late.agent] }); eq((await guestJoin(late, founder, com, C)).reply, true); await late.write(com, 'enroll', { node: NODE, profile: 'pl' }); eq((await late.read(com, 'get_members')).length, 3); });

console.log('-- there is no taking back once the person has joined');
const once = await agent();
await ok('a person let in who joined reads the pass, enrolled or not', async () => {
  await founder.write(com, 'let_in', { who: [once.agent] });
  eq((await guestJoin(once, founder, com, C)).reply, true);
  eq(await once.read(com, 'get_access'), [true, PASS]);
  await founder.write(com, 'keep_out', { who: once.agent });
});
await refused('kept out, the community answers them no more; the pass they keep', ONLY, () => once.read(com, 'get_access'));

console.log('A members-only issue');
await refused('it is deployed with no text', 'gets its text in set_up', () => deploy(member, I, { description: 'Clean water', explanation: '', links: [], countries: [], members_only: true }));
const id = await deploy(member, I, { description: '', explanation: '', links: [], countries: [], members_only: true });
await member.setPublic(id, true);
const [S, D] = await member.read(id, 'get_parts');
const sol = { at: S }, dec = { at: D };
const pub = async (m, v = {}, opt = {}, pass = PASS) => { await breath(); return Ibc.publicRead(NODE, member.agent, id, m, { ...v, pass }, opt); };
const bare = async (m, v = {}, opt = {}) => { await breath(); return Ibc.publicRead(NODE, member.agent, id, m, v, opt); };
await guestJoin(founder, member, id, I);
await ok('it says it is members-only', async () => eq(await bare('is_members_only'), true));
await refused('before it is set up, no pass reads it', ONLY, () => pub('get_overview', {}, {}, ZERO));
await refused('before it is set up, no one enters', ONLY, () => founder.write(id, 'enter', { pass: ZERO }));
await refused('only its author sets it up', 'Only the author', () => founder.write(id, 'set_up', { reader_pass: PASS, description: 'x', explanation: '', links: [], countries: [] }));
await refused('not with an empty pass', 'needs a reader pass', () => member.write(id, 'set_up', { reader_pass: ZERO, description: 'x', explanation: '', links: [], countries: [] }));
await ok('its author sets it up: pass and text', async () => { await member.write(id, 'set_up', { reader_pass: PASS, description: 'Clean water', explanation: 'why', links: [], countries: ['KE'] }); eq((await pub('get_details')).description, 'Clean water'); });
await refused('once', 'already set up', () => member.write(id, 'set_up', { reader_pass: WRONG, description: 'x', explanation: '', links: [], countries: [] }));

console.log('-- reading takes the pass');
const READS = [
  ['get_details', {}, {}], ['get_overview', {}, {}], ['get_discussion', {}, {}], ['get_roles', {}, {}], ['get_votes', {}, {}],
  ['get_my_vote', { agent: member.agent }, {}], ['get_tally', {}, {}], ['get_comments', {}, {}], ['get_comment_votes', {}, {}],
  ['get_properties', {}, {}], ['has_entered', { agent: member.agent }, {}],
  ['get_proposals', {}, sol], ['get_approvals', {}, sol], ['get_impact_assessments', {}, sol],
  ['get_config', {}, dec], ['get_allocations', {}, dec], ['get_my_allocation', { agent: member.agent }, dec],
  ['get_my_stake', { agent: member.agent }, dec], ['get_stakes', {}, dec],
];
for (const [m, v, opt] of READS) {
  await ok(`${m} with the pass`, () => pub(m, v, opt).then(() => undefined));
  await refused(`${m} with a wrong pass`, ONLY, () => pub(m, v, opt, WRONG));
  await refused(`${m} with a zero pass`, ONLY, () => pub(m, v, opt, ZERO));
}
console.log('-- what the parts ask each other answers no one else');
await refused('get_stage, unsigned', ONLY, () => bare('get_stage'));
await refused('is_expert, unsigned', ONLY, () => bare('is_expert', { key: member.agent }));
await refused('may_act, unsigned', ONLY, () => bare('may_act', { who: member.agent }));
await refused('proposal_count, unsigned', ONLY, () => bare('proposal_count', {}, sol));
await refused('get_stage, signed by a guest', ONLY, () => founder.read(id, 'get_stage'));
await refused('may_act, signed by a guest', ONLY, () => founder.read(id, 'may_act', { who: member.agent }));

console.log('-- a stranger who knows the issue\'s address');
await ok('cannot join as a partner, whose node would be sent the whole record', async () => eq((await partnerJoin(await agent(), member, id, I)).reply, false));
await ok('can become a guest (the contract cannot know the members)', async () => eq((await guestJoin(stranger, member, id, I)).reply, true));
await ok('their node is sent the deploy: no text, no pass', async () => {
  const mine = (await stranger.contracts()).find((c) => c.id === id);
  const sent = JSON.stringify(mine);
  if (sent.includes('Clean water') || sent.includes(PASS.slice(2))) throw new Error('the deploy shows the text or the pass');
  return Object.keys(mine).join(',');
});
await refused('reads nothing, signed, with no pass', ONLY, () => stranger.read(id, 'get_overview', { pass: ZERO }));
await refused('reads nothing, signed, with a wrong pass', ONLY, () => stranger.read(id, 'get_proposals', { pass: WRONG }, sol));
await refused('cannot enter', ONLY, () => stranger.write(id, 'enter', { pass: WRONG }));
await refused('cannot comment', 'Enter this issue', () => stranger.write(id, 'add_comment', { text: 'x', parent_id: 0, category: '', sources: '[]' }));
await refused('cannot vote on the problem', 'Enter this issue', () => stranger.write(id, 'upvote'));
await refused('cannot name an expert', 'Enter this issue', () => stranger.write(id, 'endorse_expert', { public_key: stranger.agent }));
await refused('cannot propose', 'Enter this issue', () => stranger.write(id, 'add_proposal', { text: 'x', co_authors: [], commitments: [], sources: '[]', metrics: [], cause_id: '' }, sol));

console.log('-- a member enters once, then acts');
await refused('a member who has not entered cannot comment yet', 'Enter this issue', () => founder.write(id, 'add_comment', { text: 'x', parent_id: 0, category: '', sources: '[]' }));
await ok('has_entered says no', async () => eq(await pub('has_entered', { agent: founder.agent }), false));
await ok('enter with the pass', async () => { await founder.write(id, 'enter', { pass: PASS }); eq(await pub('has_entered', { agent: founder.agent }), true); });
const root = await ok('then comments', () => founder.write(id, 'add_comment', { text: 'root', parent_id: 0, category: '', sources: '[]' }));
await ok('and reads it back, signed too', async () => eq((await founder.read(id, 'get_discussion', { pass: PASS })).comments[0].text, 'root'));
await ok('the author acts without entering', async () => { await member.write(id, 'upvote'); await member.write(id, 'like_comment', { comment_id: root }); eq((await pub('get_tally'))[0], '1'); });
await member.write(id, 'set_stage', { next: 'discussion' });
await member.write(id, 'set_stage', { next: 'proposals' });
const p1 = await ok('a member proposes; the stranger still cannot approve', async () => { const p = await founder.write(id, 'add_proposal', { text: 'Wells', co_authors: [], commitments: [], sources: '[]', metrics: [], cause_id: '' }, sol); await founder.write(id, 'approve', { proposal_id: p }, sol); return p; });
await refused('the stranger cannot approve', 'Enter this issue', () => stranger.write(id, 'approve', { proposal_id: p1 }, sol));
await refused('nor ask for a review', 'Enter this issue', () => stranger.write(id, 'request_expert_review', { proposal_id: p1 }, sol));
await refused('nor suggest a merge', 'Enter this issue', () => stranger.write(id, 'suggest_proposal_merge', { source_id: p1, target_id: p1 }, sol));
await refused('nor assess', 'Enter this issue', () => stranger.write(id, 'add_impact_assessment', { proposal_id: p1, target: 't', targets_cause: 'cause', mechanism: 'm', broader_effects: 'b', risks: 'r', opportunity_costs: 'o', time_horizon: 't' }, sol));
await member.write(id, 'set_stage', { next: 'vote' });
await refused('the stranger cannot vote', 'Enter this issue', () => stranger.write(id, 'allocate', { proposal_ids: [p1], credits: [100] }, dec));
await ok('a member votes; the count holds one ballot', async () => { await founder.write(id, 'allocate', { proposal_ids: [p1], credits: [49] }, dec); eq((await pub('get_allocations', {}, dec)).length, 1); eq(await pub('get_config', {}, dec), ['100', 'open']); });
await member.write(id, 'set_stage', { next: 'mandate' });
await refused('the stranger cannot back the mandate', 'Enter this issue', () => stranger.write(id, 'stake', { amount: 1, duration: '1m', country: 'KE' }, dec));
await ok('a member backs it', async () => { await founder.write(id, 'stake', { amount: 1, duration: '1m', country: 'KE' }, dec); eq((await pub('get_stakes', {}, dec)).length, 1); });
await ok('a co-author named by the author acts without entering', async () => { await member.write(id, 'add_co_author', { public_key: late.agent }); await guestJoin(late, member, id, I); await late.write(id, 'set_property', { key: 'k', value: 'v' }); eq(await pub('get_properties'), [{ key: 'k', value: 'v' }]); });

finish(founder, member, stranger, late);
