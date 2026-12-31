import { agent, deploy, guestJoin, partnerJoin, ok, refused, eq, finish, Ibc, NODE } from './lib.mjs';
const V = 'GlokiVerification';
console.log('ApplicationSettings + GlokiVerification');
const app = await agent();
const settings = await deploy(app, 'ApplicationSettings');
await app.setPublic(settings, true);
const founder = await agent();
const verification = await deploy(founder, V, { node: NODE, profile: 'p0' });
await founder.setPublic(verification, true);
await ok('founder is verified and steward', async () => { const s = await founder.read(verification, 'get_status'); eq(s.steward, founder.agent); eq(s.verified.length, 1); eq(s.verified[0].method, 'founder'); });
await ok('founder joins settings as guest', async () => eq((await guestJoin(founder, app, settings, 'ApplicationSettings')).reply, true));
await ok('register_verification', () => founder.write(settings, 'register_verification', { server: NODE, contract_id: verification }));
await ok('public read of settings', async () => { const [c, hosts] = await Ibc.publicRead(NODE, app.agent, settings, 'get_verification'); eq(c, verification); eq(hosts.length, 1); eq(hosts[0].agent, founder.agent); });
const rogue = await agent();
await ok('no one joins the settings as a partner', async () => eq((await partnerJoin(rogue, app, settings, 'ApplicationSettings')).reply, false));
await ok('nor the verification list', async () => eq((await partnerJoin(rogue, founder, verification, V)).reply, false));
await guestJoin(rogue, app, settings, 'ApplicationSettings');
await refused('another id is refused', 'Verification has already started', () => rogue.write(settings, 'register_verification', { server: 'http://evil', contract_id: '0xbad' }));
await ok('a second host adds its own entry, cannot repoint the founder', async () => {
  await rogue.write(settings, 'register_verification', { server: 'http://evil', contract_id: verification });
  const [, hosts] = await Ibc.publicRead(NODE, app.agent, settings, 'get_verification');
  eq(hosts[0].server, NODE); eq(hosts.length, 2);
});
await refused('only the owner resets', 'Only the application account', () => rogue.write(settings, 'reset_verification'));
await refused('only the owner sets the forum', 'Only the application account can set the forum', () => rogue.write(settings, 'set_forum', { contract_id: '0x1' }));
await ok('the owner sets the forum; anyone reads it', async () => { await app.write(settings, 'set_forum', { contract_id: '0xf0' }); eq(await Ibc.publicRead(NODE, app.agent, settings, 'get_forum'), '0xf0'); });

// Sequential phase: #2..#4, everyone verified must vouch.
const people = [];
for (let i = 0; i < 7; i++) { const p = await agent(); await guestJoin(p, founder, verification, V); people.push(p); }
const [b, c, d, e, f, g, h] = people;
// The whole list answers verified people only; the founder is one.
const status = () => founder.read(verification, 'get_status');
const summary = () => Ibc.publicRead(NODE, founder.agent, verification, 'get_summary');
const SIGN_IN = 'Sign in to read this';
await refused('an unsigned read does not get the list', 'Only verified people', () => Ibc.publicRead(NODE, founder.agent, verification, 'get_status'));
await refused('nor what concerns a person', SIGN_IN, () => Ibc.publicRead(NODE, founder.agent, verification, 'get_mine'));
await refused('nor whether an agent is verified', SIGN_IN, () => Ibc.publicRead(NODE, founder.agent, verification, 'get_trust', { who: [founder.agent] }));
await ok('an unsigned read gets a count', async () => eq(await summary(), [founder.agent, '1', false]));
await refused('a person who is not verified does not get the list', 'Only verified people', () => b.read(verification, 'get_status'));
await ok('they read what concerns them: nothing yet, and no one of the list', async () => { const m = await b.read(verification, 'get_mine'); eq(m.verified, false); eq(m.verifiedCount, '1'); eq(m.candidateTaken, false); eq(m.people, []); eq(m.requests, []); eq(m.vouches, []); });
await ok('and whether agents they know are verified', async () => eq(await b.read(verification, 'get_trust', { who: [founder.agent, c.agent] }), [true, false]));
await ok('b requests a vouch', () => b.write(verification, 'request_vouch', { approver: founder.agent, node: NODE, profile: 'pb' }));
await ok('b, now the candidate, reads their request and the person they asked, without who vouched for whom', async () => { const m = await b.read(verification, 'get_mine'); eq(m.candidate, true); eq(m.candidateTaken, true); eq(m.requests.length, 1); eq(m.people.map((p) => [p.key, p.profile, p.vouchers]), [[founder.agent, 'p0', []]]); });
await ok('c sees that someone is being verified, not who', async () => { const m = await c.read(verification, 'get_mine'); eq(m.candidateTaken, true); eq(m.candidate, false); eq(m.people, []); eq(m.requests, []); eq((await summary())[2], true); });
await refused('c is refused while b is the candidate', 'Someone else is being verified', () => c.write(verification, 'request_vouch', { approver: founder.agent, node: NODE, profile: '' }));
await refused('b cannot vouch for anyone', 'Only verified people can vouch', () => b.write(verification, 'vouch', { requester: c.agent }));
await refused('b cannot register without the vouch', 'has not vouched for you', () => b.write(verification, 'register', { vouchers: [founder.agent], node: NODE, profile: 'pb' }));
await ok('founder vouches for b', () => founder.write(verification, 'vouch', { requester: b.agent }));
await ok('b reads the vouch they hold; others learn only that b is not verified', async () => { eq((await b.read(verification, 'get_mine')).vouches.map((v) => v.voucher), [founder.agent]); eq(await c.read(verification, 'get_trust', { who: [b.agent] }), [false]); });
await refused('c cannot register as someone else', 'Someone else is being verified', () => c.write(verification, 'register', { vouchers: [], node: NODE, profile: '' }));
await ok('b registers (V=2)', async () => { await b.write(verification, 'register', { vouchers: [founder.agent], node: NODE, profile: 'pb' }); const s = await status(); eq(s.verified.length, 2); eq(s.candidate, '0x0000000000000000000000000000000000000000'); eq(s.requests.length, 0); });
for (const [p, label] of [[c, 'c (V=3)'], [d, 'd (V=4)']]) {
  await ok(`${label}: request, vouches from everyone, register`, async () => {
    const verified = (await status()).verified.map((v) => v.key);
    const voters = [founder, ...people].filter((x) => verified.includes(x.agent));
    // Asking makes a person the candidate, and anyone can ask: the candidate
    // sees everyone only once one verified person has vouched for them.
    await p.write(verification, 'request_vouch', { approver: voters[0].agent, node: NODE, profile: '' });
    eq((await p.read(verification, 'get_mine')).people.map((x) => x.key), [voters[0].agent], 'a candidate nobody vouched for sees only who they asked');
    await voters[0].write(verification, 'vouch', { requester: p.agent });
    eq((await p.read(verification, 'get_mine')).people.map((x) => x.key), verified, 'a vouched candidate sees everyone to ask');
    for (const v of voters.slice(1)) await p.write(verification, 'request_vouch', { approver: v.agent, node: NODE, profile: '' });
    for (const v of voters.slice(1, -1)) await v.write(verification, 'vouch', { requester: p.agent });
    let refusedEarly = false;
    try { await p.write(verification, 'register', { vouchers: voters.slice(0, -1).map((v) => v.agent), node: NODE, profile: '' }); } catch (err) { refusedEarly = err.message.includes('Every verified person must vouch'); }
    eq(refusedEarly, true, 'missing vouch refused');
    await voters.at(-1).write(verification, 'vouch', { requester: p.agent });
    await p.write(verification, 'register', { vouchers: voters.map((v) => v.agent), node: NODE, profile: '' });
    return (await status()).verified.length;
  });
}
// Open phase: four vouches, several requesters at once.
await ok('open phase: e and f request at once', async () => {
  for (const v of [founder, b, c, d]) await e.write(verification, 'request_vouch', { approver: v.agent, node: NODE, profile: '' });
  await f.write(verification, 'request_vouch', { approver: founder.agent, node: NODE, profile: '' });
});
await ok('open phase: a person sees only the verified people they asked', async () => { eq((await f.read(verification, 'get_mine')).people.map((p) => p.key), [founder.agent]); eq((await e.read(verification, 'get_mine')).people.length, 4); eq((await g.read(verification, 'get_mine')).people, []); eq(await summary(), [founder.agent, '4', false]); });
for (const v of [founder, b, c]) await v.write(verification, 'vouch', { requester: e.agent });
await refused('three vouches are not enough', 'Four vouches are needed', () => e.write(verification, 'register', { vouchers: [founder.agent, b.agent, c.agent], node: NODE, profile: '' }));
await refused('a listed voucher must have vouched', 'has not vouched for you', () => e.write(verification, 'register', { vouchers: [founder.agent, b.agent, c.agent, d.agent], node: NODE, profile: '' }));
await refused('duplicates are refused', 'listed once', () => e.write(verification, 'register', { vouchers: [founder.agent, b.agent, c.agent, c.agent], node: NODE, profile: '' }));
await d.write(verification, 'vouch', { requester: e.agent });
await ok('e registers with four (V=5)', async () => { await e.write(verification, 'register', { vouchers: [founder.agent, b.agent, c.agent, d.agent], node: NODE, profile: '' }); return (await status()).verified.length; });
await ok('e, now verified, reads the whole list', async () => { eq((await e.read(verification, 'get_mine')).verified, true); eq((await e.read(verification, 'get_status')).verified.length, 5); });
await refused('f still does not', 'Only verified people', () => f.read(verification, 'get_status'));
await ok('founder declines f', () => founder.write(verification, 'decline_vouch', { requester: f.agent }));
await refused('declining twice', 'already settled', () => founder.write(verification, 'decline_vouch', { requester: f.agent }));
await refused('only the steward resets', 'Only the steward', () => g.write(verification, 'reset_candidate'));
await ok('steward resets', () => founder.write(verification, 'reset_candidate'));

// What one person writes stays short, and never stops another person's read.
const LONG_NODE = 'https://' + 'n'.repeat(192); // 200 bytes, the longest taken
const LONG_ID = '0x' + 'a'.repeat(98); // 100 bytes
const others = [];
const stranger = async () => { const p = await agent(); others.push(p); await guestJoin(p, founder, verification, V); return p; };
const ask = (p, approver, contract = verification, node = NODE, profile = '') => p.write(contract, 'request_vouch', { approver: approver.agent, node, profile });
await refused('a node address over 200 bytes is refused', 'Too long', () => ask(g, founder, verification, LONG_NODE + 'n'));
await refused('a profile id over 100 bytes is refused', 'Too long', () => ask(g, founder, verification, NODE, LONG_ID + 'a'));
for (const v of [founder, b, c, d]) { await ask(h, v); await v.write(verification, 'vouch', { requester: h.agent }); }
await refused('nor does the list take one at the end', 'Too long', () => h.write(verification, 'register', { vouchers: [founder.agent, b.agent, c.agent, d.agent], node: NODE, profile: 'z'.repeat(120000) }));
await ok('h registers (V=6); their requests and vouches leave the list', async () => {
  await h.write(verification, 'register', { vouchers: [founder.agent, b.agent, c.agent, d.agent], node: NODE, profile: '' });
  eq(await founder.read(verification, 'get_asked', { requester: h.agent }), []);
  eq((await status()).vouches, []);
});
await ok('twelve strangers ask at the longest taken: everyone still reads', async () => {
  for (let i = 0; i < 12; i++) await ask(await stranger(), founder, verification, LONG_NODE, LONG_ID);
  eq((await status()).requests.map((r) => r.requester), others.map((p) => p.agent), 'the founder reads who waits on them');
  eq((await b.read(verification, 'get_status')).requests, [], 'b has none waiting');
  eq((await b.read(verification, 'get_requests', { approver: founder.agent, from: 0 })).length, 12, 'and can read the founder\'s');
  eq((await b.read(verification, 'get_requests', { approver: founder.agent, from: 10 })).length, 2);
  eq((await others[0].read(verification, 'get_mine')).requests.length, 1);
});
await refused('a stranger cannot page the list', 'Only verified people', () => others[0].read(verification, 'get_verified', { from: 0 }));
await refused('nor read who waits on someone', 'Only verified people', () => others[0].read(verification, 'get_requests', { approver: founder.agent, from: 0 }));
await refused('nor what someone asked', 'Only verified people', () => others[0].read(verification, 'get_asked', { requester: f.agent }));
await refused('nor the vouches', 'Only verified people', () => others[0].read(verification, 'get_vouches', { from: 0 }));
await ok('a verified person pages it', async () => { eq((await b.read(verification, 'get_verified', { from: 0 })).length, 6); eq((await b.read(verification, 'get_verified', { from: 5 })).map((v) => v.key), [h.agent]); eq(await b.read(verification, 'get_verified', { from: 6 }), []); });
await ok('declining takes a request off the founder\'s list, whichever it is', async () => {
  await founder.write(verification, 'decline_vouch', { requester: others[0].agent });
  await founder.write(verification, 'decline_vouch', { requester: others[11].agent });
  eq((await status()).requests.map((r) => r.requester).sort(), others.slice(1, 11).map((p) => p.agent).sort());
  eq((await others[0].read(verification, 'get_mine')).requests.map((r) => [r.status, r.node, r.profile]), [['declined', '', '']], 'they read that they were declined');
});
await ok('they may ask again', async () => { await ask(others[0], founder); eq((await status()).requests.length, 11); });
await ok('a vouch takes it off too, and is listed', async () => {
  await founder.write(verification, 'vouch', { requester: others[1].agent });
  const s = await status();
  eq(s.requests.length, 10);
  eq(s.vouches.map((v) => v.requester), [others[1].agent]);
  eq((await b.read(verification, 'get_vouches', { from: 0 })).length, 1);
  eq((await others[1].read(verification, 'get_mine')).vouches.map((v) => v.voucher), [founder.agent]);
});

// The one place while fewer than four are verified: a refusal frees it.
const small = await deploy(founder, V, { node: NODE, profile: '' });
await founder.setPublic(small, true);
const [x, y, z] = [others[2], others[3], others[4]];
for (const p of [x, y, z]) await guestJoin(p, founder, small, V);
const taken = async () => (await Ibc.publicRead(NODE, founder.agent, small, 'get_summary'))[2];
await ok('declining the candidate frees the place, and they read why', async () => {
  await ask(x, founder, small);
  eq(await taken(), true);
  await founder.write(small, 'decline_vouch', { requester: x.agent });
  eq(await taken(), false);
  eq((await x.read(small, 'get_mine')).requests.map((r) => r.status), ['declined']);
});
await ok('the next person takes it and gets verified (V=2)', async () => {
  await ask(y, founder, small);
  await founder.write(small, 'vouch', { requester: y.agent });
  await y.write(small, 'register', { vouchers: [founder.agent], node: NODE, profile: '' });
  eq(await taken(), false);
});
await ok('a declined candidate\'s other requests go with the place', async () => {
  await ask(x, founder, small);
  await ask(x, y, small);
  eq((await y.read(small, 'get_status')).requests.length, 2, 'y reads all the candidate asked');
  await y.write(small, 'decline_vouch', { requester: x.agent });
  eq(await taken(), false);
  eq((await founder.read(small, 'get_status')).requests, []);
  eq((await x.read(small, 'get_mine')).requests.map((r) => [r.approver, r.status]), [[y.agent, 'declined']]);
});
await ok('a candidate someone has vouched for keeps the place; the steward resets it', async () => {
  await ask(z, founder, small);
  await founder.write(small, 'vouch', { requester: z.agent });
  await ask(z, y, small);
  await y.write(small, 'decline_vouch', { requester: z.agent });
  eq(await taken(), true);
  await founder.write(small, 'reset_candidate');
  eq(await taken(), false);
  const s = await founder.read(small, 'get_status');
  eq([s.requests, s.vouches], [[], []]);
  eq((await z.read(small, 'get_mine')).requests, []);
});

// The settings: short entries, few hosts, always readable and resettable.
await refused('a host address over 200 bytes is refused', 'Too long', () => rogue.write(settings, 'register_verification', { server: LONG_NODE + 'n', contract_id: verification }));
await refused('so is a contract id over 100', 'Too long', () => rogue.write(settings, 'register_verification', { server: NODE, contract_id: LONG_ID + 'a' }));
await ok('ten hosts at the longest taken: a visitor still reads them', async () => {
  for (const p of others.slice(0, 9)) await guestJoin(p, app, settings, 'ApplicationSettings');
  for (const p of others.slice(0, 8)) await p.write(settings, 'register_verification', { server: LONG_NODE, contract_id: verification });
  const [id, hosts] = await Ibc.publicRead(NODE, app.agent, settings, 'get_verification');
  eq([id, hosts.length, hosts[0].agent], [verification, 10, founder.agent]);
});
await refused('an eleventh is refused', 'Enough hosts', () => others[8].write(settings, 'register_verification', { server: NODE, contract_id: verification }));
await ok('one of the ten may still change its own', () => founder.write(settings, 'register_verification', { server: NODE, contract_id: verification }));
await ok('the owner resets', async () => { await app.write(settings, 'reset_verification'); eq(await Ibc.publicRead(NODE, app.agent, settings, 'get_verification'), ['', []]); });
finish(app, founder, rogue, ...people, ...others);
