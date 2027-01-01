// How long the app waits for a node, and what it says when no answer comes
// (ibc.ts, "Sending" and the limits at its top). The module is the app's own; the client
// package is stood in for, with the one rule of its own that matters here: a
// write waits for the event stream first, for as long as that takes.
//   npm run test:council
import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { loadStubbed, memoryStorage } from './pilot/real/stubbed.testSupport.ts';
import { errorKind, isSlowLine, isUnreachable } from './errorText.ts';

const ME = `0x${'a'.repeat(40)}`;
const NODE = 'https://node.test';
const C = '0xcontract';
const never = () => new Promise<never>(() => {});

/** What the node does with each request; and what reached it. */
const does = {
  open: async (): Promise<void> => {},
  list: async (): Promise<unknown> => [{ id: C }],
  read: async (): Promise<unknown> => 'read',
  submit: async (): Promise<unknown> => 'done',
  approve: async (): Promise<unknown> => ({ reply: 'approved' }),
};
const normal = { ...does };
let sent: string[] = [];
let lists = 0;
/** Writes on their way, as appUpdate.ts counts them. */
let writing = 0;

class FakeIbc {
  agent = ME;
  status = 'open';
  appKey = { publicKey: '0x01' };
  reconnectDelayMs = 0;
  waiting: (() => void)[] = [];
  connect(): Promise<void> {
    return this.status === 'open' ? Promise.resolve() : new Promise((go) => { this.waiting.push(go); });
  }
  /** The connection comes back: whatever the client kept goes out now. */
  comeBack(): void {
    this.status = 'open';
    for (const go of this.waiting.splice(0)) go();
  }
  async submit(what: string): Promise<unknown> {
    await this.connect();
    sent.push(what);
    return does.submit();
  }
  writeSilently = (_c: string, method: string) => this.submit(method);
  deploySilently = () => this.submit('deploy');
  joinSilently = () => this.submit('join');
  leaveSilently = () => this.submit('leave');
  setPublicSilently = never;
  read = () => does.read();
  url = NODE;
  query = async () => ({ signed: true });
  close(): void { this.status = 'closed'; }
}
let ibc = new FakeIbc();

class FakeApp {
  agent = ME;
  ibc: FakeIbc;
  node: string;
  constructor(node: string) { this.node = node; ibc = new FakeIbc(); this.ibc = ibc; }
  static async open(node: string): Promise<FakeApp> { await does.open(); return new FakeApp(node); }
  get streamStatus() { return this.ibc.status; }
  onEvent = () => () => {};
  onStatus = () => () => {};
}

Object.assign(globalThis, {
  localStorage: memoryStorage(),
  indexedDB: { deleteDatabase: () => { const req: { onsuccess?: () => void } = {}; queueMicrotask(() => req.onsuccess?.()); return req; } },
  fakeClient: {
    Ibc: { publicRead: never }, IbcApp: FakeApp, approve: () => does.approve(), checksum: (a: string) => a,
    needsApproval: (err: Error) => /needs your approval/.test(err?.message ?? ''), sourceHashOf: () => '0xhash', toHex: String,
  },
});
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true } });
// The list of contracts is the one request ibc.ts sends itself (contractsAsTheyArrive): its
// answer comes from `does.list`, whole, or as a body that `does.list` may give in parts.
let asked: string[] = [];
Object.assign(globalThis, {
  fetch: async (url: string) => {
    lists += 1;
    asked.push(url);
    const answer = await does.list();
    return answer instanceof ReadableStream ? { body: answer } : { body: null, text: async () => JSON.stringify(answer) };
  },
});
/** A body that the test sends in parts: `send` one, `end` it. */
function parts(): { body: ReadableStream<Uint8Array>; send: (text: string) => void; end: () => void } {
  let out!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { out = c; } });
  return { body, send: (text) => out.enqueue(new TextEncoder().encode(text)), end: () => out.close() };
}
registerHooks({
  resolve: (specifier, context, next) => (specifier === '@ouripoupko/ibc' ? { url: 'fake:client', shortCircuit: true } : next(specifier, context)),
  load: (url, context, next) => (url === 'fake:client'
    ? { format: 'module', shortCircuit: true, source: `const c = globalThis.fakeClient;\n${['Ibc', 'IbcApp', 'approve', 'checksum', 'needsApproval', 'sourceHashOf', 'toHex'].map((n) => `export const ${n} = c.${n};`).join('\n')}` }
    : next(url, context)),
});
const app = await loadStubbed<typeof import('./ibc.ts')>('./ibc.ts', import.meta.url, {
  '/contractSources': { TRUSTED_SOURCES: [] },
  '/i18n': { getStoredLocale: () => 'en', translate: () => '' },
  '/dataMode': { isDemoDataMode: () => false },
  '/appUpdate': { writeStarted: () => void (writing += 1), writeEnded: () => void (writing -= 1) },
});

/** How it ended, or 'waiting'. */
function watch(work: Promise<unknown>): { now: () => string } {
  let state = 'waiting';
  work.then((v) => { state = `ok ${String(v)}`; }, (err) => { state = `${err.code} ${errorKind(err)}`; });
  return { now: () => state };
}
/** Moves the clock, and lets everything that waited go on. */
async function pass(ms: number): Promise<void> {
  mock.timers.tick(ms);
  for (let i = 0; i < 60; i++) await Promise.resolve();
}
const source = { source: {}, contractName: 'X' };

beforeEach(async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  Object.assign(does, normal);
  await app.signOut();
  assert.equal(await app.resume(NODE, ME), true);
  sent = [];
  lists = 0;
  asked = [];
  writing = 0;
});
afterEach(() => {
  mock.timers.reset();
  assert.equal(writing, 0, 'every write that started has ended');
});

test('a node that takes the first request and says nothing: the start of the app fails as unreachable', async () => {
  await app.signOut();
  does.open = never;
  const start = app.resume(NODE, ME);
  const how = watch(start);
  await pass(19_000);
  assert.equal(how.now(), 'waiting');
  await pass(1_000);
  await assert.rejects(start, isUnreachable); // the test AuthContext and the sign-in page make
  assert.equal(app.currentAgent(), null);
});

test('one lost list answer does not hold up what is asked after it', async () => {
  does.list = never;
  const first = watch(app.read(C, 'get_details'));
  await pass(30_000);
  assert.equal(first.now(), 'unreachable network');
  does.list = normal.list;
  assert.equal(await app.read(C, 'get_details'), 'read');
  assert.equal(lists, 2);
});

test('the list is asked as the client asks it: the signed query, at the person\'s own address', async () => {
  await app.myContracts(true);
  assert.deepEqual(asked, [`${NODE}/ibc/app/${ME}?action=get_contracts&auth=${encodeURIComponent(JSON.stringify({ signed: true }))}`]);
});

test('a list that keeps arriving on a slow line is never cut off, and the loading screen hears how it goes', async () => {
  const seen: string[] = [];
  const stop = app.onListProgress((p) => seen.push(p));
  const answer = parts();
  does.list = async () => answer.body;
  const list = watch(app.myContracts(true).then((l) => l.map((c) => c.id).join()));
  await pass(10_000);
  assert.deepEqual(seen, ['none', 'waiting']);
  const json = JSON.stringify([{ id: 'one' }, { id: 'two' }]);
  // Three minutes in all, a part every 25 s: more than the old 30 s limit for the whole.
  for (let i = 0; i < 7; i++) {
    answer.send(json.slice(i * 4, i * 4 + 4));
    await pass(0);
    await pass(25_000);
  }
  answer.send(json.slice(28));
  answer.end();
  await pass(0);
  assert.equal(list.now(), 'ok one,two');
  assert.deepEqual(seen, ['none', 'waiting', 'arriving', 'none']);
  stop();
});

test('a list that starts and then stops arriving says that the connection is slow, not that the node is away', async () => {
  const answer = parts();
  does.list = async () => answer.body;
  let failed: unknown = null;
  void app.myContracts(true).catch((err) => { failed = err; });
  await pass(0);
  answer.send('[{"id":');
  await pass(0);
  await pass(29_000);
  assert.equal(failed, null);
  await pass(1_000);
  assert.ok(isSlowLine(failed), String(failed));
  assert.ok(isUnreachable(failed)); // the session is kept (AuthContext)
  assert.ok(isSlowLine(`unreachable: ${String(failed)}`)); // and so is the cause, as the store keeps it
});

test('a list of which nothing arrives is a node that does not answer, as before', async () => {
  does.list = never;
  let failed: unknown = null;
  void app.myContracts(true).catch((err) => { failed = err; });
  await pass(30_000);
  assert.ok(isUnreachable(failed));
  assert.equal(isSlowLine(failed), false);
});

test('a list asked of one node is never given to the session on another', async () => {
  let answer: (list: unknown) => void = () => {};
  does.list = () => new Promise((go) => { answer = go; });
  void app.myContracts().catch(() => undefined);
  await pass(0);
  does.list = async () => [{ id: 'on-the-second' }];
  await app.resume('https://second.test', ME);
  assert.deepEqual((await app.myContracts()).map((c) => c.id), ['on-the-second']);
  answer([{ id: 'on-the-first' }]);
  await pass(0);
  assert.deepEqual((await app.myContracts()).map((c) => c.id), ['on-the-second']);
});

test('a contract the node is still creating is waited for, and never handed on without its id', async () => {
  // As ibc-go lists it in that moment: some of its fields, the id not among them (the join page once ended on the error page over it).
  const half = { name: 'Community', contract: 'x', role: 'partner' };
  const answers: unknown[][] = [[{ id: C }, half], [{ id: C }, half], [{ id: C }, { ...half, id: '0xnew' }]];
  does.list = async () => answers.shift() ?? [];
  const asked = app.myContracts(true);
  await pass(0);
  await pass(400);
  await pass(400);
  assert.deepEqual((await asked).map((c) => c.id), [C, '0xnew']);
  assert.equal(lists, 3);

  // One that stays that way is left out, and the others are there.
  does.list = async () => [{ id: C }, half, { ...half, id: '' }];
  lists = 0;
  const stuck = app.myContracts(true);
  for (let i = 0; i < 5; i++) await pass(400);
  assert.deepEqual((await stuck).map((c) => c.id), [C]);
  assert.equal(lists, 5);

  // Reads do not each wait for the looks: that list serves for ten seconds, unless the caller wants a new one.
  for (let i = 0; i < 4; i++) assert.equal(await app.read(C, 'get_details'), 'read');
  assert.equal(lists, 5);
  does.list = async () => [{ id: C }, { ...half, id: '0xnew' }];
  assert.deepEqual((await app.myContracts(true)).map((c) => c.id), [C, '0xnew']);
  does.list = async () => [{ id: C }, half];
  const again = Promise.all([app.myContracts(true), app.myContracts(true)]);
  for (let i = 0; i < 5; i++) await pass(400);
  await again;
  assert.equal(lists, 11); // both callers shared the five looks
  await pass(10_000);
  does.list = async () => [{ id: C }, { ...half, id: '0xnew' }];
  assert.deepEqual((await app.myContracts()).map((c) => c.id), [C, '0xnew']);
});

test('"has none" is never said of a contract the node lists without its id: the caller would make a second', async () => {
  const profile = { name: 'my profile', contract: 'DigitalAgent.sol:DigitalAgent', role: 'partner' };
  const ask = async (rows: unknown[], orMake?: string): Promise<string> => {
    does.list = async () => rows;
    const asked = app.myContracts(true, orMake).then((l) => l.map((c) => c.id).join(), (err: unknown) => `${errorKind(err)} ${isUnreachable(err)}`);
    for (let i = 0; i < 5; i++) await pass(400);
    return asked;
  };
  assert.equal(await ask([{ id: C }, profile], 'DigitalAgent'), 'network true');
  assert.equal(await ask([{ id: C }, { name: 'something', role: 'partner' }], 'DigitalAgent'), 'network true');
  // Another contract stuck that way locks nobody out, nor does a row that says nothing.
  assert.equal(await ask([{ id: C }, profile], 'CommunityDoor'), C);
  assert.equal(await ask([{ id: C }, { role: 'partner' }], 'DigitalAgent'), C);
  assert.equal(await ask([{ id: C }, profile]), C);
});

test('a session that ends while the node is still creating a contract gets no list of the next one', async () => {
  does.list = async () => [{ name: 'half' }];
  const how = watch(app.myContracts(true));
  await pass(0);
  does.list = async () => [{ id: 'on-the-second' }];
  await app.resume('https://second.test', ME);
  await pass(400);
  assert.equal(how.now(), 'signed-out signedOut');
  assert.deepEqual((await app.myContracts()).map((c) => c.id), ['on-the-second']);
});

test('a read with no answer ends as unreachable', async () => {
  does.read = never;
  const how = watch(app.read(C, 'get_details'));
  await pass(0);
  await pass(60_000);
  assert.equal(how.now(), 'unreachable network');
});

test('with the stream down a write, deploy, join or leave fails, and is never sent when it comes back', async () => {
  ibc.status = 'reconnecting';
  const all = [
    watch(app.write(C, 'add_comment')), watch(app.deploy({ ...source, name: 'n', args: {} })),
    watch(app.join('0xother', { server: NODE, agent: ME }, source)), watch(app.leave(C)),
  ];
  await pass(14_000);
  assert.deepEqual(all.map((h) => h.now()), Array(4).fill('waiting'));
  await pass(1_000);
  assert.deepEqual(all.map((h) => h.now()), Array(4).fill('unreachable network'));
  ibc.comeBack();
  await pass(600_000);
  assert.deepEqual(sent, []);
});

test('a stream that is back in time takes the write along, once', async () => {
  ibc.status = 'reconnecting';
  const how = watch(app.write(C, 'add_comment'));
  await pass(10_000);
  ibc.comeBack();
  await pass(0);
  assert.equal(how.now(), 'ok done');
  assert.deepEqual(sent, ['add_comment']);
});

test('a write the node took without an answer reaching us says that nobody knows, not that it failed', async () => {
  for (const lost of [new Error('no result for request r1'), new TypeError('Failed to fetch'), new TypeError('The network connection was lost.'), new SyntaxError('Unexpected token <')]) {
    does.submit = () => Promise.reject(lost);
    const how = [watch(app.write(C, 'add_comment')), watch(app.deploy({ ...source, name: 'n', args: {} }))];
    await pass(0);
    assert.deepEqual(how.map((h) => h.now()), ['no-answer noAnswer', 'no-answer noAnswer'], lost.message);
  }
});

test('a write whose request hangs ends with no answer, after the node would refuse the request as too old', async () => {
  does.submit = never;
  const how = watch(app.write(C, 'add_comment'));
  await pass(0);
  await pass(149_000);
  assert.equal(how.now(), 'waiting');
  assert.equal(writing, 1);
  await pass(1_000);
  assert.equal(how.now(), 'no-answer noAnswer');
});

test('refused by the contract: said as before', async () => {
  does.submit = () => Promise.reject(new Error('execution reverted: not now'));
  const no = watch(app.write(C, 'add_comment'));
  await pass(0);
  assert.equal(no.now(), 'refused refused');
});

test('no clock runs while the person approves on their node', async () => {
  const asked: ((v: unknown) => void)[] = []; // the trust in the app's sources first, then this call
  does.submit = () => Promise.reject(new Error('calling vouch needs your approval'));
  does.approve = () => new Promise((go) => { asked.push(go); });
  const how = watch(app.write(C, 'vouch'));
  await pass(0);
  await pass(3_600_000);
  assert.equal(how.now(), 'waiting');
  assert.equal(writing, 1);
  asked[0]({ reply: 'approved' });
  await pass(0);
  await pass(3_600_000);
  assert.equal(how.now(), 'waiting');
  asked[1]({ reply: 'approved' });
  await pass(0);
  assert.equal(how.now(), 'ok approved');
});

test('a join whose request hangs ends as unreachable, sooner when nobody clicked for it', async () => {
  does.submit = never;
  const host = { server: NODE, agent: ME };
  const clicked = watch(app.join('0xother', host, source));
  const quiet = watch(app.join('0xother', host, source, { guest: true, quiet: true }));
  await pass(0);
  assert.equal(writing, 2);
  await pass(20_000);
  assert.deepEqual([clicked.now(), quiet.now()], ['waiting', 'unreachable network']);
  await pass(100_000);
  assert.equal(clicked.now(), 'unreachable network');
});
