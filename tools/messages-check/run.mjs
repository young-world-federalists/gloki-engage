// The protocol, on the local nodes. Run: node run.mjs
import { checksum } from '@ouripoupko/ibc';
import { A, B, C, com, browser, person, member, ok, eq, wait, until, turn, texts, nothingWaiting, byAddress, done } from './lib.mjs';
await ok('request: canWriteTo, send, it shows, the sender waits', async () => {
  eq(await A.b.m.canWriteTo(B.agent), 'request');
  await A.b.m.sendRequest(B.agent, 'Hello Ben');
  eq((await A.b.m.sentRequest(B.agent)).delivered, true);
  eq(await A.b.m.canWriteTo(B.agent), 'waiting');
  const r = await B.b.m.listRequests();
  eq(r.length, 1); eq(r[0].from, A.agent); eq(r[0].text, 'Hello Ben'); eq(r[0].community, 'Closed');
  eq(await B.b.m.canWriteTo(A.agent), 'they-asked');
});

await ok('accept (twice): one conversation, both see the first message', async () => {
  await B.b.m.accept(A.agent);
  await B.b.m.accept(A.agent);
  await wait(1000);
  eq((await B.ibc.contracts()).filter((c) => c.contract.endsWith(':Conversation')).length, 1);
  eq((await B.b.m.listRequests()).length, 0);
  await until(async () => (await A.b.m.listConversations()).length === 1, 'A joins');
  const list = await A.b.m.listConversations();
  eq(list[0].peer, B.agent); eq(list[0].unread, 0);
  eq(await A.b.m.sentRequest(B.agent), null);
  eq((await A.b.m.readConversation(B.agent)).lines.map((l) => l.text), ['Hello Ben']);
  eq((await B.b.m.readConversation(A.agent)).lines.map((l) => [l.mine, l.text]), [[false, 'Hello Ben']]);
});

await ok('reply, unread, mark read', async () => {
  await B.b.m.send(A.agent, 'Hi Ada');
  await nothingWaiting(B, A);
  await until(async () => (await A.b.m.listConversations())[0].unread === 1, 'unread 1');
  eq(await texts(A, B), ['Hello Ben', 'Hi Ada']);
  await A.b.m.markRead(B.agent);
  eq((await A.b.m.listConversations())[0].unread, 0);
});

await ok('a timeout after the write landed: one message', async () => {
  let once = true;
  A.b.P.fault = (m) => (m === 'send' && once ? ((once = false), 'timeout-after') : null);
  await A.b.m.send(B.agent, 'twice?');
  await nothingWaiting(A, B);
  A.b.P.fault = null;
  eq(await texts(A, B), ['Hello Ben', 'Hi Ada', 'twice?']);
});

await ok('the same words twice are two messages', async () => {
  await A.b.m.send(B.agent, 'same');
  await A.b.m.send(B.agent, 'same');
  await nothingWaiting(A, B);
  eq((await texts(B, A)).filter((t) => t === 'same').length, 2);
});

await ok('their node away: it waits, then goes once', async () => {
  A.b.P.fault = (m) => (m === 'send' ? 'lost' : null);
  await A.b.m.send(B.agent, 'later');
  await wait(2500);
  eq((await texts(A, B)).at(-1), 'later (waiting)');
  A.b.P.fault = null;
  await A.b.m.retry(B.agent);
  await nothingWaiting(A, B);
  eq((await texts(B, A)).filter((t) => t === 'later').length, 1);
});

await ok('block writes only the own card; hidden while blocked and after', async () => {
  const before = B.b.P.log.filter((l) => l[0] !== 'read').length;
  await B.b.m.block(A.agent);
  const writes = B.b.P.log.filter((l) => l[0] !== 'read').slice(before).map((l) => l[2]);
  eq(writes, ['put_notes']);
  eq(await B.b.m.listBlocked(), [A.agent]);
  await A.b.m.send(B.agent, 'while blocked');
  await nothingWaiting(A, B);
  await wait(800);
  eq((await texts(B, A)).includes('while blocked'), false);
  eq((await B.b.m.listConversations())[0].unread, 0);
  eq(await B.b.m.canWriteTo(A.agent), 'blocked');
  await B.b.m.unblock(A.agent);
  await A.b.m.send(B.agent, 'after');
  await nothingWaiting(A, B);
  await until(async () => (await texts(B, A)).includes('after'), 'after');
  eq((await texts(B, A)).includes('while blocked'), false);
});

await ok('a request from outside the rule, forged by hand, does not show', async () => {
  const D = await person('Dee', 'http://localhost:2613');
  const t = await D.b.m.turnOn(); await t.finish({ copy: false });
  eq(await D.b.m.canWriteTo(B.agent), 'no-shared-community');
  const { INBOX } = D.b.sources;
  const inbox = (await B.b.card.myCard()).inbox;
  await D.b.ibc.write(inbox, 'introduce', { data: `0x01${'11'.repeat(32)}${'22'.repeat(1258)}00000001${'33'.repeat(2536)}${'44'.repeat(200)}` }, { guest: { host: { server: B.node, agent: B.agent }, ...INBOX } });
  eq((await B.b.m.listRequests()).length, 0);
});

async function raced(L, H, late) {
  const count = async (p) => (await p.ibc.contracts()).filter((c) => c.contract.endsWith(':Conversation') && c.role === 'partner').length;
  const [l0, h0] = [await count(L), await count(H)];
  const [first, second] = late === 'low' ? [L, H] : [H, L];
  first.b.P.fault = (m) => (m === 'introduce' ? 'lost' : null);
  await first.b.m.sendRequest(second.agent, first === L ? 'from low' : 'from high');
  eq((await first.b.m.sentRequest(second.agent)).delivered, false);
  await second.b.m.sendRequest(first.agent, second === L ? 'from low' : 'from high');
  first.b.P.fault = null;
  eq((await H.b.m.listRequests()).some((r) => r.from === L.agent), false);
  eq((await L.b.m.listRequests()).some((r) => r.from === H.agent), false);
  await until(async () => { await L.b.m.listConversations(); await H.b.m.listConversations(); return (await H.b.m.sentRequest(L.agent)) === null; }, 'H learns');
  await until(async () => (await texts(H, L)).length === 2 && (await texts(L, H)).length === 2 && !(await texts(L, H)).some((t) => t.includes('(')), 'both texts');
  eq(await texts(H, L), ['from high', 'from low']);
  eq(await texts(L, H), ['from high', 'from low']);
  eq([await count(L), await count(H)], [l0 + 1, h0]);
}
await ok('both write first, the lower one\'s intro late', async () => { await raced(...byAddress(A, C), 'low'); });

await ok('a new browser with the code: conversations and blocks are back', async () => {
  await B.b.m.block(C.agent);
  const fresh = await browser(B);
  eq(await fresh.m.status(), 'needs-code');
  await fresh.m.openWithCode('0000 0000 0000 0000 0000 0000 0000 0000 0000').then(() => { throw new Error('took a wrong code'); }, (e) => eq(e.code, 'bad-code'));
  await fresh.m.openWithCode(B.code);
  eq(await fresh.m.status(), 'on');
  const list = await fresh.m.listConversations();
  eq(list.map((c) => [c.peer, c.unread]), [[A.agent, 0]]);
  eq(await fresh.m.listBlocked(), [C.agent]);
  const lines = (await fresh.m.readConversation(A.agent)).lines;
  eq(lines.some((l) => l.text === 'after'), true);
  eq(lines.some((l) => l.text === 'while blocked'), false);
});

await ok('without the code: paused, the other sees the key change, then writes on', async () => {
  const fresh = await browser(B);
  const again = await fresh.m.startAgain();
  await again.finish({ copy: false });
  eq(await fresh.m.status(), 'on');
  eq((await fresh.m.listConversations()).length, 0);
  const r = await fresh.m.listRequests();
  eq(r.map((x) => [x.from, x.text]), [[A.agent, '']]);
  await A.b.m.send(B.agent, 'you there?');
  await wait(2500);
  eq((await A.b.m.readConversation(B.agent)).canWrite, 'key-changed');
  eq((await texts(A, B)).at(-1), 'you there? (waiting)');
  await A.b.m.keepWriting(B.agent);
  await nothingWaiting(A, B);
  eq((await texts(A, B)).includes('key-changed'), true);
  eq((await texts(A, B)).includes('unreadable'), false, 'old messages still open for A');
  await fresh.m.accept(A.agent);
  await until(async () => (await texts({ b: fresh }, A)).includes('you there?'), 'new B reads');
  await fresh.m.send(A.agent, 'new phone');
  await nothingWaiting({ b: fresh }, A);
  await until(async () => (await texts(A, B)).includes('new phone'), 'A reads');
  B.b = fresh;
});

await ok('decline shows nothing again and writes only the own card', async () => {
  const E = await person('Eve', 'http://localhost:2613');
  await A.b.community.letIn(com, E.agent);
  await E.b.community.joinCommunity({ contractId: com, host: { server: A.node, agent: A.agent }, serverUrl: E.node, profile: E.profile, edition: 2 });
  const t = await E.b.m.turnOn(); await t.finish({ copy: false });
  await E.b.m.sendRequest(C.agent, 'hi Cyn');
  await until(async () => (await C.b.m.listRequests()).length === 1, 'shows');
  const before = C.b.P.log.filter((l) => l[0] !== 'read').length;
  await C.b.m.decline(E.agent);
  eq(C.b.P.log.filter((l) => l[0] !== 'read').slice(before).map((l) => l[2]), ['put_notes']);
  eq((await C.b.m.listRequests()).length, 0);
  eq(await E.b.m.canWriteTo(C.agent), 'waiting');
});

await ok('both write first, the higher one\'s intro late', async () => {
  const two = [];
  for (const name of ['Fay', 'Gil']) {
    const p = await person(name, 'http://localhost:2612');
    await A.b.community.letIn(com, p.agent);
    await p.b.community.joinCommunity({ contractId: com, host: { server: A.node, agent: A.agent }, serverUrl: p.node, profile: p.profile, edition: 2 });
    const t = await p.b.m.turnOn(); await t.finish({ copy: false });
    two.push(p);
  }
  await raced(...byAddress(...two), 'high');
});

await ok('turn off', async () => {
  await C.b.m.turnOff();
  eq(await C.b.m.status(), 'off');
  eq(await A.b.m.canWriteTo(C.agent), 'not-on');
});

await done();
