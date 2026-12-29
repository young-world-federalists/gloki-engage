// The service worker (public/push-sw.js), loaded as the browser would, with a
// stand-in for its global: what a push shows.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { deriveKeys, newMessage, seal } from './seal.ts';
import { buildWords } from './words.ts';
import frNotices from '../../i18n/council/fr-j.ts';
import { loadStubbed } from '../pilot/real/stubbed.testSupport.ts';

type Notice = { title: string; body: string; tag: string; path: string; lang: string };
type Page = { url: string; focus(): Promise<void>; postMessage(message: unknown, ports?: MessagePort[]): void; navigate(url: string): Promise<unknown> };
type Store = { get(name: string, key: string): Promise<unknown> };

const handlers = new Map<string, (event: unknown) => void>();
const shown: { title: string; options: Record<string, unknown> }[] = [];
const opened: string[] = [];
let pages: Page[] = [];
const self = {
  clients: { matchAll: async () => pages, openWindow: async (url: string) => void opened.push(url) },
  addEventListener: (type: string, handler: (event: unknown) => void) => void handlers.set(type, handler),
  registration: {
    scope: 'https://site.test/app/',
    showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }),
  },
  navigator: { language: 'fr-FR' },
} as Record<string, unknown>;
vm.runInNewContext(readFileSync(new URL('../../../public/push-sw.js', import.meta.url), 'utf8'), {
  self, MessageChannel, crypto, TextEncoder, TextDecoder, atob, URL, Intl, setTimeout, clearTimeout,
});
const { noticeFor } = self.glokiPush as { noticeFor(data: unknown, store: Store, now: number, lang: string): Promise<Notice> };

const { openedPath, listenForOpen } = await loadStubbed<typeof import('./open.ts')>('./open.ts', import.meta.url, {}, { VITE_PUSH_RELAY: 'https://relay.test', VITE_PUSH_RELAY_KEY: 'key' });
const NOW = Date.parse('2026-12-26T12:00:00Z');
const NODE = 'https://node.test';
const AGENT = `0x${'a'.repeat(40)}`;
const ISSUE = `0x${'F'.repeat(64)}`;
const keys = await deriveKeys('pass', 'community');
const words = buildWords((_key, english) => english);

function device(over: { showNames?: boolean; name?: string; title?: string; words?: unknown } = {}): Store {
  const held: Record<string, unknown> = {
    'kv lang': 'en',
    'kv words': 'words' in over ? over.words : words,
    'kv showNames': over.showNames,
    [`boxes ${keys.mailbox}`]: { mailbox: keys.mailbox, sealKey: keys.sealKey, communityId: 'community', name: over.name },
    [`issues ${ISSUE.toLowerCase()}`]: over.title,
  };
  return {
    get: async (name, key) => held[`${name} ${key}`],
  };
}

const push = async (code: number, more: { at?: number; e?: number } = {}) => {
  const msg = newMessage(code, more.at ?? NOW / 1000, { i: [NODE, AGENT, ISSUE], e: more.e });
  return { msg, data: { m: keys.mailbox, s: await seal(keys, msg) } };
};
const read = (data: unknown, store: Store) => noticeFor(data, store, NOW, 'en');
const GENERAL = { title: 'Gloki', body: 'Something may be waiting for you.', tag: 'gloki-fallback' };
const isGeneral = (notice: Notice) => assert.deepEqual({ title: notice.title, body: notice.body, tag: notice.tag }, GENERAL);

test('a sealed message is shown in the app’s words, with its page', async () => {
  const { msg, data } = await push(1);
  const notice = await read(data, device({ name: 'Ourtown', showNames: false }));
  assert.equal(notice.title, 'A new issue was raised');
  assert.equal(notice.tag, msg.n);
  assert.equal(notice.path, `/initiative/${encodeURIComponent(NODE)}/${AGENT}/community/${ISSUE}`);
});

test('names are shown only when the person chose them', async () => {
  const e = NOW / 1000 + 86400;
  const off = await read((await push(3, { e })).data, device({ name: 'Ourtown', title: 'Water' }));
  assert.equal(off.title, 'Voting has opened');
  assert.match(off.body, /^It closes .*27.*\.$/);
  const on = await read((await push(3, { e })).data, device({ showNames: true, name: 'Ourtown', title: 'Water $&' }));
  assert.equal(on.title, 'Ourtown: voting has opened');
  assert.match(on.body, /^Voting on “Water \$&” closes /);
});

test('a missing title, name or closing time falls back to what can be said', async () => {
  const e = NOW / 1000 + 86400;
  const noTitle = await read((await push(3, { e })).data, device({ showNames: true, name: 'Ourtown' }));
  assert.equal(noTitle.title, 'Ourtown: voting has opened');
  assert.match(noTitle.body, /^It closes /);
  const noName = await read((await push(5)).data, device({ showNames: true, title: 'Water' }));
  assert.equal(noName.title, 'Voting has closed');
  const noTime = await read((await push(3)).data, device({ showNames: true, name: 'Ourtown', title: 'Water' }));
  assert.equal(noTime.body, 'Open Gloki to read the solutions and vote.');
});

test('a reminder that arrives on the closing day says today, in words an older app did not leave', async () => {
  const today = NOW / 1000 + 3600;
  const tomorrow = NOW / 1000 + 86400;
  const title = async (e: number, over: Parameters<typeof device>[0]) => (await read((await push(4, { e })).data, device(over))).title;
  assert.equal(await title(today, {}), 'Voting closes today');
  assert.equal(await title(today, { showNames: true, name: 'Ourtown' }), 'Ourtown: voting closes today');
  assert.equal(await title(tomorrow, {}), 'Voting closes tomorrow');
  assert.equal(await title(tomorrow, { showNames: true, name: 'Ourtown' }), 'Ourtown: voting closes tomorrow');
  const before = { ...words, 4: { ...words[4], todayTitle: undefined, todayNamedTitle: undefined } };
  assert.equal(await title(today, { words: before }), 'Voting closes tomorrow');
  // Only the reminder: "Voting has opened" for a vote that closes today keeps its title.
  assert.equal((await read((await push(3, { e: today })).data, device())).title, 'Voting has opened');
});

test('the closing time reads as a French sentence', async () => {
  const words = buildWords((key, english) => (frNotices as Record<string, string>)[key] ?? english);
  const e = NOW / 1000 + 86400;
  const say = async (code: number, showNames: boolean) => {
    const held = device({ words, showNames, name: 'Kisumu', title: 'Eau' });
    const store: Store = { get: async (name, key) => (key === 'lang' ? 'fr' : held.get(name, key)) };
    return (await read((await push(code, { e })).data, store)).body;
  };
  assert.match(await say(3, false), /^Il se termine le dim\. 27 déc\./);
  assert.match(await say(3, true), /^Le vote sur « Eau » se termine le dim\. 27 déc\./);
  assert.match(await say(4, false), / jusqu'au dim\. 27 déc\./);
  assert.match(await say(4, true), / jusqu'au dim\. 27 déc\./);
});

test('garbage, another mailbox and an old message give the general notice', async () => {
  isGeneral(await read({}, device()));
  isGeneral(await read({ m: keys.mailbox, s: 'AAAA' }, device()));
  isGeneral(await read({ m: 'elsewhere', s: (await push(1)).data.s }, device()));
  isGeneral(await read((await push(1, { at: NOW / 1000 - 49 * 3600 })).data, device()));
});

test('a message that comes twice gives the same notice under the same tag', async () => {
  const { msg, data } = await push(1);
  const store = device();
  assert.equal((await read(data, store)).tag, msg.n);
  assert.deepEqual(await read(data, store), await read(data, store));
});

test('with no database the worker still shows exactly one notice, in the device’s language', async () => {
  let waited: Promise<unknown> = Promise.resolve();
  handlers.get('push')!({ data: { json: () => { throw new Error('not JSON'); } }, waitUntil: (p: Promise<unknown>) => (waited = p) });
  await waited;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'Gloki');
  assert.equal(shown[0].options.body, 'Quelque chose vous attend peut-être.');
  assert.equal(shown[0].options.icon, 'https://site.test/app/gloki-icon-192.png');
});

test('the app opens only an issue’s page or home for the worker', async () => {
  const { path } = await read((await push(1)).data, device());
  assert.equal(openedPath({ type: 'gloki-push-open', path }), path);
  assert.equal(openedPath({ type: 'gloki-push-open', path: '/' }), '/');
  for (const bad of ['https://evil.test/', '//evil.test', '/identity/join?invite=x', `${path}/../..`]) {
    assert.equal(openedPath({ type: 'gloki-push-open', path: bad }), null, bad);
  }
});

// ─── A tap on a notice ──────────────────────────────────────────────────────

const SITE = 'https://site.test/app/';
const PATH = `/initiative/${encodeURIComponent(NODE)}/${AGENT}/community/${ISSUE}`;

/** Taps a notice with one page open that does `on` with the message; returns what happened. */
async function tap(on: ((message: unknown, ports: MessagePort[]) => void) | null, navigate: Page['navigate'] = async () => ({})) {
  opened.length = 0;
  const went: string[] = [];
  const got: unknown[] = [];
  pages = on ? [{
    url: `${SITE}identity/communities`,
    focus: async () => {},
    postMessage: (message, ports = []) => (got.push({ ...(message as object) }), on(message, ports)),
    navigate: async (url) => (went.push(url), navigate(url)),
  }] : [];
  let waited: Promise<unknown> = Promise.resolve();
  handlers.get('notificationclick')!({ notification: { close: () => {}, data: { path: PATH } }, waitUntil: (p: Promise<unknown>) => (waited = p) });
  await waited;
  return { went, got, opened: [...opened] };
}

test('a page that answers is only told the address, never reloaded', async () => {
  const out = await tap((_message, [port]) => port.postMessage(true));
  assert.deepEqual(out.got, [{ type: 'gloki-push-open', path: PATH }]);
  assert.deepEqual([out.went, out.opened], [[], []]);
});

test('a page where nobody listens is sent to the address; one that cannot be sent gets a new window', async () => {
  const silent = await tap(() => {});
  assert.deepEqual([silent.went, silent.opened], [[SITE + PATH.slice(1)], []]);
  const stuck = await tap(() => {}, async () => { throw new TypeError('not controlled'); });
  assert.deepEqual(stuck.opened, [SITE + PATH.slice(1)]);
  assert.deepEqual((await tap(null)).opened, [SITE + PATH.slice(1)]);
});

test('the app answers the worker’s port and goes there; an older worker that sends none is still followed', () => {
  let heard: (event: unknown) => void = () => {};
  const serviceWorker = { addEventListener: (_type: string, handler: typeof heard) => (heard = handler), removeEventListener: () => {}, startMessages: () => {} };
  Object.defineProperty(globalThis, 'navigator', { value: { serviceWorker }, configurable: true });
  Object.assign(globalThis, { window: { location: { origin: 'https://site.test' } } });
  const went: string[] = [];
  const answers: unknown[] = [];
  listenForOpen((path) => went.push(path));
  const event = (over: object) => ({ source: { scriptURL: `${SITE}push-sw.js` }, origin: 'https://site.test', data: { type: 'gloki-push-open', path: PATH }, ports: [{ postMessage: (m: unknown) => answers.push(m) }], ...over });
  heard(event({}));
  assert.deepEqual([went, answers], [[PATH], [true]]);
  heard(event({ ports: [] }));
  assert.deepEqual([went, answers], [[PATH, PATH], [true]]);
  heard(event({ data: { type: 'gloki-push-open', path: 'https://evil.test/' } }));
  heard(event({ source: { scriptURL: 'https://evil.test/push-sw.js' } }));
  assert.deepEqual([went.length, answers.length], [2, 1]);
});
