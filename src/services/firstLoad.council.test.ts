// The small script in index.html for a first load whose files do not arrive: when it reloads, and what it says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('gloki.reloadedForUpdate'))!;

const OPEN = '/assets/index.js';
const pageOf = (src: string) => `<script type="module" crossorigin src="${src}"></script>`;
/** What the site answers: its first page, and the status of the missing file (null: it is dropped again); or null for no answer. */
type Site = { status?: number; page?: string; file?: number | null } | null;
const NEWER: Site = { page: pageOf('/assets/index-2.js') };
const SAME: Site = { page: pageOf(OPEN), file: 200 };

/** A file of the app that does not load. `later`: what the site answers once the browser is online again. */
async function fails(site: Site, { reloadedAt, later, press }: { reloadedAt?: number; later?: Site; press?: boolean } = {}) {
  const line = { textContent: 'Gloki is loading…', setAttribute: () => {}, parentNode: { appendChild: (b: Button) => void (button = b) } };
  type Button = { id?: string; onclick?: () => void };
  let button: Button | null = null;
  const on: Record<string, (event?: unknown) => void> = {};
  let reloads = 0;
  let kept: string | null = reloadedAt === undefined ? null : String(reloadedAt);
  const fetch = async (_: string, init: { method?: string }) => {
    if (site === null) throw new TypeError('Failed to fetch');
    if (init.method === 'HEAD' && site.file === null) throw new TypeError('Failed to fetch');
    const status = (init.method === 'HEAD' ? site.file : site.status) ?? 200;
    return { ok: status < 400, status, text: async () => site?.page ?? '' };
  };
  const wait = () => new Promise((done) => setTimeout(done, 20));
  runInNewContext(script, {
    document: {
      getElementById: (id: string) => (id === 'boot' ? line : button),
      createElement: () => ({ style: {} }),
      querySelector: () => ({ getAttribute: () => OPEN }),
      addEventListener: () => {},
      documentElement: { lang: 'en' },
    },
    navigator: { onLine: true },
    location: { origin: 'http://x', reload: () => void reloads++ },
    sessionStorage: { getItem: () => kept, setItem: (_: string, value: string) => void (kept = value) },
    window: { fetch, addEventListener: (name: string, does: (event?: unknown) => void) => void (on[name] = does) },
    fetch,
    setTimeout: (run: () => void, ms: number) => void (ms !== 10000 && setImmediate(run)),
  });
  on.error({ target: { tagName: 'SCRIPT', src: `http://x${OPEN}` } });
  await wait();
  if (press) { (button as Button | null)?.onclick?.(); await wait(); }
  if (later !== undefined) { site = later; on.online(); await wait(); }
  return { reloads, says: line.textContent, spent: kept !== null };
}
const PART = 'Part of Gloki did not load. Reload this page in a minute.';
const OFFLINE = 'No connection. Reload this page when you are back online.';

test('a publish: the page reloads once, and then says why', async () => {
  assert.equal((await fails(NEWER)).reloads, 1);
  const again = await fails(NEWER, { reloadedAt: Date.now() });
  assert.equal(again.reloads, 0);
  assert.match(again.says, /was just updated/);
});

test('the site still names this version: no reload, and an update is named only when the file is gone', async () => {
  assert.deepEqual(await fails(SAME), { reloads: 0, says: PART, spent: false });
  assert.deepEqual(await fails({ ...SAME, file: null }), { reloads: 0, says: PART, spent: false });
  const gone = await fails({ ...SAME, file: 404 });
  assert.equal(gone.reloads, 0);
  assert.match(gone.says, /was just updated/);
});

test('no answer at all is the only thing called no connection, and spends no reload', async () => {
  assert.deepEqual(await fails(null), { reloads: 0, says: OFFLINE, spent: false });
  const pressed = await fails(null, { press: true });
  assert.equal(pressed.reloads, 0);
  assert.match(pressed.says, /still no connection/);
});

test('back online: one reload once the site answers, never two within five minutes', async () => {
  assert.equal((await fails(null, { later: SAME })).reloads, 1);
  assert.equal((await fails(null, { later: NEWER })).reloads, 1);
  assert.deepEqual(await fails(null, { later: null }), { reloads: 0, says: OFFLINE, spent: false });
  assert.equal((await fails(null, { later: SAME, reloadedAt: Date.now() })).reloads, 0);
});

test('a site that answers with an error is not reloaded, as in appUpdate.ts, not even by the button', async () => {
  assert.deepEqual(await fails({ status: 503 }), { reloads: 0, says: PART, spent: false });
  assert.equal((await fails({ status: 503 }, { press: true })).reloads, 0);
  assert.equal((await fails(SAME, { press: true })).reloads, 1);
});
