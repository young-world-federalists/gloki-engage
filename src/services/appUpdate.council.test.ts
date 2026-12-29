// A part of the page that does not load: a publish, or a connection that dropped (appUpdate.ts).
//   npm run test:council
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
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
    querySelector: () => ({ getAttribute: () => OPEN }),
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
app.watchForUpdate();
const field = new Field();
on.input({ target: field });

const partMissing = async () => {
  on['vite:preloadError']({ target: null });
  await new Promise((done) => setTimeout(done, 5));
};

beforeEach(() => {
  sessionStorage.clear();
  reloads = 0;
  field.value = '';
  field.isConnected = true;
  duringAsk = () => {};
});

// The module keeps its state, and nothing leaves "reloading": the cases that reload come last.
test('offline: never a reload, by itself or by the button, and no word of an update', async () => {
  site = null;
  await partMissing();
  assert.equal(app.updateState(), 'offline');
  assert.equal(await app.reloadNow(), false);
  assert.equal(reloads, 0);
  assert.equal(sessionStorage.length, 0, 'the one reload is still to be had');
});

test('a site that answers with an error is no place to reload to', async () => {
  site = { status: 503, page: '' };
  await partMissing();
  assert.equal(app.updateState(), 'offline');
  assert.equal(reloads, 0);
});

test('with typed text: the notice names an update only when there is one', async () => {
  field.value = 'not sent';
  site = SAME;
  await partMissing();
  assert.equal(app.updateState(), 'offline');
  site = NEW;
  await partMissing();
  assert.equal(app.updateState(), 'stale');
  assert.equal(reloads, 0);
});

test('typed text counts when it goes, or comes, while the site is asked', async () => {
  site = NEW;
  field.value = 'not sent';
  duringAsk = () => void (field.isConnected = false);
  await partMissing();
  assert.equal(reloads, 0);
  field.isConnected = true;
  on.input({ target: field });
  field.value = '';
  duringAsk = () => void (field.value = 'typed since');
  await partMissing();
  assert.equal(reloads, 0);
});

test('not twice within five minutes', async () => {
  site = NEW;
  sessionStorage.setItem('gloki.reloadedForUpdate', String(Date.now() - 60_000));
  await partMissing();
  assert.equal(app.updateState(), 'stale');
  assert.equal(reloads, 0);
});

test('the person may reload once the site answers', async () => {
  site = SAME;
  assert.equal(await app.reloadNow(), true);
  assert.equal(reloads, 1);
});

test('nothing typed and the site answers: one reload', async () => {
  site = NEW;
  await partMissing();
  await partMissing();
  assert.equal(app.updateState(), 'reloading');
  assert.equal(reloads, 1);
});
