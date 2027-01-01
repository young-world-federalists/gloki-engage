// A release is built the same way every time, and holds what a box needs and
// nothing else (build.mjs, tar.mjs). node --test tools/ballot-box/release/build.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { build } from './build.mjs';
import { pack, safeName, unpack } from './tar.mjs';

test('a tar packs and unpacks to the same files, in name order, whatever the order given', () => {
  const files = [{ name: 'b/x.txt', data: Buffer.from('x') }, { name: 'a.sh', data: Buffer.from('#!/bin/sh\n'), mode: 0o755 }, { name: 'c/' + 'folder-name/'.repeat(12) + 'file.txt', data: Buffer.alloc(1000, 7) }];
  const one = pack(files);
  assert.ok(one.equals(pack([...files].reverse())));
  const back = unpack(one);
  assert.deepEqual(back.map((f) => f.name), ['a.sh', 'b/x.txt', files[2].name]);
  assert.equal(back[0].mode, 0o755);
  assert.ok(back[2].data.equals(files[2].data));
});

test('names that would leave the folder are refused, packing and unpacking', () => {
  for (const bad of ['../x', '/etc/passwd', 'a/../../x', 'a//b', '', 'a\\b']) assert.equal(safeName(bad), false, bad);
  assert.throws(() => pack([{ name: '../x', data: Buffer.from('') }]));
  const tar = pack([{ name: 'ok', data: Buffer.from('1') }]);
  tar.write('../evil', 0, 'utf8');
  assert.throws(() => unpack(tar));
});

test('two builds of one commit are the same bytes, and the manifest names them', () => {
  const a = build('HEAD');
  const b = build('HEAD');
  assert.ok(a.tar.equals(b.tar));
  assert.equal(a.manifest, b.manifest);
  const m = JSON.parse(a.manifest);
  assert.equal(m.name, 'gloki-ballot-box');
  assert.equal(m.sha256, createHash('sha256').update(a.tar).digest('hex'));
  assert.equal(m.size, a.tar.length);
  assert.match(m.commit, /^[0-9a-f]{40}$/);
});

test('a release holds the box, the updater, what they import and read, and not the app', () => {
  const { tar, version } = build('HEAD');
  const names = unpack(tar).map((f) => f.name.slice(`ballot-box-${version}/`.length));
  for (const need of [
    'package.json', 'package-lock.json', 'LICENSE',
    'tools/ballot-box/box.mjs', 'tools/ballot-box/source.mjs', 'tools/ballot-box/VERSION',
    'tools/ballot-box/release/updater.mjs', 'tools/ballot-box/release/tar.mjs', 'tools/ballot-box/release/install.sh',
    'tools/ballot-box/release/allowed_signers',
    'tools/ballot-box/release/systemd/ballot-box.service',
    'src/services/ballot/index.ts', 'src/services/ballot/semaphore-16.json', 'src/services/crypto/hpke.ts',
    'src/assets/contracts/sol/ballot/SecretBallot.sol',
  ]) assert.ok(names.includes(need), need);
  assert.ok(!names.some((n) => n.startsWith('public/')), 'no proving files: devices use those, boxes do not');
  assert.ok(!names.some((n) => /\.test\.(ts|mjs)$/.test(n)), 'no tests');
  assert.ok(!names.some((n) => n.startsWith('src/components/') || n.startsWith('src/pages/')), 'no app');
  const pkg = JSON.parse(unpack(tar).find((f) => f.name.endsWith('/package.json') && f.name.split('/').length === 2).data);
  assert.equal(pkg.name, 'gloki-ballot-box');
  assert.ok(!('react' in (pkg.dependencies ?? {})));
});

test('the README names the version a keeper would copy', () => {
  const version = readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim();
  const readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(`V=${version} `), `README.md still says another version than ${version}`);
  assert.ok(readme.includes(`box-v${version}`) && readme.includes(`sign.sh ${version} `));
});
