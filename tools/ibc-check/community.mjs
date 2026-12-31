import { agent, deploy, guestJoin, partnerJoin, ok, refused, eq, finish, NODE } from './lib.mjs';
const C = 'GlokiEngageCommunity';
console.log('GlokiEngageCommunity');
// Another member's copy may be a write behind the one who just wrote: the list is given a few seconds to have `most` entries.
const caughtUp = async (reader, method, most) => {
  for (let i = 0; ; i++) {
    const list = await reader.read(id, method);
    if (list.length >= most || i === 20) return list;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};
const a = await agent();
const id = await deploy(a, C, { name: 'Climate', description: 'd', node: NODE, profile: 'pa', members_only: false });
await ok('details', async () => { const d = await a.read(id, 'get_details'); eq(d.name, 'Climate'); eq(d.createdBy, a.agent); });
await ok('founder is a member', async () => eq((await a.read(id, 'get_members')).map((m) => m.agent), [a.agent]));
const b = await agent();
await ok('b joins as a partner', async () => eq((await partnerJoin(b, a, id, C)).reply, true));
await ok('b enrolls', () => b.write(id, 'enroll', { node: NODE, profile: 'pb' }));
const c = await agent();
await ok('c joins as a guest', async () => eq((await guestJoin(c, a, id, C)).reply, true));
await refused('c cannot add an initiative before enrolling', 'Only members', () => c.write(id, 'add_initiative', { node: NODE, contract_id: '0x1' }));
await ok('c enrolls (a guest member)', () => c.write(id, 'enroll', { node: NODE, profile: 'pc' }));
await ok('members', async () => eq((await a.read(id, 'get_members')).map((m) => m.profile), ['pa', 'pb', 'pc']));
await ok('c adds an initiative, as itself', async () => { await c.write(id, 'add_initiative', { node: NODE, contract_id: '0xabc' }); const list = await caughtUp(b, 'get_initiatives', 1); eq(list[0].agent, c.agent); eq(list[0].contract_id, '0xabc'); });
await refused('only the founder edits', 'Only the founder', () => b.write(id, 'set_details', { name: 'x', description: 'y' }));
await ok('founder edits', () => a.write(id, 'set_details', { name: 'Climate 2', description: 'y' }));
// A partner reads its own copy, which takes a moment to receive the founder's change.
await ok('a partner sees it', async () => {
  let name;
  for (let i = 0; i < 20 && name !== 'Climate 2'; i++) {
    if (i) await new Promise((r) => setTimeout(r, 150));
    name = (await b.read(id, 'get_details')).name;
  }
  eq(name, 'Climate 2');
});

console.log('-- ballot papers (one per member, for every secret vote of the community)');
const B = await import('../../src/services/ballot/index.ts');
const idOf = () => B.voterIdentityFor(B.newVoterSecret(), id);
const [ia, ib, ib2, ic] = [idOf(), idOf(), idOf(), idOf()];
const d = await agent();
await guestJoin(d, a, id, C);
await refused('someone who has not enrolled takes none', 'Only members', () => d.write(id, 'take_ballot_paper', B.keyValues(idOf())));
await ok('a member takes a ballot paper', () => a.write(id, 'take_ballot_paper', B.keyValues(ia)));
await refused('and no second one that way', 'already have a ballot paper', () => a.write(id, 'take_ballot_paper', B.keyValues(idOf())));
await refused('a number that is not an identity key', 'Not an identity key', () => b.write(id, 'take_ballot_paper', { key_x: '21888242871839275222246405745257275088548364400416034343698204186575808495617', key_y: '1' }));
await refused('two commitments passed off as a key', 'Not an identity key', () => b.write(id, 'take_ballot_paper', { key_x: B.commitmentOf(ia).toString(), key_y: B.commitmentOf(ib).toString() }));
await refused('another member\'s key', 'already a ballot paper', () => b.write(id, 'take_ballot_paper', B.keyValues(ia)));
await refused('nothing to replace before the first', 'no ballot paper to replace', () => b.write(id, 'replace_ballot_paper', B.keyValues(ib)));
await ok('a partner and a guest member take theirs', async () => { await b.write(id, 'take_ballot_paper', B.keyValues(ib)); await c.write(id, 'take_ballot_paper', B.keyValues(ic)); });
await ok('a member replaces theirs: the earlier one stays listed, the last one is theirs', () => b.write(id, 'replace_ballot_paper', B.keyValues(ib2)));
await ok('the papers read back in order, and each key hashes to its identity\'s commitment', async () => {
  const papers = await caughtUp(c, 'get_ballot_papers', 4);
  eq(papers.map((p) => p.agent), [a.agent, b.agent, c.agent, b.agent]);
  eq(papers.map((p) => B.commitmentOfKey(BigInt(p.key_x), BigInt(p.key_y)).toString()), [ia, ib, ic, ib2].map((i) => B.commitmentOf(i).toString()));
});
await refused('the key of the secret everyone knows (the point 0, 1)', 'Not an identity key', () => c.write(id, 'replace_ballot_paper', { key_x: '0', key_y: '1' }));
await refused('and its mirror (0, -1)', 'Not an identity key', () => c.write(id, 'replace_ballot_paper', { key_x: '0', key_y: '21888242871839275222246405745257275088548364400416034343698204186575808495616' }));
// A device takes a new paper with the next key its secret makes for the community, never one the community holds already.
await ok('one secret makes a different key for each paper it takes in a community', async () => {
  const secret = B.newVoterSecret();
  const turns = [0, 1, 2].map((turn) => B.keyValues(B.voterIdentityFor(secret, id, turn)).key_x);
  eq(new Set(turns).size, 3);
  eq(turns[0], B.keyValues(B.voterIdentityFor(secret, id)).key_x);
});
await ok('a member replaces their paper up to ten papers in all', async () => { for (let i = 0; i < 8; i++) await b.write(id, 'replace_ballot_paper', B.keyValues(idOf())); eq((await caughtUp(c, 'get_ballot_papers', 12)).filter((p) => p.agent === b.agent).length, 10); });
await refused('and no more: the list every device reads stays small', 'as often as you can', () => b.write(id, 'replace_ballot_paper', B.keyValues(idOf())));
finish(a, b, c, d);
