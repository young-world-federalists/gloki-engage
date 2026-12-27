// Starting again with a lost code, and what a stranger could make of it. Run: node tools/messages-check/restart.mjs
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

// T1: a pointer left before, naming another conversation's thread, after "Start again".
await ok('T1 a pointer naming another thread, then start again: the conversation stays with its person', async () => {
  const [cyn, ben, mal] = [await member('Cyn3', 'http://localhost:2613'), await member('Ben3', 'http://localhost:2612'), await member('Mal3', 'http://localhost:2611')];
  await talk(cyn, ben, 'Cyn to Ben');
  const thread = (await ben.b.m.listConversations())[0].thread;
  const k = mal.b.crypto;
  const mine = await k.personKeys(k.parseRecoveryCode(mal.code));
  const conv = { thread, me: ben.agent, peer: mal.agent };
  const epoch = await k.createEpoch(conv, 1, mine, k.parseKeyRecord(hex(mine.record)));
  const first = hex(k.sealMessage(conv, epoch.open, 1, new Uint8Array(480)));
  const contract = await mal.b.ibc.deploy({ ...mal.b.sources.CONVERSATION, name: 'Conversation', args: { peer: ben.agent, thread, epoch1: k.encodeEpoch(epoch.record), first } });
  const card = await mal.b.card.readCard(ben.agent);
  await mal.b.ibc.write(card.inbox, 'introduce', { data: k.packPointer({ thread, contract }) }, { guest: { host: { server: ben.node, agent: ben.agent }, ...mal.b.sources.INBOX } });
  await wait(2500);
  eq((await ben.b.m.listConversations()).map((c) => c.peer), [cyn.agent], 'before');
  eq((await ben.b.m.listRequests()).length, 0, 'before');
  await (await ben.b.m.startAgain()).finish({ copy: false });
  await wait(1500);
  const r = await ben.b.m.listRequests();
  console.log('     requests after start again:', r.map((x) => [x.from === mal.agent ? 'MAL' : x.from === cyn.agent ? 'CYN' : x.from, x.reopened]));
  eq(r.map((x) => x.from), [cyn.agent]);
});

// T2: both sides start again; each accepts; messages go both ways.
await ok('T2 both start again: both accept, both write, both read', async () => {
  const [g, h] = [await member('Gus3', 'http://localhost:2611'), await member('Hew3', 'http://localhost:2612')];
  await talk(g, h, 'Gus asks');
  await h.b.m.send(g.agent, 'old one'); await nothingWaiting(h, g);
  const g2 = { ...g, b: await browser(g) }; const h2 = { ...h, b: await browser(h) };
  await (await g2.b.m.startAgain()).finish({ copy: false });
  await (await h2.b.m.startAgain()).finish({ copy: false });
  eq((await g2.b.m.listRequests()).map((x) => [x.from, x.reopened]), [[h.agent, true]], 'g');
  eq((await h2.b.m.listRequests()).map((x) => [x.from, x.reopened]), [[g.agent, true]], 'h');
  await g2.b.m.accept(h.agent);
  eq(await g2.b.m.canWriteTo(h.agent), 'yes', 'g can write');
  await g2.b.m.send(h.agent, 'new from g'); await nothingWaiting(g2, h2);
  eq((await h2.b.m.listRequests()).map((x) => [x.from, x.reopened]), [[g.agent, true]], 'h still asked');
  await h2.b.m.accept(g.agent);
  console.log('     h can write:', await h2.b.m.canWriteTo(g.agent));
  await until(async () => (await texts(h2, g2)).includes('new from g'), 'h reads');
  await h2.b.m.send(g.agent, 'new from h'); await nothingWaiting(h2, g2);
  await until(async () => (await texts(g2, h2)).includes('new from h'), 'g reads');
  console.log('     g sees:', await texts(g2, h2));
});

// T3: block, unblock, block on one device while another device holds the first block; then a requester with no conversation.
await ok('T3 block unblock block: with a second browser, and for a requester', async () => {
  const [p, q] = [await member('Pat3', 'http://localhost:2611'), await member('Quo3', 'http://localhost:2612')];
  await request(q, p, 'q asks');
  await p.b.m.block(q.agent);
  const p2 = { ...p, b: await browser(p) };
  await p2.b.m.openWithCode(p.code);
  eq(await p2.b.m.listBlocked(), [q.agent], 'second browser sees block');
  // One device at a time: each takes over before it does something.
  await p.b.m.openHere();
  await p.b.m.unblock(q.agent);
  await p.b.m.block(q.agent);
  eq(await p.b.m.listBlocked(), [q.agent], 'blocked again');
  await p2.b.m.openHere();
  await p2.b.m.listRequests();
  eq([await p2.b.m.listBlocked(), (await p2.b.m.listRequests()).length], [[q.agent], 0], 'second browser after merge');
  await p2.b.m.unblock(q.agent);
  await p.b.m.openHere();
  await p.b.m.listRequests();
  eq([await p.b.m.listBlocked(), (await p.b.m.listRequests()).length], [[], 1], 'first browser learns unblock');
});

// T4: a delivered request, the other starts again: after 7 days writing again shows the warning, keep, then it shows.
await ok('T4 delivered, their key changes, write again after 7 days', async () => {
  const [p, q] = [await member('Ria3', 'http://localhost:2611'), await member('Sam3', 'http://localhost:2612')];
  await request(p, q, 'first words');
  const q2 = { ...q, b: await browser(q) };
  await (await q2.b.m.startAgain()).finish({ copy: false });
  eq((await q2.b.m.listRequests()).length, 0, 'old request cannot be opened');
  eq(await p.b.m.canWriteTo(q.agent), 'waiting');
  await p.b.store.updateState(p.agent, (d) => { d.requests[q.agent.toLowerCase()].at -= 8 * 86_400_000; });
  let code; await p.b.m.sendRequest(q.agent, 'second words').catch((e) => { code = e.code; });
  eq(code, 'bad-key');
  await p.b.m.keepWriting(q.agent);
  await p.b.m.sendRequest(q.agent, 'second words');
  await until(async () => (await q2.b.m.listRequests()).some((r) => r.text === 'second words'), 'second shows', 45000);
  await q2.b.m.accept(p.agent);
  await until(async () => (await p.b.m.listConversations()).length === 1, 'p joins');
  console.log('     p sees:', await texts(p, q2), ' q sees:', await texts(q2, p));
});

// T5: undelivered + key change: canWriteTo says key-changed; delivered + key change says waiting.
await ok('T5 waiting, undelivered, changed key: key-changed; nothing leaves before Keep writing', async () => {
  const [p, q] = [await member('Tom3', 'http://localhost:2611'), await member('Una3', 'http://localhost:2612')];
  p.b.P.fault = (m) => (m === 'introduce' ? 'lost' : null);
  await p.b.m.sendRequest(q.agent, 'held back');
  const q2 = { ...q, b: await browser(q) };
  await (await q2.b.m.startAgain()).finish({ copy: false });
  p.b.P.fault = null;
  eq(await p.b.m.canWriteTo(q.agent), 'key-changed');
  const intro = () => p.b.P.log.filter((l) => l[0] === 'write' && l[2] === 'introduce').length;
  const n = intro();
  await p.b.m.retry(q.agent); await p.b.m.listConversations(); await wait(1500);
  eq(intro(), n, 'no introduce before the warning');
  await p.b.m.keepWriting(q.agent);
  await until(async () => (await q2.b.m.listRequests()).some((r) => r.text === 'held back'), 'shows', 45000);
});

{
const request = async (from, to, words) => {
  await from.b.m.sendRequest(to.agent, words);
  await until(async () => (await to.b.m.listRequests()).some((r) => r.from === from.agent), `${words} shows`, 45000);
};
await ok('T6 started again, opened it again, then a new browser with the new code: the conversation is there', async () => {
  const [g, h] = [await member('Gus4', 'http://localhost:2611'), await member('Hew4', 'http://localhost:2612')];
  await request(g, h, 'Gus asks');
  await h.b.m.accept(g.agent);
  await until(async () => (await g.b.m.listConversations()).length === 1, 'g joins');
  const g2 = { ...g, b: await browser(g) };
  const again = await g2.b.m.startAgain(); await again.finish({ copy: false });
  eq((await g2.b.m.listRequests()).map((x) => x.reopened), [true], 'reopened');
  await g2.b.m.accept(h.agent);
  eq((await g2.b.m.listConversations()).map((c) => c.peer), [h.agent], 'second browser');
  await g2.b.m.send(h.agent, 'after starting again');
  await h.b.m.readConversation(g.agent); await h.b.m.keepWriting(g.agent);
  await nothingWaiting(g2, h);
  const g3 = { ...g, b: await browser(g) };
  await g3.b.m.openWithCode(again.code);
  await wait(1500);
  const list = (await g3.b.m.listConversations()).map((c) => c.peer);
  const can = await g3.b.m.canWriteTo(h.agent);
  console.log('     third browser:', list.length, 'conversations; canWriteTo', can, '; requests', (await g3.b.m.listRequests()).length);
  eq([list, can], [[h.agent], 'yes']);
  console.log('     reads:', await texts(g3, h));
});
}
await done();
