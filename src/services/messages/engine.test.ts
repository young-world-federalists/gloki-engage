// The real engine, one copy per browser, over contracts kept in memory
// (tools/messages-check/memory.mjs): what it does while a node is away, and
// with a key that is not the one of before.
import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';

/* eslint-disable @typescript-eslint/no-explicit-any -- the harness is plain JavaScript */
const harness: any = await import(new URL('../../../tools/messages-check/memory.mjs', import.meta.url).href);
const { net, community, browser, closeAll } = harness;
after(closeAll);
afterEach(() => {
  net.down.clear();
  net.unread.clear();
  net.fail = null;
  net.after = null;
  net.before = null;
  net.slow = null;
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let people = 0;
/** Two people of one community; the second one's address is the higher. */
function pair(): [string, string, string] {
  const id = String(++people).padStart(2, '0');
  const [a, b] = [`0x11${id.repeat(19)}`, `0x99${id.repeat(19)}`];
  const com = `community ${id}`;
  community(com, [a, b]);
  return [a, b, com];
}
const turnOn = async (b: any, copy = false): Promise<string> => {
  const step = await b.m.turnOn();
  await step.finish({ copy });
  return step.code;
};
/** `a` asked and `b` accepted, so `b`'s node keeps the conversation. */
async function talk(a: any, b: any): Promise<void> {
  await a.m.sendRequest(b.me, 'hello');
  await b.m.listRequests();
  await b.m.accept(a.me);
  await a.m.listConversations();
  await a.m.send(b.me, 'one');
  await wait(50);
  await b.m.listConversations();
  await b.m.send(a.me, 'two');
  await wait(50);
  await a.m.listConversations();
}
const linesOf = (view: any): string[] => view.lines.map((l: any) => (l.kind === 'message' ? l.text + (l.delivery === 'sent' ? '' : ` (${l.delivery})`) : l.kind));
const lines = async (b: any, peer: string): Promise<string[]> => linesOf(await b.m.readConversation(peer));
const kept = async (b: any, words: string, peer: string) => {
  const step = await b.m.listRequests();
  assert.deepEqual(step.map((r: any) => [r.from, r.reopened]), [[peer, true]], words);
};

test('MSG-01 turned off, then on in another browser: the conversation the other person keeps comes back', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  await a.m.turnOff();
  const a2 = await browser(ada);
  assert.equal(await a2.m.status(), 'off');
  await turnOn(a2);
  await kept(a2, 'to accept again', ben);
  await a2.m.accept(ben);
  // A changed key still waits for the other person's word.
  assert.equal((await b.m.readConversation(ada)).canWrite, 'key-changed');
  await b.m.send(ada, 'are you there?');
  await wait(50);
  assert.ok(!(await lines(a2, ben)).includes('are you there?'));
  await b.m.keepWriting(ada);
  await wait(50);
  assert.equal((await lines(a2, ben)).at(-1), 'are you there?');
  await a2.m.send(ben, 'yes');
  await wait(50);
  assert.ok((await lines(b, ada)).includes('yes'));
});

test('MSG-01 on again in the browser that holds the key: the same key, nothing set aside', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  const code = await turnOn(a); await turnOn(b);
  await talk(a, b);
  await a.m.turnOff();
  assert.equal(await turnOn(a), code);
  assert.deepEqual(await a.m.listRequests(), []);
  assert.deepEqual(await lines(a, ben), ['hello', 'one', 'two']);
});

for (const how of ['the same browser', 'another browser with the new code']) {
  test(`MSG-02 starting again while a contact's server is away; its conversation comes back in ${how}`, async () => {
    const [ada, ben] = pair();
    const [a, b] = [await browser(ada), await browser(ben)];
    await turnOn(a); await turnOn(b);
    await talk(a, b);
    let a2 = await browser(ada);
    net.down.add(ben);
    const step = await a2.m.startAgain();
    await step.finish({ copy: false });
    assert.equal(await a2.m.status(), 'on');
    assert.deepEqual([await a2.m.listRequests(), await a2.m.listConversations()], [[], []]);
    if (how !== 'the same browser') {
      a2 = await browser(ada);
      await a2.m.openWithCode(step.code);
    }
    net.down.clear();
    await kept(a2, 'set aside once it can be read', ben);
    assert.deepEqual(await a2.m.listConversations(), [], 'never open by itself');
    await a2.m.accept(ben);
    assert.deepEqual((await a2.m.listConversations()).map((c: any) => c.peer), [ben]);
    await b.m.keepWriting(ada);
    await b.m.send(ada, 'found you');
    await wait(50);
    assert.equal((await lines(a2, ben)).at(-1), 'found you');
  });
}

test('MSG-04, MSG-09 the server that keeps the conversation is away: what is here shows, with what waits', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  net.down.add(ben);
  await a.m.send(ben, 'while away');
  await wait(50);
  const view = await a.m.readConversation(ben);
  assert.deepEqual(linesOf(view), ['hello', 'one', 'two', 'while away (waiting)']);
  assert.deepEqual([view.canWrite, view.stuck, view.hostAway, view.hasEarlier], ['yes', true, true, false]);
  // A new session, with nothing in memory.
  const later = await browser(ada);
  const held = a.store.snapshot(ada);
  held[0].outbox = [];
  later.store.putBack(ada, held);
  const [row] = await later.m.listConversations();
  assert.ok(Math.abs(row.lastAt - Date.now()) < 60_000, `lastAt ${row.lastAt}`);
  assert.deepEqual(await lines(later, ben), ['hello', 'one', 'two']);
  net.down.clear();
  await a.m.retry(ben);
  const back = await a.m.readConversation(ben);
  assert.deepEqual([linesOf(back), back.stuck, back.hostAway], [['hello', 'one', 'two', 'while away'], false, undefined]);
  assert.equal((await lines(b, ada)).filter((l) => l === 'while away').length, 1);
});

test('MSG-04 the reader is offline: the same; another refusal than silence is still thrown', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  a.at.offline = true;
  await a.m.send(ben, 'on a train');
  await wait(50);
  const view = await a.m.readConversation(ben);
  assert.deepEqual([linesOf(view), view.hostAway, view.canWrite], [['hello', 'one', 'two', 'on a train (waiting)'], true, 'yes']);
  a.at.offline = false;
  net.fail = (_me: string, method: string) => { if (method === 'get_messages') throw Object.assign(new Error('broken'), { code: 'refused' }); };
  await assert.rejects(a.m.readConversation(ben), /broken/);
});

test('MSG-06 opened with a new code: the copy of the key before is let go', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b, true);
  await talk(a, b);
  await b.m.listConversations();
  const copies = () => [...net.contracts.values()].filter((c: any) => c.name === 'Backup' && c.owner === ben).map((c: any) => c.api.s.chunks.length);
  assert.equal((await b.m.deviceNotice()).copy, 'on');
  const before = copies();
  const step = await (await browser(ben)).m.startAgain();
  await step.finish({ copy: false });
  await b.m.openWithCode(step.code);
  assert.equal((await b.m.deviceNotice()).copy, 'none');
  await b.m.accept(ada);
  await a.m.keepWriting(ben);
  await a.m.send(ben, 'after');
  await wait(50);
  await b.m.listConversations();
  assert.ok((await lines(b, ada)).includes('after'));
  assert.deepEqual(copies(), before);
  // Chosen now, it is a copy under the new key, and holds what this browser had.
  await b.m.setCopy(true);
  const b3 = await browser(ben);
  await b3.m.openWithCode(step.code);
  assert.deepEqual([(await b3.m.deviceNotice()).copy, (await lines(b3, ada)).includes('after')], ['on', true]);
});

test('MSG-08 unblocking while their server is away fails, and what they sent meanwhile stays hidden', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  await a.m.block(ben);
  await b.m.send(ada, 'sent while blocked');
  await wait(50);
  net.down.add(ben);
  await assert.rejects(a.m.unblock(ben), { code: 'unreachable' });
  assert.deepEqual(await a.m.listBlocked(), [ben]);
  net.down.clear();
  await a.m.unblock(ben);
  assert.deepEqual([await a.m.listBlocked(), await lines(a, ben)], [[], ['hello', 'one', 'two']]);
  await b.m.send(ada, 'after that');
  await wait(50);
  assert.equal((await lines(a, ben)).at(-1), 'after that');
});

test('NET-11 a community that cannot be read is not "no community", and nobody is "not found"', async () => {
  const [ada, ben, com] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await b.m.sendRequest(ada, 'may I?');
  net.unread.add(com);
  await assert.rejects(a.card.findPointer(ben), { code: 'unreachable' });
  await assert.rejects(a.card.readCard(ben), { code: 'unreachable' });
  assert.equal(await a.m.canWriteTo(ben), 'unreachable');
  assert.deepEqual(await a.m.listRequests(), []);
  await assert.rejects(a.m.accept(ben), { code: 'unreachable' });
  net.unread.clear();
  // At once, not from what was kept.
  assert.equal(await a.m.canWriteTo(ben), 'they-asked');
  assert.equal(await a.card.findPointer(`0x${'77'.repeat(20)}`), null);
  assert.equal(await a.m.canWriteTo(`0x${'77'.repeat(20)}`), 'no-shared-community');
});

test('NET-11 a community that does not answer changes nothing in an open conversation', async () => {
  const [ada, ben, com] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  net.unread.add(com);
  const later = await browser(ben);
  later.store.putBack(ben, b.store.snapshot(ben));
  const view = await later.m.readConversation(ada);
  assert.deepEqual([linesOf(view), view.canWrite], [['hello', 'one', 'two'], 'yes']);
});

test('NET-12 the connection is back: the screens look again, and what waited goes', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  let looks = 0;
  const off = a.m.onChange(() => { looks++; void a.m.listConversations().catch(() => undefined); });
  a.at.offline = true;
  await a.m.send(ben, 'on a train');
  await b.m.send(ada, 'meanwhile');
  await wait(700);
  assert.equal((await a.store.loadState(ada)).outbox.length, 1);
  a.at.offline = false;
  const before = looks;
  for (const status of ['reconnecting', 'open']) a.at.onStatus.forEach((l: any) => l(status));
  await wait(700);
  assert.ok(looks > before);
  assert.equal((await a.store.loadState(ada)).outbox.length, 0);
  assert.ok((await lines(b, ada)).includes('on a train'));
  assert.ok((await lines(a, ben)).includes('meanwhile'));
  // With no screen that shows messages, no node is called.
  off();
  await a.store.updateState(ada, (d: any) => { d.outbox.push({ id: 'x', peer: ben, text: 'no screen', at: Date.now() }); });
  for (const status of ['reconnecting', 'open']) a.at.onStatus.forEach((l: any) => l(status));
  await wait(700);
  assert.equal((await a.store.loadState(ada)).outbox.length, 1);
});

test('MSG-12 a page that could not be saved is as it was, whichever step failed', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  for (const step of ['set_profile', 'set_page']) {
    net.fail = (_me: string, method: string) => { if (method === step) throw Object.assign(new Error('timed out'), { code: 'unreachable' }); };
    await assert.rejects(a.card.savePage('about me', []));
    net.fail = null;
    // The link is healed once a session: what it leads to shows nothing.
    await a.card.myCard();
    assert.equal((await b.card.readCard(ada))?.about ?? '', '', step);
  }
  await a.card.savePage('about me', []);
  assert.equal((await b.card.readCard(ada)).about, 'about me');
});

// ─── The test round of 31 December 2026 ─────────────────────────────────────

const timedOut = () => Object.assign(new Error('timed out'), { code: 'unreachable' });
/** The next `method` of `me` fails: `before` it is done, or `after`, when only the answer is lost. */
function failOnce(me: string, method: string, when: 'before' | 'after'): void {
  let done = false;
  net[when === 'before' ? 'fail' : 'after'] = (who: string, m: string) => {
    if (done || who !== me || m !== method) return;
    done = true;
    throw timedOut();
  };
}
const held = (name: string, owner: string): any[] => [...net.contracts.values()].filter((c: any) => c.name === name && c.owner === owner);
const idsOf = (name: string, owner: string): string[] => [...net.contracts].filter(([, c]: any) => c.name === name && c.owner === owner).map(([id]: any) => id);
/** What someone with an app of their own can write. */
function raw(who: string, id: string, method: string, values: unknown): void {
  const { held: has } = net.people.get(who);
  if (!has.has(id)) has.set(id, 'guest');
  net.call(who, id, method, values);
  net.tell(id);
}
const address = (thread: string, contract: string) => ({ data: `0x02${thread.slice(2)}${contract.slice(2)}` });

test('a part of the copy that landed though its answer was lost: a new phone opens the copy', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  const code = await turnOn(a, true); await turnOn(b);
  failOnce(ada, 'add', 'after');
  await talk(a, b);
  await a.m.listConversations();
  net.after = null;
  const phone = await browser(ada);
  await phone.m.openWithCode(code);
  assert.deepEqual(await lines(phone, ben), ['hello', 'one', 'two']);
});

test('the copy cannot be read just then: messages open all the same, and it is read at the next look', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  const code = await turnOn(a, true); await turnOn(b);
  await talk(a, b);
  await a.m.listConversations();
  const phone = await browser(ada);
  net.fail = (who: string, m: string) => { if (who === ada && m === 'get_chunks') throw timedOut(); };
  await phone.m.openWithCode(code);
  assert.equal(await phone.m.status(), 'on');
  assert.equal((await phone.m.deviceNotice()).copyWaits, true);
  net.fail = null;
  await phone.m.listConversations();
  assert.deepEqual([await lines(phone, ben), (await phone.m.deviceNotice()).copyWaits], [['hello', 'one', 'two'], false]);
});

test('a copy that could not be started is started at a later look, and the page says so until then', async () => {
  const [ada] = pair();
  const a = await browser(ada);
  net.fail = (who: string, m: string) => { if (who === ada && m === 'add') throw timedOut(); };
  const deploy = net.deploy;
  net.deploy = (me: string, name: string, args: unknown) => { if (name === 'Backup') throw timedOut(); return deploy(me, name, args); };
  await turnOn(a, true);
  assert.deepEqual([await a.m.status(), (await a.m.deviceNotice()).copyWaits], ['on', true]);
  net.deploy = deploy;
  net.fail = null;
  await a.m.listConversations();
  const notice = await a.m.deviceNotice();
  assert.deepEqual([notice.copy, notice.copyWaits], ['on', false]);
});

test('"Stop the copy" whose answer was lost is stopped, and says so', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a, true); await turnOn(b);
  await talk(a, b);
  await a.m.listConversations();
  failOnce(ada, 'set_open', 'after');
  await assert.rejects(a.m.setCopy(false));
  await a.m.listConversations();
  assert.deepEqual([(await a.m.deviceNotice()).copy, held('Backup', ada)[0].api.s.open], ['stopped', false]);
});

test('starting again, cut off before the new key is published: the new code still works here', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  const old = await turnOn(a); await turnOn(b);
  await talk(a, b);
  const step = await a.m.startAgain();
  failOnce(ada, 'set_messages', 'before');
  await assert.rejects(step.finish({ copy: false }));
  assert.equal(await a.m.status(), 'needs-code');
  await a.m.openWithCode(step.code);
  assert.equal(await a.m.status(), 'on');
  await assert.rejects(a.m.openWithCode(old), { code: 'bad-code' });
});

test('starting again keeps whose keys were accepted: one that changed meanwhile still waits', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  await (await b.m.startAgain()).finish({ copy: false });
  await (await a.m.startAgain()).finish({ copy: false });
  await a.m.listRequests();
  await a.m.accept(ben);
  assert.equal(await a.m.canWriteTo(ben), 'key-changed');
});

for (const after of [30, 130, 320, 450]) test(`removed from this device ${after} ms after a message set out: nothing is written back`, async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  net.slow = (who: string) => (who === ada ? wait(60) : null);
  await a.m.send(ben, 'secret words');
  void a.m.listConversations().catch(() => undefined);
  await wait(after);
  await a.m.forgetHere();
  await wait(600);
  const s = await a.store.loadState(ada);
  assert.deepEqual([s.root, s.rows, Object.keys(s.pins), await a.store.rowsAfter(ada, 0, 99)], [null, 0, [], []]);
});

test('both wrote first and the answer to the new conversation was lost: both first messages arrive', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  net.fail = (_who: string, m: string) => { if (m === 'introduce') throw timedOut(); };
  await a.m.sendRequest(ben, 'from ada');
  await b.m.sendRequest(ada, 'from ben');
  net.fail = null;
  failOnce(ada, 'deploy Conversation', 'after');
  for (let i = 0; i < 4; i++) {
    for (const x of [b, a]) {
      await x.m.listConversations();
      await wait(100);
    }
  }
  assert.deepEqual([(await lines(a, ben)).sort(), (await lines(b, ada)).sort()], [['from ada', 'from ben'], ['from ada', 'from ben']]);
  assert.equal(await a.m.sentRequest(ben), null);
});

test('a silent server holds up neither a screen nor what goes to others', async () => {
  const [ada, ben] = pair();
  const cat = `0x99${'33'.repeat(19)}`;
  community('ada, ben and cat', [ada, ben, cat]);
  const [a, b, c] = [await browser(ada), await browser(ben), await browser(cat)];
  for (const x of [a, b, c]) await turnOn(x);
  await talk(a, b);
  await talk(a, c);
  let quiet = true;
  net.slow = async (who: string, owner: string) => {
    if (who !== ada || owner !== ben) return;
    // Never past the test's own end.
    for (let i = 0; quiet && i < 300; i++) await wait(20);
    throw timedOut();
  };
  await a.m.send(ben, 'waits');
  // What this browser holds shows at once, the new words with it.
  assert.deepEqual(linesOf(await a.m.peekConversation(ben)), ['hello', 'one', 'two', 'waits (sending)']);
  assert.deepEqual((await a.m.peekConversations()).map((x: any) => x.peer).sort(), [ben, cat].sort());
  for (const [who, name] of [[ben, 'Ben'], [`0x99${'ee'.repeat(19)}`, 'Someone else']]) await a.m.rememberName(who, name);
  assert.deepEqual(await a.m.knownNames(), { [ben]: 'Ben' });
  await a.m.send(cat, 'goes');
  await wait(100);
  assert.equal((await lines(c, ada)).at(-1), 'goes');
  // Gave up after a wait: left alone for a while, until the person asks.
  await wait(1500);
  quiet = false;
  await wait(100);
  let asked = 0;
  net.slow = (who: string, owner: string) => { if (who === ada && owner === ben) asked++; };
  await a.m.readConversation(ben);
  assert.equal(asked, 0);
  a.m.askAgain(ben);
  await a.m.retry(ben);
  assert.ok(asked > 0);
  assert.equal((await lines(a, ben)).at(-1), 'waits');
});

test('a second contract for the same thread takes nothing away, and does not make the screens look for ever', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  const n = net.n;
  net.n += 5000;
  await talk(a, b);
  net.n = n;
  const [first] = idsOf('Conversation', ben);
  const { s, get_state: state } = net.contracts.get(first).api;
  const thread = state()[2];
  const second = net.deploy(ben, 'Conversation', { peer: ada, thread, epoch1: s.epochs[0], first: s.messages[0].envelope });
  assert.ok(second < first);
  net.n += 6000;
  raw(ben, idsOf('Inbox', ada)[0], 'introduce', address(thread, second));
  await a.m.listConversations();
  assert.deepEqual(await lines(a, ben), ['hello', 'one', 'two']);
  assert.equal((await a.store.loadState(ada)).threads[thread].contract, first);
  let looks = 0;
  a.m.onChange(() => { looks++; void a.m.listConversations().catch(() => undefined); });
  await wait(400);
  const settled = looks;
  await wait(1200);
  assert.equal(looks, settled);
});

test('someone blocked sees no difference: their new address is answered as anyone else\'s', async () => {
  const joined: boolean[] = [];
  for (const blocked of [false, true]) {
    const [ada, ben] = pair();
    const [a, b] = [await browser(ada), await browser(ben)];
    await turnOn(a); await turnOn(b);
    await talk(a, b);
    if (blocked) await a.m.block(ben);
    const { s } = held('Conversation', ben)[0].api;
    const thread = `0x${'ab'.repeat(32)}`;
    const second = net.deploy(ben, 'Conversation', { peer: ada, thread, epoch1: s.epochs[0], first: s.messages[0].envelope });
    const has = net.people.get(ada).held;
    const set = has.set.bind(has);
    let came = false;
    has.set = (id: string, role: string) => { came ||= id === second; return set(id, role); };
    raw(ben, idsOf('Inbox', ada)[0], 'introduce', address(thread, second));
    await a.m.listConversations();
    await wait(50);
    joined.push(came);
  }
  assert.equal(joined[0], joined[1]);
});

test('a host that claims a million messages is asked for no more than a conversation can hold', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  const { api } = held('Conversation', ben)[0];
  const state = api.get_state;
  const last = api.s.messages.at(-1);
  let pages = 0;
  api.get_state = () => Object.assign([...state()], { 4: 1e12, 6: 1e12 });
  api.get_messages = (_: string, q: any) => {
    pages++;
    return Array.from({ length: q.limit }, (_x, i) => api.s.messages[q.from + i] ?? { ...last, seq: q.from + i });
  };
  net.tell(idsOf('Conversation', ben)[0]);
  await a.m.listConversations();
  assert.ok(pages <= 802, `${pages} pages`);
});

test('the inbox is read again only when something came', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await b.m.sendRequest(ada, 'may I?');
  await a.m.listRequests();
  let reads = 0;
  net.fail = (who: string, m: string) => { if (who === ada && m === 'get_intros') reads++; };
  await a.m.listRequests();
  await a.m.listConversations();
  assert.equal(reads, 0);
});

test('another device used another key while messages were off here: that conversation can be accepted again', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await a.m.turnOff();
  const laptop = await browser(ada);
  await turnOn(laptop);
  await talk(laptop, b);
  await laptop.m.turnOff();
  await turnOn(a);
  await kept(a, 'held, under a key that is not here', ben);
  await a.m.accept(ben);
  await b.m.readConversation(ada);
  await b.m.keepWriting(ada);
  await b.m.send(ada, 'to the phone');
  await wait(50);
  assert.equal((await lines(a, ben)).at(-1), 'to the phone');
});

test('a first message that waits for an answer is listed; one of invisible characters is not sent', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await assert.rejects(a.m.sendRequest(ben, '\u3164\u200b'));
  await a.m.sendRequest(ben, 'hello');
  await wait(50);
  assert.deepEqual((await a.m.listSent()).map((x: any) => [x.to, x.delivered]), [[ben, true]]);
  await b.m.listRequests();
  await b.m.accept(ada);
  await a.m.listConversations();
  assert.deepEqual(await a.m.listSent(), []);
});

test('back on the first phone while the copy cannot be read: it is read at the next look', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  const code = await turnOn(a, true); await turnOn(b);
  await talk(a, b);
  await a.m.listConversations();
  const phone = await browser(ada);
  await phone.m.openWithCode(code);
  await b.m.listConversations();
  await b.m.send(ada, 'read on the other phone');
  await wait(50);
  await phone.m.listConversations();
  net.fail = (who: string, m: string) => { if (who === ada && m === 'get_chunks') throw timedOut(); };
  await a.m.openHere();
  net.fail = null;
  await a.m.listConversations();
  assert.equal((await lines(a, ben)).at(-1), 'read on the other phone');
});

test('a server that answered late once is asked again as soon as it is heard of, or the person sends', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  a.m.onChange(() => void a.m.listConversations().catch(() => undefined));
  const later = await browser(ada);
  later.store.putBack(ada, a.store.snapshot(ada));
  net.slow = async (who: string, owner: string) => { if (who === ada && owner === ben) { await wait(1700); throw timedOut(); } };
  await a.m.canWriteTo(ben);
  net.slow = null;
  await b.m.send(ada, 'three');
  await wait(700);
  assert.equal((await lines(a, ben)).at(-1), 'three');
  net.slow = async (who: string, owner: string) => { if (who === ada && owner === ben) { await wait(1700); throw timedOut(); } };
  await a.m.canWriteTo(ben);
  net.slow = null;
  await a.m.send(ben, 'at once');
  await wait(100);
  assert.equal((await lines(b, ada)).at(-1), 'at once');
});

test('a request that failed after a slow start does not make their server count as away', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  net.before = async (who: string, m: string) => { if (who === ada && m === 'introduce') { await wait(1700); throw timedOut(); } };
  await a.m.sendRequest(ben, 'from ada');
  net.before = null;
  await b.m.sendRequest(ada, 'from ben');
  await a.m.listConversations();
  await b.m.listConversations();
  assert.equal((await b.m.listConversations()).length, 1);
  assert.equal(await b.m.sentRequest(ada), null);
});

test('a first message kept for a server that was away goes by itself, with the page left open', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  a.m.onChange(() => void a.m.listConversations().catch(() => undefined));
  const real = globalThis.setTimeout;
  // Half a minute passes in 0.3 s.
  globalThis.setTimeout = ((f: () => void, ms = 0) => real(f, ms > 20_000 ? ms / 100 : ms)) as typeof setTimeout;
  try {
    const tries: number[] = [];
    net.before = (who: string, m: string) => { if (who === ada && m === 'introduce') { tries.push(Date.now()); throw timedOut(); } };
    await a.m.sendRequest(ben, 'hello');
    // What the send itself set off has passed.
    while (Date.now() - (tries.at(-1) ?? 0) < 550) await wait(20);
    assert.equal((await a.m.sentRequest(ben))?.delivered, false);
    net.before = null;
    await wait(1500);
    assert.equal((await a.m.sentRequest(ben))?.delivered, true);
  } finally {
    globalThis.setTimeout = real;
  }
});

test('a first message to a server that says nothing is kept and shown as waiting within seconds', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  net.before = async (who: string, m: string) => { if (who === ada && m === 'introduce') { await wait(6000); throw timedOut(); } };
  const began = Date.now();
  await a.m.sendRequest(ben, 'hello');
  // Nor does their card come.
  net.slow = async (who: string, owner: string) => { if (who === ada && owner === ben) { await wait(6000); throw timedOut(); } };
  assert.equal(await a.m.canWriteTo(ben), 'waiting');
  assert.equal((await a.m.sentRequest(ben))?.delivered, false);
  assert.ok(Date.now() - began < 9000);
  net.before = null;
  net.slow = null;
});

test('a first message that waits, and a key that changed: a slow answer still brings the warning', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  net.before = (who: string, m: string) => { if (who === ada && m === 'introduce') throw timedOut(); };
  await a.m.sendRequest(ben, 'hello');
  const again = await b.m.startAgain();
  await again.finish({ copy: false });
  let told = 0;
  a.m.onChange(() => { told++; });
  await wait(500);
  told = 0;
  net.slow = async (who: string, owner: string) => { if (who === ada && owner === ben) await wait(2600); };
  assert.equal(await a.m.canWriteTo(ben), 'waiting');
  await wait(1500);
  assert.ok(told > 0);
  assert.equal(await a.m.canWriteTo(ben), 'key-changed');
  net.slow = null;
  net.before = null;
});

test('a second contract with a lower id does not take the place of the first on a new phone', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  const code = await turnOn(a, true); await turnOn(b);
  const n = net.n;
  net.n += 5000;
  await talk(a, b);
  await a.m.listConversations();
  net.n = n;
  const [first] = idsOf('Conversation', ben);
  const { s, get_state: state } = net.contracts.get(first).api;
  const second = net.deploy(ben, 'Conversation', { peer: ada, thread: state()[2], epoch1: s.epochs[0], first: s.messages[0].envelope });
  assert.ok(second < first);
  net.n += 6000;
  raw(ben, idsOf('Inbox', ada)[0], 'introduce', address(state()[2], second));
  const phone = await browser(ada);
  await phone.m.openWithCode(code);
  await phone.m.listConversations();
  assert.deepEqual((await lines(phone, ben)).filter((l) => l !== 'elsewhere'), ['hello', 'one', 'two']);
  // And where the older app had joined both.
  net.people.get(ada).held = new Map([[second, 'guest'], ...net.people.get(ada).held]);
  const third = await browser(ada);
  await third.m.openWithCode(code);
  assert.deepEqual((await lines(third, ben)).filter((l) => l !== 'elsewhere'), ['hello', 'one', 'two']);
});

test('a server that takes back what was read: the words stay, and it is said', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  await b.m.send(ada, 'a threat');
  await wait(50);
  assert.equal((await lines(a, ben)).at(-1), 'a threat');
  const { api } = held('Conversation', ben)[0];
  api.s.messages.pop();
  api.s.counts[ben.toLowerCase()]--;
  net.tell(idsOf('Conversation', ben)[0]);
  const view = await a.m.readConversation(ben);
  assert.deepEqual([linesOf(view).at(-1), view.taken], ['a threat', true]);
});

test('someone blocked is asked nothing for the list, and cannot raise the alarm about another device', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  await a.m.block(ben);
  for (let i = 0; i < 60; i++) await b.m.send(ada, `hidden ${i}`);
  await wait(300);
  await a.m.listConversations();
  let back = 0;
  net.fail = (who: string, m: string, v: any) => { if (who === ada && m === 'get_messages' && v.from < 50) back++; };
  await b.m.send(ada, 'one more');
  await wait(50);
  await a.m.listConversations();
  assert.equal(back, 0);
});

test('a long conversation is read in parts, and to its end', async () => {
  const [ada, ben] = pair();
  const [a, b] = [await browser(ada), await browser(ben)];
  await turnOn(a); await turnOn(b);
  await talk(a, b);
  const { api } = held('Conversation', ben)[0];
  const junk = api.s.messages.at(-1).envelope;
  for (let i = 0; i < 700; i++) api.send(ben, { seq: api.s.counts[ben.toLowerCase()] + 1, envelope: junk });
  await b.m.send(ada, 'after all that').catch(() => undefined);
  net.tell(idsOf('Conversation', ben)[0]);
  let pages = 0;
  net.fail = (who: string, m: string) => { if (who === ada && m === 'get_messages') pages++; };
  await a.m.listConversations();
  assert.ok(pages <= 12, `${pages} pages in one look`);
  for (let i = 0; i < 3; i++) await a.m.listConversations();
  const s = await a.store.loadState(ada);
  assert.ok((Object.values(s.threads)[0] as any).next >= 700);
});
