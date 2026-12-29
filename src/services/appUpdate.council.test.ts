import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareVersions, decide, scriptsIn } from './appUpdate.ts';

const MIN = 60_000;
const now = 1_800_000_000_000;
const quiet = { lastReloadAt: null, now, unsentText: false, writing: false };
const page = (src: string) => `<!doctype html><html><head><script>var a = 1</script><script type="module" crossorigin src="${src}"></script></head></html>`;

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
  assert.deepEqual(scriptsIn(page('/assets/index-a.js')), ['/assets/index-a.js']);
  assert.deepEqual(scriptsIn(`<script src='/x.js' type='module'></script><script src="/classic.js"></script>`), ['/x.js']);
});

test('a dropped file on an unchanged site is not a new version', () => {
  assert.equal(compareVersions(page('/assets/index-a.js'), ['/assets/index-a.js']), 'same');
  assert.equal(compareVersions(page('/assets/index-b.js'), ['/assets/index-a.js']), 'newer');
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
