// The device's switch (device.ts), with the browser, the store and the app replaced.
//   npm run test:council
import { beforeEach, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from '../pilot/real/stubbed.testSupport.ts';

const held: Record<string, Map<string, unknown>> = { kv: new Map(), boxes: new Map(), issues: new Map() };
let me = '0xME';
let subscribed: unknown = null;
let permission = 'granted';
let relayDown = false;
let exp = 1;
const asked: string[] = [];
/** The registrations the relay holds. */
const atRelay = new Set<string>();
// Milliseconds the browser and the relay take, and a browser that never answers an unsubscribe.
let subscribeTakes = 0;
let registerTakes = 0;
let unsubscribeHangs = false;
let onRegister = () => {};
let onSubscribe = () => {};
const realTimeout = globalThis.setTimeout;
const wait = (ms: number) => new Promise<void>((resolve) => { realTimeout(resolve, ms); });

const subscription = {
  endpoint: 'https://push.test/1',
  options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
  toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: async () => { if (unsubscribeHangs) await new Promise(() => {}); subscribed = null; return true; },
};
const registration = {
  pushManager: {
    getSubscription: async () => subscribed,
    subscribe: async () => {
      onSubscribe();
      if (subscribeTakes) await wait(subscribeTakes);
      return (subscribed = subscription);
    },
  },
};
Object.defineProperty(globalThis, 'navigator', {
  value: { serviceWorker: { register: async () => registration, ready: Promise.resolve(registration), getRegistration: async () => registration } },
});
Object.assign(globalThis, {
  window: { PushManager: 1, Notification: 1, indexedDB: 1, location: { pathname: '/' } },
  indexedDB: {},
  Notification: { get permission() { return permission; }, requestPermission: async () => permission },
  fetch: async (url: string, init: RequestInit) => {
    if (relayDown) throw new TypeError('down');
    asked.push(`${init.method} ${url.replace('https://relay.test', '')}`);
    const { mailbox, reg } = JSON.parse(String(init.body ?? '{}')) as { mailbox?: string; reg?: string };
    if (init.method === 'PUT') {
      onRegister();
      if (registerTakes) await wait(registerTakes);
      atRelay.add(`${mailbox} ${reg}`);
    }
    if (init.method === 'DELETE') atRelay.delete(`${mailbox} ${reg}`);
    return init.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify({ exp }));
  },
});

const device = await loadStubbed<typeof import('./device.ts')>('./device.ts', import.meta.url, {
  '/store': {
    get: async (s: string, k: string) => held[s].get(k),
    all: async (s: string) => [...held[s].values()],
    put: async (s: string, v: { mailbox?: string }, k?: string) => void held[s].set(k ?? v.mailbox!, v),
    remove: async (s: string, k: string) => void held[s].delete(k),
    clear: async (s: string) => held[s].clear(),
  },
  '/words': { keepWords: async () => {} },
  '/glokiEngageCommunity': { communityAccess: async (id: string) => ({ membersOnly: id !== 'open', pass: `pass-${id}` }) },
  '/ibc': { currentAgent: () => me },
  '/dataMode': { isDemoDataMode: () => false },
  '/i18n/index': { getStoredLocale: () => 'en', translate: () => '' },
  '/homeScreen': { currentPlace: () => ({ kind: 'other' }) },
}, { VITE_PUSH_RELAY: 'https://relay.test', VITE_PUSH_RELAY_KEY: 'AQID' });

const place = (globalThis as unknown as { window: { location: { pathname: string } } }).window.location;
const registeredHere = () => [...held.boxes.values()].map((b) => (b as { communityId: string }).communityId).sort();
/** The app's own waits run a thousand times faster: 20 seconds are 20 ms. Less where work must fit in them. */
const hurry = (t: TestContext, times = 1000) =>
  t.mock.method(globalThis, 'setTimeout', (run: () => void, ms = 0) => realTimeout(run, ms / times));
const in60Days = () => Math.floor(Date.now() / 1000) + 60 * 24 * 60 * 60;

beforeEach(async () => {
  subscribeTakes = registerTakes = 0;
  unsubscribeHangs = false;
  onRegister = onSubscribe = () => {};
  place.pathname = '/';
  exp = 1;
  await device.forgetOnSignOut();
  me = '0xME';
  permission = 'granted';
  relayDown = false;
  subscribed = null;
  asked.length = 0;
  atRelay.clear();
});

test('turning on registers members-only communities alone, and turning off takes it back', async () => {
  assert.equal(await device.turnOn(['open', 'closed']), 'on');
  assert.deepEqual(asked, ['GET /v1/info', 'PUT /v1/reg']);
  assert.equal(held.boxes.size, 1);
  assert.equal(await device.pushState(), 'on');
  await device.turnOff();
  assert.equal(await device.pushState(), 'off');
  assert.equal(asked.at(-1), 'DELETE /v1/reg');
  assert.equal(subscribed, null);
  assert.equal(held.boxes.size, 0);
});

test('nothing is called on when no community could be registered', async () => {
  await assert.rejects(device.turnOn(['open']), /nothing-registered/);
  assert.equal(subscribed, null);
  assert.equal(await device.pushState(), 'off');
});

test('a relay that is down leaves everything off and unsubscribed', async () => {
  relayDown = true;
  await assert.rejects(device.turnOn(['closed']), /relay-unreachable/);
  assert.equal(subscribed, null);
  assert.equal(await device.pushState(), 'off');
});

test('another person on this device, or a permission taken back, ends the switch', async () => {
  await device.turnOn(['closed']);
  me = '0xOTHER';
  assert.equal(await device.pushState(), 'off');
  assert.equal(held.boxes.size, 0);
  await device.turnOn(['closed']);
  permission = 'denied';
  assert.equal(await device.pushState(), 'blocked');
  assert.equal(subscribed, null);
});

test('names are kept only while on, and sign-out never rejects', async () => {
  await device.rememberNames({ issues: { ABC: 'Water' } });
  assert.equal(held.issues.size, 0);
  await device.turnOn(['closed']);
  await device.rememberNames({ communities: { closed: 'Ourtown' }, issues: { ABC: 'Water' } });
  assert.equal(held.issues.get('abc'), 'Water');
  assert.equal([...held.boxes.values()].map((b) => (b as { name: string }).name)[0], 'Ourtown');
  relayDown = true;
  await device.forgetOnSignOut();
  assert.equal(held.issues.size + held.boxes.size + held.kv.size, 0);
});

test('a renewal waits while an issue is on the screen, unless the registration is about to end', async (t) => {
  const day = 24 * 60 * 60;
  const now = Date.now();
  const opened = async (pathname: string, days: number) => {
    place.pathname = pathname;
    t.mock.method(Date, 'now', () => now + days * day * 1000);
    asked.length = 0;
    await device.renewOnOpen(['closed']);
    return asked.length;
  };
  t.after(() => { place.pathname = '/'; exp = 1; });
  exp = Math.floor(now / 1000) + 60 * day;
  await device.turnOn(['closed']);
  // A renewal starts at a random moment; here at once.
  const later = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (run: () => void) => later(run, 0));
  assert.equal(await opened('/', 3), 0);
  assert.equal(await opened('/initiative/h/a/c/i', 8), 0);
  assert.equal(await opened('/round/h/a/c/r/vote', 8), 0);
  assert.equal(await opened('/initiative/h/a/c/i', 50), 1);
  assert.equal(await opened('/', 58), 1);
});

test('a community joined while a renewal waits, or runs, is registered too', async (t) => {
  exp = in60Days();
  await device.turnOn(['A']);
  hurry(t);
  const waiting = device.renewOnOpen(['A']);
  void device.renewOnOpen(['A', 'B']);
  await waiting;
  assert.deepEqual(registeredHere(), ['A', 'B']);
  // C's registration is under way when D is joined.
  const running = device.renewOnOpen(['A', 'B', 'C']);
  onRegister = () => {
    onRegister = () => {};
    void device.renewOnOpen(['A', 'B', 'C', 'D']);
  };
  await running;
  assert.deepEqual(registeredHere(), ['A', 'B', 'C', 'D']);
  // One that was left still goes.
  await device.renewOnOpen(['A']);
  assert.deepEqual(registeredHere(), ['A']);
  assert.equal(atRelay.size, 1);
});

test('a renewal asked for before turning on does not take back what turning on registered', async (t) => {
  exp = in60Days();
  hurry(t, 100);
  const waiting = device.renewOnOpen(['A']);
  assert.equal(await device.turnOn(['A', 'B']), 'on');
  await waiting;
  assert.deepEqual(registeredHere(), ['A', 'B']);
  assert.equal(atRelay.size, 2);
});

test('a subscription that comes after the time limit is given back', async (t) => {
  hurry(t);
  subscribeTakes = 60;
  await assert.rejects(device.turnOn(['A']), /timed-out/);
  await wait(100);
  assert.equal(subscribed, null);
  assert.equal(atRelay.size, 0);
  assert.equal(await device.pushState(), 'off');
});

test('a late first try does not undo a second one that worked', async (t) => {
  hurry(t, 100);
  subscribeTakes = 400;
  await assert.rejects(device.turnOn(['A']), /timed-out/);
  subscribeTakes = 0;
  assert.equal(await device.turnOn(['A']), 'on');
  await wait(500);
  assert.equal(await device.pushState(), 'on');
  assert.equal(atRelay.size, 1);
});

test('a registration that comes after the time limit is taken back at the relay', async (t) => {
  hurry(t);
  registerTakes = 60;
  await assert.rejects(device.turnOn(['A', 'B']), /timed-out/);
  await wait(100);
  assert.equal(atRelay.size, 0);
  assert.equal(held.boxes.size, 0);
  assert.equal(subscribed, null);
});

test('a renewal gives back a subscription that comes after notifications were turned off', async (t) => {
  exp = in60Days();
  await device.turnOn(['A']);
  subscribed = null; // the browser dropped it
  subscribeTakes = 60;
  hurry(t);
  const asking = new Promise<void>((resolve) => { onSubscribe = resolve; });
  const renewing = device.renewOnOpen(['A']);
  await asking;
  await device.turnOff();
  await renewing;
  assert.equal(subscribed, null);
  assert.equal(atRelay.size, 0);
});

test('many communities on a slow line are registered together', async (t) => {
  hurry(t, 100);
  registerTakes = 50; // as 5 seconds each, with 20 in all
  assert.equal(await device.turnOn(['A', 'B', 'open', 'C', 'D', 'E', 'F']), 'on');
  assert.deepEqual(registeredHere(), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(held.kv.get('open'), ['open']);
});

test('a dead address or a missing community, held up by an issue, is repaired after it and never on it', async (t) => {
  exp = in60Days();
  await device.turnOn(['A']);
  hurry(t);
  for (const [spoil, ids] of [
    [() => held.kv.set('stale', true), ['A']],
    [() => held.kv.set('endpoint', 'https://push.test/old'), ['A']],
    [() => {}, ['A', 'B']],
  ] as const) {
    spoil();
    asked.length = 0;
    for (const page of ['/initiative/h/a/c/i', '/round/h/a/c/r/vote']) {
      place.pathname = page;
      assert.equal(await device.renewOnOpen([...ids]), true);
      assert.deepEqual(asked, []);
    }
    place.pathname = '/';
    assert.equal(await device.renewOnOpen([...ids]), false);
    assert.ok(asked.length > 0 && asked.every((a) => a === 'PUT /v1/reg'));
    assert.equal(held.kv.has('stale'), false);
  }
  // Nothing is missing: the issue page asks for no second try.
  place.pathname = '/initiative/h/a/c/i';
  assert.equal(await device.renewOnOpen(['A', 'B']), false);
});

test('a renewal stops when an issue is opened while it runs', async (t) => {
  exp = in60Days();
  await device.turnOn(['A', 'B', 'C']);
  held.kv.set('stale', true);
  hurry(t);
  asked.length = 0;
  onRegister = () => { place.pathname = '/round/h/a/c/r/vote'; };
  assert.equal(await device.renewOnOpen(['A', 'B', 'C']), true);
  assert.equal(asked.length, 1);
  assert.equal(held.kv.get('stale'), true);
});

test('only an issue page or a round page holds a renewal up', () => {
  for (const page of ['/initiative/h/a/c/i', '/app/round/h/a/c/r/vote']) assert.equal(device.isIssuePage(page), true);
  for (const page of ['/', '/rounds', '/create-round/c', '/community/c/feed']) assert.equal(device.isIssuePage(page), false);
});

test('sign-out forgets everything and tells the relay although the browser never unsubscribes', async (t) => {
  await device.turnOn(['A']);
  await device.setShowNames(true);
  await device.rememberNames({ communities: { A: 'Ourtown' }, issues: { ABC: 'Water' } });
  hurry(t, 10);
  unsubscribeHangs = true;
  await device.forgetOnSignOut();
  assert.equal(held.issues.size + held.boxes.size + held.kv.size, 0);
  assert.equal(atRelay.size, 0);
});
