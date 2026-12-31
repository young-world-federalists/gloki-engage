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
// Only the person the application account names may start the list.
const rogue = await agent();
await guestJoin(rogue, app, settings, 'ApplicationSettings');
const NOBODY = '0x0000000000000000000000000000000000000000';
const ONLY_FOUNDER = 'Only the named founder can start verification';
const named = () => Ibc.publicRead(NODE, app.agent, settings, 'get_founder');
const register = (who, server = NODE, contract_id = verification) => who.write(settings, 'register_verification', { server, contract_id });
await ok('nobody is named at first', async () => eq(await named(), NOBODY));
await refused('then nobody can start the list, the founder neither', ONLY_FOUNDER, () => register(founder));
await refused('nor the application account', ONLY_FOUNDER, () => register(app));
await refused('only the application account names the founder', 'Only the application account can name the founder', () => rogue.write(settings, 'set_founder', { agent: rogue.agent }));
await ok('it names the founder; anyone reads who it is', async () => { await app.write(settings, 'set_founder', { agent: founder.agent }); eq(await named(), founder.agent); });
await refused('a stranger cannot be first with a list of their own', ONLY_FOUNDER, () => register(rogue, 'http://evil', '0xbad'));
await refused('nor with the founder\'s list and their own server', ONLY_FOUNDER, () => register(rogue, 'http://evil'));
await ok('register_verification', () => founder.write(settings, 'register_verification', { server: NODE, contract_id: verification }));
await ok('public read of settings', async () => { const [c, hosts] = await Ibc.publicRead(NODE, app.agent, settings, 'get_verification'); eq(c, verification); eq(hosts.length, 1); eq(hosts[0].agent, founder.agent); });
const outsider = await agent();
await ok('no one joins the settings as a partner', async () => eq((await partnerJoin(outsider, app, settings, 'ApplicationSettings')).reply, false));
await ok('nor the verification list', async () => eq((await partnerJoin(outsider, founder, verification, V)).reply, false));
await refused('another id is refused', 'Verification has already started', () => rogue.write(settings, 'register_verification', { server: 'http://evil', contract_id: '0xbad' }));
const ONLY_HOST = "Only the founder's node holds the list";
const hostsNow = async () => (await Ibc.publicRead(NODE, app.agent, settings, 'get_verification'))[1].map((h) => [h.server, h.agent]);
await refused('with the right id a stranger adds no host', ONLY_HOST, () => register(rogue, 'http://evil'));
await refused('nor does the application account', ONLY_HOST, () => register(app));
await ok('the founder can change their own address; there is one host', async () => {
  await register(founder, 'http://moved');
  eq(await hostsNow(), [['http://moved', founder.agent]]);
  await register(founder);
  eq(await hostsNow(), [[NODE, founder.agent]]);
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
await ok('b reads their request and the person they asked, without who vouched for whom; asking does not take the place', async () => { const m = await b.read(verification, 'get_mine'); eq([m.candidate, m.candidateTaken], [false, false]); eq(m.requests.length, 1); eq(m.people.map((p) => [p.key, p.profile, p.vouchers]), [[founder.agent, 'p0', []]]); eq((await summary())[2], false); });
await ok('c asks too', () => c.write(verification, 'request_vouch', { approver: founder.agent, node: NODE, profile: 'pc' }));
await ok('the founder reads both, in the order they asked', async () => eq((await status()).requests.map((r) => r.requester), [b.agent, c.agent]));
await refused('b cannot vouch for anyone', 'Only verified people can vouch', () => b.write(verification, 'vouch', { requester: c.agent }));
await refused('b cannot register without the vouch', 'has not vouched for you', () => b.write(verification, 'register', { vouchers: [founder.agent], node: NODE, profile: 'pb' }));
await ok('founder vouches for b, which gives b the place', () => founder.write(verification, 'vouch', { requester: b.agent }));
await ok('b reads the vouch they hold; others learn only that b is not verified', async () => { eq((await b.read(verification, 'get_mine')).vouches.map((v) => v.voucher), [founder.agent]); eq(await c.read(verification, 'get_trust', { who: [b.agent] }), [false]); });
await ok('c sees that someone is being verified, not who', async () => { const m = await c.read(verification, 'get_mine'); eq([m.candidateTaken, m.candidate], [true, false]); eq(m.people.map((x) => x.key), [founder.agent]); eq(m.requests.map((r) => r.status), ['pending']); eq((await summary())[2], true); eq((await b.read(verification, 'get_mine')).candidate, true); });
await refused('c cannot be vouched for meanwhile', 'Someone else is being verified', () => founder.write(verification, 'vouch', { requester: c.agent }));
await ok('d can still ask meanwhile', () => d.write(verification, 'request_vouch', { approver: founder.agent, node: NODE, profile: '' }));
await refused('c cannot register as someone else', 'Someone else is being verified', () => c.write(verification, 'register', { vouchers: [], node: NODE, profile: '' }));
await ok('b registers (V=2)', async () => { await b.write(verification, 'register', { vouchers: [founder.agent], node: NODE, profile: 'pb' }); const s = await status(); eq(s.verified.length, 2); eq(s.candidate, NOBODY); eq(s.requests.map((r) => r.requester), [c.agent, d.agent], 'the others still wait'); });
for (const [p, label] of [[c, 'c (V=3)'], [d, 'd (V=4)']]) {
  await ok(`${label}: request, vouches from everyone, register`, async () => {
    const verified = (await status()).verified.map((v) => v.key);
    const voters = [founder, ...people].filter((x) => verified.includes(x.agent));
    // Asking opens nothing, as anyone can ask: a person sees everyone only
    // once one verified person has vouched for them.
    await p.write(verification, 'request_vouch', { approver: voters[0].agent, node: NODE, profile: '' });
    eq((await p.read(verification, 'get_mine')).people.map((x) => x.key), [voters[0].agent], 'a person nobody vouched for sees only who they asked');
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
await refused('only the steward frees the place of a named person', 'Only the steward', () => b.write(verification, 'free_place', { expected: f.agent }));
await refused('in the open phase nobody holds it', 'Nobody holds the place now', () => founder.write(verification, 'free_place', { expected: f.agent }));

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
await refused('nor who waits on themselves', 'Only verified people', () => others[0].read(verification, 'get_waiting'));
await refused('an unsigned read gets none of it', 'Only verified people', () => Ibc.publicRead(NODE, founder.agent, verification, 'get_waiting'));
await ok('get_waiting answers a verified person what get_status does', async () => { eq(await founder.read(verification, 'get_waiting'), (await status()).requests); eq((await founder.read(verification, 'get_waiting')).length, 12); eq(await b.read(verification, 'get_waiting'), []); });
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

// The one place while fewer than four are verified: the first vouch takes it,
// so no stranger can.
const small = await deploy(founder, V, { node: NODE, profile: '' });
await founder.setPublic(small, true);
const [x, y, z, bot] = [others[2], others[3], others[4], others[5]];
for (const p of [x, y, z, bot]) await guestJoin(p, founder, small, V);
const taken = async () => (await Ibc.publicRead(NODE, founder.agent, small, 'get_summary'))[2];
const waitsOn = async (who, contract = small) => (await who.read(contract, 'get_status')).requests.map((r) => r.requester);
const mine = async (who, contract = small) => (await who.read(contract, 'get_mine')).requests.map((r) => [r.approver, r.status]);
await ok('a stranger who asks, is declined and asks again, over and over, never holds the place', async () => {
  for (let i = 0; i < 5; i++) {
    await ask(bot, founder, small);
    eq(await taken(), false);
    await founder.write(small, 'decline_vouch', { requester: bot.agent });
    eq(await mine(bot), [[founder.agent, 'declined']], 'they read that they were declined');
  }
  await ask(bot, founder, small);
  await ask(x, founder, small);
  eq(await waitsOn(founder), [bot.agent, x.agent]);
});
await ok('declined, then vouched for after all: they hold the place and register (V=2)', async () => {
  await ask(y, founder, small);
  await founder.write(small, 'decline_vouch', { requester: y.agent });
  await founder.write(small, 'vouch', { requester: y.agent });
  eq((await y.read(small, 'get_mine')).candidate, true);
  await y.write(small, 'register', { vouchers: [founder.agent], node: NODE, profile: '' });
  eq(await taken(), false);
  eq(await waitsOn(founder), [bot.agent, x.agent], 'the others still wait');
});
await ok('asking again makes a request the newest, and moves nobody else', async () => {
  await ask(bot, founder, small);
  eq(await waitsOn(founder), [x.agent, bot.agent]);
  await ask(z, founder, small);
  await ask(x, founder, small);
  eq(await waitsOn(founder), [bot.agent, z.agent, x.agent]);
  eq(await mine(x), [[founder.agent, 'pending']], 'and is still one request');
});
await ok('a declined candidate keeps the place on the vouch they have; the steward resets it', async () => {
  await founder.write(small, 'vouch', { requester: z.agent });
  await ask(z, y, small);
  await ask(x, y, small);
  eq(await waitsOn(y), [z.agent, x.agent, z.agent], 'y reads who waits on them, and all the candidate asked');
  for (const p of [founder, y]) eq(await p.read(small, 'get_waiting'), (await p.read(small, 'get_status')).requests, 'get_waiting has the candidate\'s too');
  await y.write(small, 'decline_vouch', { requester: z.agent });
  eq(await taken(), true);
  await refused('  meanwhile y cannot vouch for x', 'Someone else is being verified', () => y.write(small, 'vouch', { requester: x.agent }));
  await founder.write(small, 'reset_candidate');
  eq(await taken(), false);
  eq((await founder.read(small, 'get_status')).vouches, []);
  eq(await mine(z), [], 'the candidate\'s requests are gone');
  eq(await mine(x), [[founder.agent, 'pending'], [y.agent, 'pending']], 'nobody else\'s are');
  eq(await waitsOn(founder), [bot.agent, x.agent]);
});
await ok('and may ask again; another verified person\'s first vouch gives the place too', async () => {
  await ask(z, founder, small);
  await y.write(small, 'vouch', { requester: x.agent });
  eq((await founder.read(small, 'get_status')).candidate, x.agent);
});
await ok('a late tap meant for z does not free the place of x', async () => {
  const before = await founder.read(small, 'get_status');
  await refused('  refused', 'Someone else holds the place now', () => founder.write(small, 'free_place', { expected: z.agent }));
  await refused('  nor for nobody', 'Someone else holds the place now', () => founder.write(small, 'free_place', { expected: NOBODY }));
  await refused('  nor may another verified person', 'Only the steward', () => y.write(small, 'free_place', { expected: x.agent }));
  eq(await founder.read(small, 'get_status'), before);
});
await ok('the steward frees the place of x by name; only their requests and vouches go', async () => {
  await founder.write(small, 'free_place', { expected: x.agent });
  const s = await founder.read(small, 'get_status');
  eq([s.candidate, s.candidateSince, s.vouches], [NOBODY, '0', []]);
  eq([await mine(x), await mine(z), await waitsOn(founder)], [[], [[founder.agent, 'pending']], [bot.agent, z.agent]]);
  await refused('  a second tap is refused', 'Nobody holds the place now', () => founder.write(small, 'free_place', { expected: x.agent }));
  await refused('  so is one for nobody', 'Nobody holds the place now', () => founder.write(small, 'free_place', { expected: NOBODY }));
});
await refused('a request nobody made cannot be taken back', 'You have not asked this person', () => z.write(small, 'withdraw_request', { approver: y.agent }));
await ok('a person takes back a request, waiting or declined', async () => {
  await z.write(small, 'withdraw_request', { approver: founder.agent });
  eq([await mine(z), await waitsOn(founder)], [[], [bot.agent]]);
  await ask(z, founder, small);
  await founder.write(small, 'decline_vouch', { requester: z.agent });
  await z.write(small, 'withdraw_request', { approver: founder.agent });
  eq(await mine(z), []);
});
await ok('not one that was answered with a vouch', async () => {
  await ask(z, founder, small);
  await founder.write(small, 'vouch', { requester: z.agent });
  await refused('  refused', 'This person has vouched for you', () => z.write(small, 'withdraw_request', { approver: founder.agent }));
  eq((await z.read(small, 'get_mine')).candidate, true);
});

// The settings: short entries, one host, always readable and resettable.
await refused('a host address over 200 bytes is refused', 'Too long', () => register(founder, LONG_NODE + 'n'));
await refused('so is a contract id over 100', 'Too long', () => register(rogue, NODE, LONG_ID + 'a'));
await ok('the longest taken: a visitor still reads it', async () => { await register(founder, LONG_NODE); eq(await hostsNow(), [[LONG_NODE, founder.agent]]); await register(founder); });
await ok('naming another founder changes nothing while a list is recorded', async () => {
  await app.write(settings, 'set_founder', { agent: rogue.agent });
  await refused('  the new one is no host', ONLY_HOST, () => register(rogue));
  await refused('  nor starts another list', 'Verification has already started', () => register(rogue, NODE, small));
  await register(founder);
  const [id] = await Ibc.publicRead(NODE, app.agent, settings, 'get_verification');
  eq([id, await hostsNow()], [verification, [[NODE, founder.agent]]]);
  await app.write(settings, 'set_founder', { agent: founder.agent });
});
await ok('the owner resets', async () => { await app.write(settings, 'reset_verification'); eq(await Ibc.publicRead(NODE, app.agent, settings, 'get_verification'), ['', []]); });
await refused('after a reset a stranger cannot be first, with the known id and their own server', ONLY_FOUNDER, () => register(rogue, 'http://evil'));
await ok('the same founder starts a new list, and is its one host', async () => {
  await register(founder, NODE, small);
  const [id] = await Ibc.publicRead(NODE, app.agent, settings, 'get_verification');
  eq([id, await hostsNow()], [small, [[NODE, founder.agent]]]);
  await refused('  the old list does not come back', 'Verification has already started', () => register(founder));
});
await ok('after a reset the person named last starts it', async () => {
  await app.write(settings, 'set_founder', { agent: rogue.agent });
  await app.write(settings, 'reset_verification');
  await refused('  no longer the one before', ONLY_FOUNDER, () => register(founder));
  await register(rogue);
  eq(await hostsNow(), [[NODE, rogue.agent]]);
});
await ok('with nobody named after a reset, nobody can', async () => {
  await app.write(settings, 'set_founder', { agent: NOBODY });
  await app.write(settings, 'reset_verification');
  await refused('  refused', ONLY_FOUNDER, () => register(rogue));
});

// The limits themselves: 52 verified people, one person asking 50 of them, and
// 120 requests waiting on one. Takes some minutes: every write goes to every guest.
console.log('GlokiVerification at its limits');
const TEN = 10;
const together = async (list, fn) => { for (let i = 0; i < list.length; i += TEN) await Promise.all(list.slice(i, i + TEN).map(fn)); };
const crowd = [];
const big = await deploy(founder, V, { node: NODE, profile: '' });
const newcomers = async (n) => { const some = await Promise.all(Array.from({ length: n }, () => agent())); crowd.push(...some); await together(some, (p) => guestJoin(p, founder, big, V)); return some; };
const on = [founder];
const admit = async (p, vouchers) => {
  for (const v of vouchers) { await ask(p, v, big); await v.write(big, 'vouch', { requester: p.agent }); }
  await p.write(big, 'register', { vouchers: vouchers.map((v) => v.agent), node: NODE, profile: '' });
};
for (const p of await newcomers(3)) { await admit(p, [...on]); on.push(p); }
const four = on.slice(0, 4);
await together(await newcomers(48), async (p) => { await admit(p, four); on.push(p); });
await ok('52 are verified', async () => eq((await founder.read(big, 'get_status')).verified.length, 52));
const [asker, helped, real, tail] = await newcomers(4);
await ok('one person asks 50', async () => { for (const v of on.slice(0, 50)) await ask(asker, v, big); eq((await mine(asker, big)).length, 50); });
const FULL = 'You have asked as many people as you can';
await refused('a 51st is refused', FULL, () => ask(asker, on[50], big));
await ok('one of the 50 may be asked again', () => ask(asker, on[7], big));
await ok('a declined request still counts', async () => { await on[7].write(big, 'decline_vouch', { requester: asker.agent }); await refused('  refused', FULL, () => ask(asker, on[50], big)); });
await ok('taking one back makes room for one', async () => {
  await asker.write(big, 'withdraw_request', { approver: on[7].agent });
  await ask(asker, on[50], big);
  const list = (await mine(asker, big)).map(([who]) => who);
  eq([list.length, list.includes(on[7].agent), list.includes(on[50].agent)], [50, false, true]);
  await refused('  and only one', FULL, () => ask(asker, on[7], big));
});
await ok('vouches for several people: one who registers takes theirs along, the others\' stay', async () => {
  for (const v of four) await v.write(big, 'vouch', { requester: asker.agent });
  for (const v of four) { await ask(helped, v, big); await v.write(big, 'vouch', { requester: helped.agent }); }
  eq((await founder.read(big, 'get_vouches', { from: 0 })).length, 8);
  await asker.write(big, 'register', { vouchers: four.map((v) => v.agent), node: NODE, profile: '' });
  const left = await founder.read(big, 'get_vouches', { from: 0 });
  eq(left.map((v) => v.requester), four.map(() => helped.agent));
  eq(left.map((v) => v.voucher).sort(), four.map((v) => v.agent).sort());
  eq((await helped.read(big, 'get_mine')).vouches.length, 4);
  await helped.write(big, 'register', { vouchers: four.map((v) => v.agent), node: NODE, profile: '' });
  eq((await founder.read(big, 'get_vouches', { from: 0 })), []);
});
const strangers = await newcomers(118);
const inOrder = () => waitsOn(founder, big);
await ok('a real request among 119 others is seen while it is one of the newest 100', async () => {
  for (const p of strangers.slice(0, 60)) await ask(p, founder, big, LONG_NODE, LONG_ID);
  await ask(real, founder, big);
  for (const p of strangers.slice(60)) await ask(p, founder, big, LONG_NODE, LONG_ID);
  await ask(tail, founder, big);
  eq(await inOrder(), [...strangers.slice(20, 60), real, ...strangers.slice(60), tail].map((p) => p.agent));
});
await ok('the pages give all 120', async () => {
  const pages = [];
  for (const from of [0, 100, 200]) pages.push((await on[9].read(big, 'get_requests', { approver: founder.agent, from })).map((r) => r.requester));
  eq(pages.map((p) => p.length), [100, 20, 0]);
  eq(new Set(pages.flat()).size, 120);
});
await ok('strangers who ask again or take theirs back bury nobody at once', async () => {
  for (const p of strangers.slice(0, 5)) await ask(p, founder, big, LONG_NODE, LONG_ID);
  for (const p of strangers.slice(5, 10)) await p.write(big, 'withdraw_request', { approver: founder.agent });
  const seen = await inOrder();
  eq([seen.length, seen.includes(real.agent), seen.includes(tail.agent)], [100, true, true]);
});
await ok('a request that 100 newer ones hide is seen again once the person asks again', async () => {
  await together(strangers.slice(10, 60), (p) => ask(p, founder, big, LONG_NODE, LONG_ID));
  eq((await inOrder()).includes(real.agent), false, 'hidden');
  await ask(real, founder, big);
  eq((await inOrder()).at(-1), real.agent);
});
await ok('and is vouched for like any other', async () => { await admit(real, four); eq((await real.read(big, 'get_mine')).verified, true); });
finish(app, founder, rogue, outsider, ...people, ...others, ...crowd);
