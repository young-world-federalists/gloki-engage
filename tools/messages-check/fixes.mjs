// The faults of the fix round, each as the person meets it. Run: node fixes.mjs
import { A, B, C, browser, member, ok, eq, wait, until, texts, nothingWaiting, byAddress, done } from './lib.mjs';

const hex = (b) => '0x' + Buffer.from(b).toString('hex');
const request = async (from, to, words) => {
  await from.b.m.sendRequest(to.agent, words);
  await until(async () => (await to.b.m.listRequests()).some((r) => r.from === from.agent), `${words} shows`, 45000);
};
const talk = async (asker, accepter, words) => {
  await request(asker, accepter, words);
  await accepter.b.m.accept(asker.agent);
  await until(async () => (await asker.b.m.listConversations()).some((c) => c.peer === accepter.agent), `${words} joins`);
};
const age = async (from, to, days) => from.b.store.updateState(from.agent, (d) => { d.requests[to.agent.toLowerCase()].at -= days * 86_400_000; });
const code = (e) => e.code;
const refusedWith = (promise, want) => promise.then(() => { throw new Error(`not refused (${want})`); }, (e) => eq(code(e), want, e.message));

await ok('turn on asks for no trust; a node that refuses a quiet step asks once', async () => {
  eq([A.b.P.trusts.length, A.b.P.log.filter((l) => l[2] === 'set_messages').map((l) => l[3])], [0, ['quiet']]);
  for (const step of ['Inbox', 'set_messages']) {
    const p = await member(`Uma-${step}`, 'http://localhost:2612');
    await p.b.m.turnOff();
    p.b.P.untrusted = (m) => m === step;
    const t = await p.b.m.turnOn();
    await t.finish({ copy: false });
    eq([p.b.P.trusts, await p.b.m.status()], [[['PersonCard', 'Inbox', 'Conversation', 'Backup']], 'on'], step);
  }
});

await ok('the first message keeps the time it was sent', async () => {
  await request(A, B, 'timed');
  await wait(2500);
  const sent = (await A.b.m.sentRequest(B.agent)).at;
  const asked = (await B.b.m.listRequests()).find((r) => r.from === A.agent);
  eq([asked.at <= Math.floor(sent / 1000) * 1000 + 999, asked.reopened], [true, false]);
  await B.b.m.accept(A.agent);
  const line = (await B.b.m.readConversation(A.agent)).lines[0];
  eq(line.at, asked.at);
  eq((await B.b.m.listConversations())[0].lastAt, asked.at);
});

await ok('a blocked person moves nothing in the list; blocking again blocks', async () => {
  await until(async () => (await A.b.m.listConversations()).length === 1, 'A joins');
  await B.b.m.block(A.agent);
  await B.b.m.unblock(A.agent);
  await B.b.m.block(A.agent);
  eq([await B.b.m.listBlocked(), await B.b.m.canWriteTo(A.agent)], [[A.agent], 'blocked']);
  const before = (await B.b.m.listConversations())[0];
  await wait(1500);
  await A.b.m.send(B.agent, 'hidden');
  await nothingWaiting(A, B);
  await wait(800);
  const after = (await B.b.m.listConversations())[0];
  eq([after.lastAt, after.blocked, after.unread], [before.lastAt, true, 0]);
  await B.b.m.unblock(A.agent);
  eq((await B.b.m.listConversations())[0].blocked, false);
});

await ok('a host that shows fewer epochs than were seen is not written to', async () => {
  const writes = () => A.b.P.log.filter((l) => l[0] === 'write' && l[2] === 'send').length;
  const before = writes();
  A.b.P.forge = (method, v) => (method !== 'get_state' ? v : Object.assign([...v], { 3: 0 }));
  await A.b.m.send(B.agent, 'rolled back');
  await wait(2500);
  eq([(await texts(A, B)).at(-1), writes()], ['rolled back (waiting)', before]);
  A.b.P.forge = null;
  await A.b.m.retry(B.agent);
  await nothingWaiting(A, B);
});

await ok('a conversation the reader joined comes back after starting again', async () => {
  const [g, h] = [await member('Gus', 'http://localhost:2611'), await member('Hew', 'http://localhost:2612')];
  await talk(g, h, 'Gus asks');
  const fresh = { ...g, b: await browser(g) };
  await (await fresh.b.m.startAgain()).finish({ copy: false });
  const r = await fresh.b.m.listRequests();
  eq(r.map((x) => [x.from, x.text, x.reopened]), [[h.agent, '', true]]);
  eq(await fresh.b.m.canWriteTo(h.agent), 'they-asked');
  eq((await fresh.b.m.listRequests()).length, 1, 'still there at the next look');
  await fresh.b.m.accept(h.agent);
  await h.b.m.send(g.agent, 'you there?');
  await wait(1500);
  await h.b.m.keepWriting(g.agent);
  await nothingWaiting(h, g);
  await until(async () => (await texts(fresh, h)).includes('you there?'), 'Gus reads');
  await fresh.b.m.send(h.agent, 'yes');
  await nothingWaiting(fresh, h);
  await until(async () => (await texts(h, g)).includes('yes'), 'Hew reads');
});

await ok('after the warning, the old key opens no newer epoch', async () => {
  const [host, guest] = [await member('Ivy', 'http://localhost:2611'), await member('Jon', 'http://localhost:2612')];
  await talk(guest, host, 'Jon asks');
  const old = await host.b.store.loadState(host.agent);
  const fresh = { ...host, b: await browser(host) };
  await (await fresh.b.m.startAgain()).finish({ copy: false });
  await guest.b.m.readConversation(host.agent);
  await guest.b.m.keepWriting(host.agent);
  // Someone with the old code who runs the host's node adds an epoch and a message.
  const k = host.b.crypto;
  const mine = await k.personKeys(Buffer.from(old.root.replace(/^0x/, ''), 'hex'));
  const theirs = k.parseKeyRecord((await host.b.card.readCard(guest.agent)).keyRecord);
  const [thread, { contract }] = Object.entries(old.threads)[0];
  const state = await host.ibc.read(contract, 'get_state');
  const conv = { thread, me: host.agent, peer: guest.agent };
  const n = Number(state[3]) + 1;
  const made = await k.createEpoch(conv, n, mine, theirs);
  await host.ibc.write(contract, 'new_epoch', { n, record: k.encodeEpoch(made.record) });
  await host.ibc.write(contract, 'send', { seq: Number(state[4]) + 1,
    envelope: hex(k.sealMessage(conv, made.open, Number(state[4]) + 1, new Uint8Array(480))) });
  await wait(1500);
  const lines = await texts(guest, host);
  eq([lines.includes('from the old key'), lines.includes('unreadable'), lines.includes('Jon asks')], [false, true, true]);
});

await ok('accept: a key other than the request\'s is bad-key', async () => {
  const [p, q] = [await member('Kim', 'http://localhost:2611'), await member('Lou', 'http://localhost:2612')];
  await request(p, q, 'Kim asks');
  const fresh = await browser(p);
  await (await fresh.m.startAgain()).finish({ copy: false });
  await refusedWith(q.b.m.accept(p.agent), 'bad-key');
});

await ok('accept with another key pinned: opens with the warning, nothing goes before it', async () => {
  const [p, q] = byAddress(await member('Mia', 'http://localhost:2611'), await member('Ned', 'http://localhost:2612'));
  await request(q, p, 'the other asks');
  // Pinned at an earlier look: another key than the request's.
  await p.b.store.updateState(p.agent, (d) => {
    d.pins[q.agent.toLowerCase()] = { keyRecord: d.pins[q.agent.toLowerCase()]?.keyRecord ?? '0x00', comparedAt: null, changedAt: [] };
  });
  await p.b.m.accept(q.agent);
  eq((await p.b.m.readConversation(q.agent)).canWrite, 'key-changed');
  eq((await p.b.store.loadState(p.agent)).pins[q.agent.toLowerCase()].keyRecord, '0x00');
});

await ok('a request made for a key that changed is made again, and can be read', async () => {
  const [p, q] = [await member('Oda', 'http://localhost:2611'), await member('Pim', 'http://localhost:2612')];
  p.b.P.fault = (m) => (m === 'introduce' ? 'lost' : null);
  await p.b.m.sendRequest(q.agent, 'for the old key');
  eq((await p.b.m.sentRequest(q.agent)).delivered, false);
  const fresh = { ...q, b: await browser(q) };
  await (await fresh.b.m.startAgain()).finish({ copy: false });
  p.b.P.fault = null;
  await p.b.m.keepWriting(q.agent);
  await until(async () => (await fresh.b.m.listRequests()).some((r) => r.text === 'for the old key'), 'shows', 45000);
});

await ok('a changed key: sending a request is bad-key, from one read of the card', async () => {
  const [p, q] = [await member('Quin', 'http://localhost:2611'), await member('Rae', 'http://localhost:2612')];
  const theirs = (await q.b.card.myCard()).id;
  const reads = () => p.b.P.log.filter((l) => l[1] === theirs && l[2] === 'get_card').length;
  let before = reads();
  await p.b.m.sendRequest(q.agent, 'first');
  eq(reads() - before, 2, "card reads"); // one to write it, one to deliver it
  await age(p, q, 8);
  const fresh = await browser(q);
  await (await fresh.m.startAgain()).finish({ copy: false });
  await refusedWith(p.b.m.sendRequest(q.agent, 'second'), 'bad-key');
});

await ok('after 7 days a deleted request can be written again, and shows', async () => {
  const [p, q] = [await member('Sol', 'http://localhost:2611'), await member('Tea', 'http://localhost:2612')];
  await request(p, q, 'once');
  await q.b.m.decline(p.agent);
  eq([(await p.b.m.sentRequest(q.agent)).canWriteAgain, await p.b.m.canWriteTo(q.agent)], [false, 'waiting']);
  await refusedWith(p.b.m.sendRequest(q.agent, 'too soon'), 'refused');
  await age(p, q, 8);
  eq([(await p.b.m.sentRequest(q.agent)).canWriteAgain, await p.b.m.canWriteTo(q.agent)], [true, 'waiting']);
  await request(p, q, 'twice');
  eq((await q.b.m.listRequests()).map((r) => r.text), ['twice']);
  eq((await p.b.m.sentRequest(q.agent)).canWriteAgain, false);
});

await ok('the deleter writes: both end in one conversation', async () => {
  const [low, high] = byAddress(await member('Hal', 'http://localhost:2613'), await member('Lea', 'http://localhost:2613'));
  await request(high, low, 'from high');
  await low.b.m.decline(high.agent);
  eq(await low.b.m.canWriteTo(high.agent), 'request');
  await low.b.m.sendRequest(high.agent, 'from low, later');
  await until(async () => {
    await low.b.m.listConversations();
    return (await high.b.m.listConversations()).length === 1 && (await low.b.m.listConversations()).length === 1;
  }, 'both talk', 30000);
});

await ok('a request lost with an inbox is put there again by the higher address', async () => {
  const [low, high] = byAddress(await member('Vic', 'http://localhost:2611'), await member('Wen', 'http://localhost:2612'));
  await request(high, low, 'high first');
  await low.b.m.turnOff();
  await (await low.b.m.turnOn()).finish({ copy: false }); // a new, empty inbox
  eq((await low.b.m.listRequests()).length, 0);
  await low.b.m.sendRequest(high.agent, 'low after');
  await until(async () => {
    await high.b.m.listConversations();
    return (await low.b.m.listConversations()).length === 1 && (await high.b.m.listConversations()).length === 1;
  }, 'both talk', 30000);
});

await ok('a request with the thread of another conversation does not show, and leaves that one alone', async () => {
  const [cyn, ben, mal] = [C, await member('Ben2', 'http://localhost:2612'), await member('Mal', 'http://localhost:2613')];
  await talk(cyn, ben, 'Cyn to Ben');
  const thread = (await ben.b.m.listConversations())[0].thread;
  const k = mal.b.crypto;
  const mine = await k.personKeys(k.parseRecoveryCode(mal.code));
  const card = await mal.b.card.readCard(ben.agent);
  const conv = { thread, me: mal.agent, peer: ben.agent };
  const epoch = await k.createEpoch(conv, 1, mine, k.parseKeyRecord(card.keyRecord));
  const envelope = hex(k.sealMessage(conv, epoch.open, 1, new Uint8Array(480)));
  const data = k.packRequest({ thread, keyRecord: hex(mine.record), epoch1: k.encodeEpoch(epoch.record), envelope });
  await mal.b.ibc.write(card.inbox, 'introduce', { data }, { guest: { host: { server: ben.node, agent: ben.agent }, ...mal.b.sources.INBOX } });
  await wait(3000);
  eq((await ben.b.m.listRequests()).length, 0);
  await refusedWith(ben.b.m.accept(mal.agent), 'not-found');
  await ben.b.m.send(cyn.agent, 'only for Cyn');
  await nothingWaiting(ben, cyn);
  await until(async () => (await texts(cyn, ben)).includes('only for Cyn'), 'Cyn got it');
  eq((await ben.b.m.listConversations()).map((c) => c.peer), [cyn.agent]);
});

await done();
