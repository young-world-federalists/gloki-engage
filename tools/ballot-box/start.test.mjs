// A box and its node's version, and a box that cannot start (box.mjs). node --test tools/ballot-box/start.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API_VERSION } from '@ouripoupko/ibc';
import { BOX_VERSION, check, clientFits, serveOrExplain, startFailure } from './box.mjs';

test('a node of this client\'s version fits', () => {
  assert.equal(clientFits({ apiVersion: API_VERSION, minApiVersion: API_VERSION }), 'ok');
});

test('a node that moved ahead but still serves the client: behind, says to update when no vote is open', () => {
  const said = clientFits({ apiVersion: API_VERSION + 1, minApiVersion: API_VERSION });
  assert.match(said, /^behind: /);
  assert.match(said, /when no vote is open/);
});

test('a node that no longer serves the client: refused, says to update the box', () => {
  const said = clientFits({ apiVersion: API_VERSION + 1, minApiVersion: API_VERSION + 1 });
  assert.match(said, /^refused: /);
  assert.match(said, /release\/README\.md/);
});

test('a node older than the client: refused, says to upgrade the node or go back', () => {
  assert.match(clientFits({ apiVersion: API_VERSION - 1 }), /^refused: .*older than this box's ibc client/);
});

test('25 December 2026: node 0.3.0 (API 3) and a box with the 0.2.0 client (API 2)', () => {
  assert.match(clientFits({ apiVersion: 3, minApiVersion: 3 }, 2), /^refused: the node speaks API 3; this box's ibc client speaks API 2/);
});

test('a reply without a version is not taken for a fit', () => {
  assert.match(clientFits({}), /^unknown/);
  assert.match(clientFits(null), /^unknown/);
});

test('why a box could not start, without paths or keys', () => {
  const version = new Error('the node at https://node.example speaks API version 3; this client speaks 2');
  assert.match(startFailure(version), /refuses its ibc client: the node speaks API version 3; the box's client speaks API 2/);
  const missing = Object.assign(new Error("ENOENT: no such file or directory, open '/var/lib/ballot-box/agent.key'"), { stage: 'settings' });
  assert.doesNotMatch(startFailure(missing), /\/var\/lib|agent\.key/);
  assert.match(startFailure(Object.assign(new Error('fetch failed'), { stage: 'drand' })), /drand/);
  assert.match(startFailure(new Error('anything')), /log says why/);
});

test('a box that cannot start answers /health with why, and tries again', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'box-'));
  // A node that no box can reach: the start fails at the node.
  await writeFile(join(dir, 'box.json'), JSON.stringify({ node: 'http://127.0.0.1:9', drand: { url: 'http://127.0.0.1:9', hash: 'a'.repeat(64) }, organizers: [], contracts: [], peers: [] }));
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  await writeFile(join(dir, 'agent.key'), JSON.stringify(await crypto.subtle.exportKey('jwk', key.privateKey)), { mode: 0o600 });
  const port = 20000 + Math.floor(Math.random() * 20000);
  let tries = 0;
  const stop = new AbortController();
  const started = serveOrExplain(dir, port, '127.0.0.1', { retryMs: 400, tickMs: 0, signal: stop.signal }).catch((err) => err);
  // Look while the stand-in answers.
  let health = null;
  for (let i = 0; i < 40 && !health; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      tries += 1;
      health = { status: res.status, body: await res.json() };
    } catch {
      /* not listening yet */
    }
  }
  assert.ok(health, 'the stand-in answered');
  assert.equal(health.status, 503);
  assert.equal(health.body.ok, false);
  assert.equal(health.body.start, 'failed');
  assert.equal(health.body.version, BOX_VERSION);
  assert.match(health.body.reason, /node does not answer/);
  assert.doesNotMatch(JSON.stringify(health.body), new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const other = await fetch(`http://127.0.0.1:${port}/ballot`, { method: 'POST', body: '{}' });
  assert.equal(other.status, 503);
  assert.ok(tries >= 1);
  // It keeps trying until stopped.
  await new Promise((r) => setTimeout(r, 900));
  stop.abort();
  assert.match(String((await started)?.message), /stopped/);
});

test('check says what would keep a box from starting, before it is restarted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'box-'));
  const found = await check(dir);
  assert.equal(found[0].level, 'fail');
  assert.equal(found[0].what, 'settings');
  await writeFile(join(dir, 'box.json'), JSON.stringify({ node: 'http://127.0.0.1:2611', drand: { url: 'http://127.0.0.1:8081', hash: 'a'.repeat(64) }, organizers: [], contracts: [], peers: [] }));
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  await writeFile(join(dir, 'agent.key'), JSON.stringify(await crypto.subtle.exportKey('jwk', key.privateKey)), { mode: 0o600 });
  // A node that moved on to an API this box's client does not speak.
  const fetcher = async (url) => {
    if (String(url).includes('node_info')) return new Response(JSON.stringify({ apiVersion: API_VERSION + 1, minApiVersion: API_VERSION + 1 }));
    throw new Error('connect ECONNREFUSED');
  };
  const again = await check(dir, { fetcher });
  const client = again.find((f) => f.what === 'client');
  assert.equal(client.level, 'fail');
  assert.match(client.text, /^refused/);
  assert.ok(again.some((f) => f.what === 'node address' && f.level === 'warn'), 'a loopback node address is named');
});

test('run through a link, as the installer starts it, the box and its updater still act as programs', async () => {
  const { execFileSync } = await import('node:child_process');
  const { symlink } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const link = join(await mkdtemp(join(tmpdir(), 'box-link-')), 'current');
  await symlink(fileURLToPath(new URL('../..', import.meta.url)), link);
  for (const script of ['tools/ballot-box/box.mjs', 'tools/ballot-box/release/updater.mjs']) {
    let code = 0;
    let said = '';
    try {
      execFileSync(process.execPath, [join(link, script)], { stdio: 'pipe' });
    } catch (err) {
      code = err.status;
      said = String(err.stderr);
    }
    // No command: it answers with its usage. A module that did not see it was run would say nothing and exit 0.
    assert.equal(code, 2, script);
    assert.match(said, /usage/, script);
  }
});
