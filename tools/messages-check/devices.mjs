// One device at a time, the copy, and what goes wrong between storing and sending. Run: node devices.mjs
import { browser, member, ok, eq, wait, until, texts, nothingWaiting, done } from './lib.mjs';

const hex = (b) => '0x' + Buffer.from(b).toString('hex');
const low = (s) => s.toLowerCase();
const [N1, N2, N3] = ['http://localhost:2611', 'http://localhost:2612', 'http://localhost:2613'];
const state = (p) => p.b.store.loadState(p.agent);
const change = (p, fn) => p.b.store.updateState(p.agent, fn);
const kinds = async (x, peer) => (await x.b.m.readConversation(peer.agent)).lines.map((l) => (l.kind === 'message' ? l.text : l.kind === 'elsewhere' ? `elsewhere:${l.from}` : l.kind));
const talk = async (asker, accepter, words) => {
  await asker.b.m.sendRequest(accepter.agent, words);
  await until(async () => (await accepter.b.m.listRequests()).some((r) => r.from === asker.agent), `${words} shows`, 45000);
  await accepter.b.m.accept(asker.agent);
  await until(async () => (await asker.b.m.listConversations()).some((c) => c.peer === accepter.agent), `${words} joins`);
};
const say = async (from, to, words) => {
  await from.b.m.send(to.agent, words);
  await nothingWaiting(from, to);
  await until(async () => (await texts(to, from)).includes(words), `${words} read`);
};
const sealedOf = async (p) => (await state(p)).outbox[0]?.sealed;

let p, q;
await ok('two people talk; words are in the store, sessions are not in the copy', async () => {
  [p, q] = [await member('Pia', N1), await member('Quy', N2, true)];
  await talk(p, q, 'first');
  await say(q, p, 'second');
  await say(p, q, 'third');
  eq(await kinds(q, p), ['first', 'second', 'third']);
  await q.b.m.listConversations();
  const s = await state(q);
  eq([!!s.copy.contract, s.copy.index > 0, s.copy.cursor], [true, true, s.rows]);
  eq((await q.b.m.deviceNotice()).copy, 'on');
  eq((await p.b.m.deviceNotice()).copy, 'none');
  const chunks = await q.b.ibc.read(s.copy.contract, 'get_chunks', { from: 0, limit: 10 });
  const all = chunks.map((c, i) => Buffer.from(q.b.crypto.openChunk(Buffer.from(s.root.slice(2), 'hex'), s.copy.contract, i, c)).toString()).join('');
  eq([all.includes('first'), all.includes('second'), all.includes('third')], [true, true, true]);
  eq([all.includes('pickle'), all.includes(s.device.identity.slice(2, 20)), /key|session/i.test(all)], [false, false, false]);
});

await ok('3 cut off between storing and sending: the same body goes, once', async () => {
  p.b.P.fault = (m) => (m === 'send' ? 'lost' : null);
  await p.b.m.send(q.agent, 'cut off');
  await until(async () => !!(await sealedOf(p)), 'sealed');
  await wait(800);
  const before = await sealedOf(p);
  p.b.P.fault = null;
  let sent = null;
  p.b.P.fault = (m) => { if (m === 'send') sent ??= state(p); return null; };
  await p.b.m.retry(q.agent);
  await nothingWaiting(p, q);
  p.b.P.fault = null;
  eq((await sent).outbox[0].sealed, before, 'body');
  await until(async () => (await texts(q, p)).includes('cut off'), 'read');
  eq((await texts(q, p)).filter((t) => t === 'cut off').length, 1);
});

await ok('3 the same after the outer key moved on', async () => {
  p.b.P.fault = (m) => (m === 'send' ? 'lost' : null);
  await p.b.m.send(q.agent, 'over the epoch');
  await until(async () => !!(await sealedOf(p)), 'sealed');
  await wait(800);
  const before = await sealedOf(p);
  const k = q.b.crypto;
  const s = await state(q);
  const [thread, { contract }] = Object.entries(s.threads)[0];
  const mine = await k.personKeys(Buffer.from(s.root.slice(2), 'hex'));
  const n = Number((await q.ibc.read(contract, 'get_state'))[3]) + 1;
  const made = await k.createEpoch({ thread, me: q.agent, peer: p.agent }, n, mine, k.parseKeyRecord((await q.b.card.readCard(p.agent)).keyRecord));
  await q.ibc.write(contract, 'new_epoch', { n, record: k.encodeEpoch(made.record) });
  await wait(800);
  let sent = null;
  p.b.P.fault = (m) => { if (m === 'send') sent ??= state(p); return null; };
  await p.b.m.retry(q.agent);
  await nothingWaiting(p, q);
  p.b.P.fault = null;
  eq((await sent).outbox[0].sealed, before, 'body');
  await until(async () => (await texts(q, p)).includes('over the epoch'), 'read');
});

await ok('3 landed without being heard of: known by its body, one line on both sides', async () => {
  let once = true;
  p.b.P.fault = (m) => (m === 'send' && once ? ((once = false), 'timeout-after') : null);
  await p.b.m.send(q.agent, 'heard late');
  await nothingWaiting(p, q);
  p.b.P.fault = null;
  await until(async () => (await texts(q, p)).includes('heard late'), 'read');
  eq([(await texts(p, q)).filter((t) => t === 'heard late').length, (await texts(q, p)).filter((t) => t === 'heard late').length], [1, 1]);
});

await ok('4 browser data put back to an older copy: a new session, and all is read', async () => {
  const old = p.b.store.snapshot(p.agent);
  await say(p, q, 'after the copy');
  const sessions = (await state(p)).peers[low(q.agent)].sessions.length;
  p.b.store.putBack(p.agent, old);
  await say(p, q, 'from the older one');
  const held = (await state(p)).peers[low(q.agent)].sessions;
  eq([held.length, held.filter((x) => x.behind).length], [sessions + 1, sessions]);
  eq((await kinds(p, q)).slice(-2), ['elsewhere:me', 'from the older one']);
  await say(q, p, 'still here');
  await say(p, q, 'good');
});

await ok('4 put back to before the conversation was known: no key is used twice', async () => {
  const [r, s] = [await member('Ros', N1), await member('Sol', N2)];
  await r.b.m.sendRequest(s.agent, 'the request');
  const old = r.b.store.snapshot(r.agent);
  await until(async () => (await s.b.m.listRequests()).length === 1, 'shows', 45000);
  await s.b.m.accept(r.agent);
  await until(async () => (await r.b.m.listConversations()).length === 1, 'joins');
  await say(r, s, 'two');
  await say(r, s, 'three');
  r.b.store.putBack(r.agent, old);
  const again = { ...r, b: await browser(r) };
  again.b.store.putBack(r.agent, old);
  await until(async () => (await again.b.m.listConversations()).length === 1, 'found again');
  await say(again, s, 'four');
  eq(await texts(s, r), ['the request', 'two', 'three', 'four']);
});

await ok('a message deleted while it was on its way is still shown as sent', async () => {
  const hold = {};
  hold.wait = new Promise((r) => { hold.go = r; });
  p.b.P.fault = (m) => (m === 'send' ? hold.wait : null);
  const sending = p.b.m.send(q.agent, 'too late');
  await until(async () => !!(await sealedOf(p)), 'sealed');
  const [{ id }] = (await state(p)).outbox;
  await p.b.m.dropWaiting(q.agent, id);
  hold.go();
  p.b.P.fault = null;
  await sending;
  await until(async () => (await texts(q, p)).includes('too late'), 'read');
  await until(async () => (await texts(p, q)).includes('too late'), 'kept');
});

await ok('5 two tabs take in the same message: one row, and the session goes on', async () => {
  // The same store behind two engines.
  const tab = { ...q, b: await browser(q) };
  const send = p.b.m.send(q.agent, 'both tabs');
  await send; await nothingWaiting(p, q);
  tab.b.store.putBack(q.agent, q.b.store.snapshot(q.agent));
  await Promise.all([q.b.m.readConversation(p.agent), q.b.m.listConversations(), q.b.m.readConversation(p.agent)]);
  eq((await texts(q, p)).filter((t) => t === 'both tabs').length, 1);
  await say(p, q, 'and on');
});

let q2;
await ok('12 a new phone, with a copy: the words are back, no session is; 6 the other side is told', async () => {
  await q.b.m.listConversations();
  const before = await texts(q, p);
  const sessions = (await state(q)).peers[low(p.agent)].sessions.length;
  if (!sessions) throw new Error('no session to compare');
  q2 = { ...q, b: await browser(q) };
  await q2.b.m.openWithCode(q.code);
  eq((await state(q2)).peers[low(p.agent)]?.sessions ?? [], []);
  const notice = await q2.b.m.deviceNotice();
  eq([notice.copy, notice.alarm, notice.restored.whole, Math.abs(Date.now() - notice.restored.until) < 600_000], ['on', false, true, true]);
  eq(await texts(q2, p), before);
  await say(p, q2, 'to the new phone');
  eq((await kinds(p, q)).filter((x) => x === 'device-changed').length, 1);
  await say(q2, p, 'from the new phone');
  eq((await kinds(p, q)).filter((x) => x === 'device-changed').length, 1);
});

await ok('7 the old phone says so, reads and sends nothing, and can take over with what the copy has', async () => {
  eq(await q.b.m.status(), 'elsewhere');
  const { elsewhereSince } = await q.b.m.deviceNotice();
  eq(Math.abs(Date.now() - elsewhereSince) < 300_000, true, 'since');
  let refused; await q.b.m.send(p.agent, 'from the old one').catch((e) => { refused = e.code; });
  eq([refused, (await state(q)).outbox.length], ['refused', 0]);
  await q2.b.m.listConversations();
  await q.b.m.openHere();
  eq([await q.b.m.status(), await q2.b.m.status()], ['on', 'elsewhere']);
  const shown = await kinds(q, p);
  eq(shown.slice(-2), ['to the new phone', 'from the new phone'], shown.join());
  const { copy, rows } = await state(q);
  eq(copy.cursor, rows, 'nothing goes to the copy twice');
  await say(p, q, 'back on the old one');
  await say(q, p, 'yes, here');
  eq((await q.b.m.deviceNotice()).alarm, false);
});

/** Someone with the code who writes to the card without the app. */
async function thief(owner, identity, fallback) {
  const { inner, crypto } = owner.b;
  const mine = await crypto.personKeys(crypto.parseRecoveryCode(owner.code));
  const card = await owner.b.card.myCard();
  const next = Number((await owner.ibc.read(card.id, 'get_device'))[0]) + 1;
  await owner.ibc.write(card.id, 'set_device', { next, deviceRecord: hex(inner.deviceRecord(owner.agent, next, identity, fallback, mine)) });
}
const bytes = (h) => Buffer.from(h.slice(2), 'hex');

await ok('7 a thief takes over and puts the owner\'s record back: the owner is told', async () => {
  const { device } = await state(q);
  const other = q2.b.store.snapshot(q.agent)[0].device;
  await thief(q, bytes(other.identity), bytes(other.fallback));
  eq(await q.b.m.status(), 'elsewhere');
  await thief(q, bytes(device.identity), bytes(device.fallback));
  await q.b.m.listConversations();
  eq([await q.b.m.status(), (await q.b.m.deviceNotice()).alarm], ['on', true]);
  await q.b.m.dismissNotices();
  await q.b.m.listConversations();
  eq((await q.b.m.deviceNotice()).alarm, false, 'it was them');
  await say(p, q, 'after the thief');
});

await ok('7 the card shows this phone, but messages come for another: the owner is told', async () => {
  const other = q2.b.store.snapshot(q.agent)[0].device;
  const { inner, crypto } = q.b;
  const mine = await crypto.personKeys(crypto.parseRecoveryCode(q.code));
  // Their node showed Pia another record, and shows the owner the right one.
  await change(p, (d) => { d.peers[low(q.agent)].record = hex(inner.deviceRecord(q.agent, 99, bytes(other.identity), bytes(other.fallback), mine)); });
  await change(q, (d) => { d.device.since -= 3_600_000; });
  await p.b.m.send(q.agent, 'to the wrong phone');
  await nothingWaiting(p, q);
  await q.b.m.listConversations();
  eq([(await kinds(q, p)).at(-1), (await q.b.m.deviceNotice()).alarm], ['elsewhere:them', true]);
});

await ok('8 a new fallback key each week, only after everything was read, and a failed write is made good', async () => {
  const [r, s] = [await member('Rui', N1), await member('Sia', N3)];
  await talk(r, s, 'hello');
  const version = async () => (await state(s)).device.version;
  const age = () => change(s, (d) => { d.device.madeAt -= 8 * 86_400_000; });
  const v = await version();
  await s.b.m.listConversations();
  eq(await version(), v, 'not yet a week');
  await age();
  // Something could not be read: no new key.
  await r.b.m.send(s.agent, 'waiting to be read'); await nothingWaiting(r, s);
  s.b.P.forge = (m, x) => { if (m === 'get_messages') throw new Error('timed out'); return x; };
  await s.b.m.listConversations().catch(() => {});
  eq(await version(), v, 'not before all was read');
  s.b.P.forge = null;
  s.b.P.fault = (m) => (m === 'set_device' ? 'lost' : null);
  await s.b.m.listConversations();
  const held = (await state(s)).device;
  eq([held.version, held.pending], [v + 1, true]);
  await age();
  await s.b.m.listConversations();
  eq((await state(s)).device.fallback, held.fallback, 'no second one while the first is not on the card');
  await change(s, (d) => { d.device.madeAt = Date.now(); });
  s.b.P.fault = null;
  await s.b.m.listConversations();
  const after = (await state(s)).device;
  eq([after.version, after.pending, after.fallback, (await s.b.m.deviceNotice()).alarm], [v + 1, false, held.fallback, false]);
  await say(r, s, 'after the new key');
  eq((await kinds(r, s)).includes('device-changed'), false);
});

await ok('11 a request left before the phone changed is made again for the new one', async () => {
  const [t, u] = [await member('Tao', N1), await member('Ula', N2)];
  await t.b.m.sendRequest(u.agent, 'may I?');
  const u2 = { ...u, b: await browser(u) };
  await u2.b.m.openWithCode(u.code);
  eq((await u2.b.m.listRequests()).length, 0, 'sealed for the old phone');
  const again = { ...t, b: await browser(t) };
  again.b.store.putBack(t.agent, t.b.store.snapshot(t.agent));
  await again.b.m.listConversations();
  await until(async () => (await u2.b.m.listRequests()).some((r) => r.text === 'may I?'), 'shows', 20000);
  await u2.b.m.accept(t.agent);
  await until(async () => (await again.b.m.listConversations()).length === 1, 'joins');
  eq([await kinds(u2, t), await kinds(again, u2)], [['may I?'], ['may I?', 'device-changed']]);
  await say(u2, again, 'yes you may');
});

await ok('11 the form accepted may be an earlier one than the last made', async () => {
  const [t, u] = [await member('Tom9', N1), await member('Una9', N2)];
  await t.b.m.sendRequest(u.agent, 'early form');
  await until(async () => (await u.b.m.listRequests()).length === 1, 'shows');
  // Made again on this side, not delivered; the other accepts what is in the inbox.
  await change(t, (d) => { d.requests[low(u.agent)].toVersion -= 5; });
  const again = { ...t, b: await browser(t) };
  again.b.store.putBack(t.agent, t.b.store.snapshot(t.agent));
  again.b.P.fault = (m) => (m === 'introduce' ? 'lost' : null);
  await again.b.m.listConversations();
  await until(async () => (await state(again)).requests[low(u.agent)]?.before.length === 1, 'made again');
  await u.b.m.accept(t.agent);
  await until(async () => (await again.b.m.listConversations()).length === 1, 'joins');
  eq([await kinds(u, t), await kinds(again, u)], [['early form'], ['early form']]);
  await say(u, again, 'fine');
});

await ok('12 no copy: the code opens nothing sent before, and what comes after', async () => {
  const [v, w] = [await member('Val', N1), await member('Wim', N3)];
  await talk(v, w, 'old one');
  await say(w, v, 'old answer');
  const w2 = { ...w, b: await browser(w) };
  await w2.b.m.openWithCode(w.code);
  eq([(await w2.b.m.deviceNotice()).copy, (await w2.b.m.deviceNotice()).restored], ['none', null]);
  eq(await kinds(w2, v), ['elsewhere:both']);
  eq((await w2.b.m.listConversations()).map((c) => c.unread), [0]);
  await say(v, w2, 'new one');
  eq(await kinds(w2, v), ['elsewhere:both', 'new one']);
});

await ok('12 a copy with a chunk missing or moved: what is before it, and it is said', async () => {
  const x = await member('Xiu', N1, true);
  const y = await member('Yan', N2);
  await talk(x, y, 'one');
  await x.b.m.listConversations();
  for (const words of ['two', 'three', 'four']) { await say(y, x, words); await x.b.m.listConversations(); }
  const { copy } = await state(x);
  if (copy.index < 3) throw new Error(`only ${copy.index} chunks`);
  // What the node would answer if its list were this one, whatever part is asked for.
  const all = await x.b.ibc.read(copy.contract, 'get_chunks', { from: 0, limit: 10 });
  const forge = (fn) => (m, value, { from, limit }) => (m === 'get_chunks' ? fn(all).slice(from, from + limit) : value);
  for (const [name, fn] of [['missing', (c) => [c[0], ...c.slice(2)]], ['moved', (c) => [c[0], c[2], c[1], ...c.slice(3)]]]) {
    const b = await browser(x);
    b.P.forge = forge(fn);
    await b.m.openWithCode(x.code);
    b.P.forge = null;
    const { restored } = await b.m.deviceNotice();
    const lines = await texts({ b }, y);
    eq([restored.whole, lines.includes('one'), lines.includes('four')], [false, true, false], name);
  }
});

await ok('the copy: stopped it takes nothing more, started again it takes what was missed', async () => {
  const [g, h] = [await member('Gia', N1), await member('Hoa', N2)];
  await talk(g, h, 'without');
  await g.b.m.setCopy(true);
  const { copy } = await state(g);
  await g.b.m.setCopy(false);
  await say(h, g, 'while stopped');
  await g.b.m.listConversations();
  eq(Number((await g.ibc.read(copy.contract, 'get_state'))[1]), copy.index);
  await g.b.m.setCopy(true);
  const g2 = { ...g, b: await browser(g) };
  await g2.b.m.openWithCode(g.code);
  eq(await texts(g2, h), ['without', 'while stopped']);
});

await ok('turned off, and on again without a copy: nothing more goes there', async () => {
  const [g, h] = [await member('Gus', N1, true), await member('Hal', N2)];
  await talk(g, h, 'copied');
  await g.b.m.listConversations();
  const { copy } = await state(g);
  await g.b.m.turnOff();
  await (await g.b.m.turnOn()).finish({ copy: false });
  eq((await g.b.m.deviceNotice()).copy, 'stopped');
  await say(h, g, 'not copied');
  await g.b.m.listConversations();
  eq((await g.ibc.read(copy.contract, 'get_state')).slice(1).map(Number), [copy.index, 0]);
});

await ok('9 a broken store of this device: nothing is passed over, and it is said', async () => {
  const [m, n] = [await member('Mai', N1), await member('Noa', N2)];
  await talk(m, n, 'hi');
  await say(n, m, 'hi you');
  const whole = (await state(n)).peers;
  await m.b.m.send(n.agent, 'not lost'); await nothingWaiting(m, n);
  await change(n, (d) => { d.peers[low(m.agent)].sessions.forEach((x) => { x.pickle = '{}'; }); });
  const view = await n.b.m.readConversation(m.agent);
  if (!view.stuck) throw new Error('not said');
  eq(view.lines.at(-1).reason, 'not-yet');
  await change(n, (d) => { d.peers = whole; });
  const after = await n.b.m.readConversation(m.agent);
  eq([after.stuck, after.lines.at(-1).text], [false, 'not lost']);
});

await done();
