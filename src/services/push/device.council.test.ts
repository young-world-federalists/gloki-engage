// The device's switch (device.ts), with the browser, the store and the app replaced.
//   npm run test:council
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from '../pilot/real/stubbed.testSupport.ts';

const held: Record<string, Map<string, unknown>> = { kv: new Map(), boxes: new Map(), issues: new Map() };
let me = '0xME';
let subscribed: unknown = null;
let permission = 'granted';
let relayDown = false;
let exp = 1;
const asked: string[] = [];

const subscription = {
  endpoint: 'https://push.test/1',
  options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
  toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: async () => { subscribed = null; return true; },
};
const registration = {
  pushManager: {
    getSubscription: async () => subscribed,
    subscribe: async () => (subscribed = subscription),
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

beforeEach(async () => {
  await device.forgetOnSignOut();
  me = '0xME';
  permission = 'granted';
  relayDown = false;
  asked.length = 0;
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
  const place = (globalThis as unknown as { window: { location: { pathname: string } } }).window.location;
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
  assert.equal(await opened('/initiative/h/a/c/i', 50), 1);
  assert.equal(await opened('/', 58), 1);
});
