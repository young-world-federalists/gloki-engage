// A part of the page that does not load: a publish, or a connection that dropped (appUpdate.ts).
//   npm run test:council
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadStubbed, memoryStorage } from './pilot/real/stubbed.testSupport.ts';

const OPEN = '/assets/index-open.js';
/** What the site serves: a first page naming its script, an error status, or no answer (null). */
let site: { status: number; page: string } | null = null;
let reloads = 0;
let duringAsk = () => {};
const on: Record<string, (event: { target: unknown }) => void> = {};

class Field {
  value = '';
  isConnected = true;
}
class Other {}
Object.assign(globalThis, {
  HTMLTextAreaElement: Field,
  HTMLInputElement: Other,
  HTMLElement: Other,
  sessionStorage: memoryStorage(),
  document: {
    addEventListener: (name: string, does: (event: { target: unknown }) => void) => void (on[name] = does),
    querySelectorAll: () => [{ getAttribute: () => OPEN }],
  },
  window: {
    addEventListener: (name: string, does: (event: { target: unknown }) => void) => void (on[name] = does),
    location: { reload: () => void reloads++ },
  },
  fetch: async () => {
    duringAsk();
    if (!site) throw new TypeError('Failed to fetch');
    return { ok: site.status === 200, text: async () => site!.page };
  },
});

const SAME = { status: 200, page: `<script type="module" src="${OPEN}"></script>` };
const NEW = { status: 200, page: '<script type="module" src="/assets/index-new.js"></script>' };

const app = await loadStubbed<typeof import('./appUpdate.ts')>('./appUpdate.ts', import.meta.url, {});
const { compareVersions, decide, scriptsIn } = app;
app.watchForUpdate();
const field = new Field();
on.input({ target: field });

/** A part did not load: a small one, or the page on the screen (ErrorBoundary says so then). */
const partMissing = async (page = false) => {
  on['vite:preloadError']({ target: null });
  if (page) app.onPageMissing();
  await new Promise((done) => setTimeout(done, 5));
};

beforeEach(() => {
  sessionStorage.clear();
  reloads = 0;
  field.value = '';
  field.isConnected = true;
  duringAsk = () => {};
  app.onPageBack();
});

// The module keeps its state, and nothing leaves "reloading": the cases that reload come last.
test('offline: never a reload, by itself or by the button, and no word of an update', async () => {
  site = null;
  await partMissing(true);
  assert.equal(app.updateState(), 'offline');
  assert.equal(await app.reloadNow(), false);
  assert.equal(reloads, 0);
  assert.equal(sessionStorage.length, 0, 'the one reload is still to be had');
});

test('a site that answers with an error is no place to reload to', async () => {
  site = { status: 503, page: '' };
  await partMissing(true);
  assert.equal(app.updateState(), 'offline');
  assert.equal(reloads, 0);
});

test('with typed text: the notice names an update only when there is one', async () => {
  field.value = 'not sent';
  site = SAME;
  await partMissing(true);
  assert.equal(app.updateState(), 'current');
  assert.equal(app.isOutOfDate(), false);
  site = NEW;
  await partMissing(true);
  assert.equal(app.updateState(), 'stale');
  assert.equal(reloads, 0);
});

test('typed text counts when it goes, or comes, while the site is asked', async () => {
  site = NEW;
  field.value = 'not sent';
  duringAsk = () => void (field.isConnected = false);
  await partMissing(true);
  assert.equal(reloads, 0);
  field.isConnected = true;
  on.input({ target: field });
  field.value = '';
  duringAsk = () => void (field.value = 'typed since');
  await partMissing(true);
  assert.equal(reloads, 0);
});

test('not twice within five minutes', async () => {
  site = NEW;
  sessionStorage.setItem('gloki.reloadedForUpdate', String(Date.now() - 60_000));
  await partMissing(true);
  assert.equal(app.updateState(), 'stale');
  assert.equal(reloads, 0);
});

test('a small part missing, or a write on its way: the notice, no reload', async () => {
  site = NEW;
  await partMissing();
  assert.equal(app.updateState(), 'stale');
  app.writeStarted();
  await partMissing(true);
  assert.equal(app.updateState(), 'stale');
  assert.equal(reloads, 0);
  app.writeEnded();
});

test('the same version: never a reload by itself', async () => {
  app.writeStarted(); // the site was newer above, and that stays known
  site = SAME;
  await partMissing(true);
  assert.equal(reloads, 0);
  app.writeEnded();
});

test('the person may reload once the site answers', async () => {
  site = SAME;
  assert.equal(await app.reloadNow(), true);
  assert.equal(reloads, 1);
});

test('nothing typed and a newer version: one reload', async () => {
  site = NEW;
  await partMissing(true);
  await partMissing(true);
  assert.equal(app.updateState(), 'reloading');
  assert.equal(reloads, 1);
});

// ─── The decision alone, and the versions ───

const MIN = 60_000;
const now = 1_800_000_000_000;
const quiet = { lastReloadAt: null, now, unsentText: false, writing: false };
const pageOf = (src: string) => `<!doctype html><html><head><script>var a = 1</script><script type="module" crossorigin src="${src}"></script></head></html>`;

test('reloads once, and not again within five minutes', () => {
  assert.equal(decide(quiet), 'reload');
  assert.equal(decide({ ...quiet, lastReloadAt: now - 4 * MIN }), 'ask');
  assert.equal(decide({ ...quiet, lastReloadAt: now - 6 * MIN }), 'reload');
});

test('never reloads over typed text or a write on its way', () => {
  assert.equal(decide({ ...quiet, unsentText: true }), 'ask');
  assert.equal(decide({ ...quiet, writing: true }), 'ask');
});

test('finds the module script whatever the order of its attributes', () => {
  assert.deepEqual(scriptsIn(pageOf('/assets/index-a.js')), ['/assets/index-a.js']);
  assert.deepEqual(scriptsIn(`<script src='/x.js' type='module'></script><script src="/classic.js"></script>`), ['/x.js']);
});

test('a dropped file on an unchanged site is not a new version', () => {
  assert.equal(compareVersions(pageOf('/assets/index-a.js'), ['/assets/index-a.js']), 'same');
  assert.equal(compareVersions(pageOf('/assets/index-b.js'), ['/assets/index-a.js']), 'newer');
});

test('an answer that is not the app is no answer', () => {
  assert.equal(compareVersions('<html><body>Sign in to the hotspot</body></html>', ['/assets/index-a.js']), 'none');
  assert.equal(compareVersions('', ['/assets/index-a.js']), 'none');
});

test('the first-load script in index.html shares the key and the five minutes', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const code = readFileSync(new URL('./appUpdate.ts', import.meta.url), 'utf8');
  const key = /RELOADED_KEY = '([^']+)'/.exec(code)?.[1];
  assert.ok(key && html.includes(`KEY = '${key}'`));
  assert.ok(html.includes('< 300000'));
});
