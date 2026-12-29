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
