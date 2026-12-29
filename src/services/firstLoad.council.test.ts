// The small script in index.html for a first load whose files do not arrive: when it reloads, and what it says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('gloki.reloadedForUpdate'))!;

/** A file of the app that does not load. `status`: what the site answers when it is asked for once more, or null for no answer. */
async function fails(status: number | null, reloadedAt: number | null = null) {
  const line = { textContent: 'Gloki is loading…' };
  const on: Record<string, (event: unknown) => void> = {};
  let reloads = 0;
  let kept: string | null = reloadedAt === null ? null : String(reloadedAt);
  runInNewContext(script, {
    document: { getElementById: () => line, documentElement: { lang: 'en' } },
    location: { origin: 'http://x', reload: () => void reloads++ },
    sessionStorage: { getItem: () => kept, setItem: (_: string, value: string) => void (kept = value) },
    window: { addEventListener: (name: string, does: (event: unknown) => void) => void (on[name] = does) },
    fetch: async () => {
      if (status === null) throw new TypeError('Failed to fetch');
      return { ok: status < 400, status };
    },
    setTimeout: (run: () => void, ms: number) => void (ms !== 8000 && setImmediate(run)),
  });
  on.error({ target: { tagName: 'SCRIPT', src: 'http://x/assets/index.js' } });
  await new Promise((done) => setTimeout(done, 20));
  return { reloads, says: line.textContent, spent: kept !== null };
}

test('a publish: the file is gone, so the page reloads once, and then says why', async () => {
  assert.equal((await fails(404)).reloads, 1);
  const again = await fails(404, Date.now());
  assert.equal(again.reloads, 0);
  assert.match(again.says, /was just updated/);
});

test('no answer at all is the only thing called no connection, and spends no reload', async () => {
  assert.deepEqual(await fails(null), { reloads: 0, says: 'No connection. Reload this page when you are back online.', spent: false });
  const there = await fails(200, Date.now());
  assert.equal(there.reloads, 0);
  assert.equal(there.says, 'Part of Gloki did not load. Reload this page in a minute.');
});

test('a site that answers with an error is not reloaded, as in appUpdate.ts', async () => {
  assert.deepEqual(await fails(503), { reloads: 0, says: 'Part of Gloki did not load. Reload this page in a minute.', spent: false });
});
