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
type Store = { get(name: string, key: string): Promise<unknown> };

const handlers = new Map<string, (event: unknown) => void>();
const shown: { title: string; options: Record<string, unknown> }[] = [];
const self = {
  addEventListener: (type: string, handler: (event: unknown) => void) => void handlers.set(type, handler),
  registration: {
    scope: 'https://site.test/app/',
    showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }),
  },
  navigator: { language: 'fr-FR' },
} as Record<string, unknown>;
vm.runInNewContext(readFileSync(new URL('../../../public/push-sw.js', import.meta.url), 'utf8'), {
  self, crypto, TextEncoder, TextDecoder, atob, URL, Intl, setTimeout, clearTimeout,
});
const { noticeFor } = self.glokiPush as { noticeFor(data: unknown, store: Store, now: number, lang: string): Promise<Notice> };

const { openedPath } = await loadStubbed<typeof import('./open.ts')>('./open.ts', import.meta.url, {});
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
