// The updater's rules (updater.mjs), against a stand-in for GitHub, the box and
// systemd, with real files and real SSH signatures (ssh-keygen).
//   node --test tools/ballot-box/release/updater.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readlink, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pack } from './tar.mjs';
import { NAMESPACE, compareVersions, machine, runOnce } from './updater.mjs';

const T0 = 1_800_000_000;
const HOUR = 3600;
const DAY = 24 * HOUR;

function keygen(dir, who) {
  const path = join(dir, who);
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', who, '-f', path]);
  return path;
}

function sign(dir, key, text, namespace = NAMESPACE) {
  const file = join(dir, `m-${Math.random().toString(36).slice(2)}.json`);
  execFileSync('bash', ['-c', `cat > "${file}"`], { input: text });
  execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-f', key, '-n', namespace, file]);
  return execFileSync('cat', [`${file}.sig`]).toString('utf8');
}

function release(version, { files = {} } = {}) {
  const top = `ballot-box-${version}`;
  const tar = pack([
    { name: `${top}/tools/ballot-box/VERSION`, data: Buffer.from(`${version}\n`) },
    { name: `${top}/tools/ballot-box/box.mjs`, data: Buffer.from('// box\n') },
    { name: `${top}/package.json`, data: Buffer.from('{}\n') },
    ...Object.entries(files).map(([name, data]) => ({ name: `${top}/${name}`, data: Buffer.from(data) })),
  ]);
  const manifest = JSON.stringify({ name: 'gloki-ballot-box', version, commit: 'c'.repeat(40), tar: `${top}.tar`, sha256: createHash('sha256').update(tar).digest('hex'), size: tar.length, ibc_client: '0.3.0', node: '>=22.18' }, null, 2) + '\n';
  return { version, tar, manifest };
}

/** A server with release 1.0.0 installed, two allowed signers, and stand-ins for everything outside. */
async function world({ partner = '', afterPartner = 0 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'updater-'));
  const keys = join(dir, 'keys');
  await mkdir(keys);
  const alice = keygen(keys, 'alice');
  const bob = keygen(keys, 'bob');
  const mallory = keygen(keys, 'mallory');
  await mkdir(join(dir, 'etc'));
  const pub = async (k) => (await readFile(`${k}.pub`, 'utf8')).trim();
  await writeFile(join(dir, 'etc/allowed_signers'), `alice namespaces="${NAMESPACE}" ${await pub(alice)}\nbob namespaces="${NAMESPACE}" ${await pub(bob)}\n`);
  const home = join(dir, 'opt');
  await mkdir(join(home, 'releases/1.0.0/tools/ballot-box'), { recursive: true });
  await writeFile(join(home, 'releases/1.0.0/tools/ballot-box/VERSION'), '1.0.0\n');
  await symlink(join(home, 'releases/1.0.0'), join(home, 'current'));
  await mkdir(join(dir, 'box'));
  await mkdir(join(dir, 'state'));
  const config = {
    releases: 'https://gh.test/releases', signers: join(dir, 'etc/allowed_signers'), needed: 2, wait_hours: 48,
    partner, after_partner_hours: afterPartner, partner_wait_days: 7, vote_wait_days: 14,
    box_dir: join(dir, 'box'), home, service: 'ballot-box', box_user: '', health: 'http://box.local/health',
    pause_file: join(dir, 'etc/PAUSE'), state: join(dir, 'state/state.json'), health_wait_s: 10,
  };
  const w = {
    dir, config, keys: { alice, bob, mallory }, now: T0, releases: [], assets: new Map(),
    busy: 0, check: 0, newStarts: true, partner: null, restarts: 0,
  };
  /** Publishes a release with signatures by these keys (name → key path; a name may carry someone else's key). */
  w.publish = (rel, signedBy = {}, { namespace } = {}) => {
    const base = `ballot-box-${rel.version}`;
    const assets = [];
    const add = (name, data) => { w.assets.set(`https://gh.test/a/${name}`, Buffer.from(data)); assets.push({ name, browser_download_url: `https://gh.test/a/${name}` }); };
    add(`${base}.tar`, rel.tar);
    add(`${base}.json`, rel.manifest);
    for (const [who, key] of Object.entries(signedBy)) add(`${base}.json.${who}.sig`, sign(keys, key, rel.manifest, namespace));
    w.releases.push({ tag_name: `box-v${rel.version}`, draft: false, prerelease: false, assets });
  };
  const real = machine();
  w.machine = {
    ...real,
    now: () => w.now,
    sleep: async () => { w.now += 5; },
    fetch: async (url) => {
      if (url === config.releases) return Response.json(w.releases);
      if (w.assets.has(url)) return new Response(w.assets.get(url));
      if (url === config.health) {
        const running = (await readFile(join(home, 'current/tools/ballot-box/VERSION'), 'utf8')).trim();
        const fine = running === '1.0.0' || w.newStarts;
        return Response.json({ ok: fine, version: running, started_at: w.now }, { status: fine ? 200 : 503 });
      }
      if (partner && url === `${partner}/health`) {
        if (!w.partner) throw new Error('away');
        return Response.json({ ok: true, ...w.partner });
      }
      throw new Error(`unexpected fetch ${url}`);
    },
    run: async (cmd, args, options) => {
      if (cmd === 'ssh-keygen') return real.run(cmd, args, options);
      if (cmd === 'node' && args[1] === 'busy') return { code: w.busy, stdout: '', stderr: '' };
      if (cmd === 'node' && args[1] === 'check') return { code: w.check, stdout: w.check ? 'FAIL  client: refused: the node speaks API 4\n' : 'ok  all\n', stderr: '' };
      if (cmd === 'npm') return { code: 0, stdout: '', stderr: '' };
      if (cmd === 'systemctl') { w.restarts += 1; return { code: 0, stdout: '', stderr: '' }; }
      throw new Error(`unexpected run ${cmd} ${args.join(' ')}`);
    },
  };
  w.run = () => runOnce(config, w.machine);
  w.running = async () => (await readFile(join(home, 'current/tools/ballot-box/VERSION'), 'utf8')).trim();
  w.shown = async () => JSON.parse(await readFile(join(dir, 'box/update.json'), 'utf8'));
  return w;
}

test('versions compare as numbers', () => {
  assert.equal(compareVersions('1.0.10', '1.0.9'), 1);
  assert.equal(compareVersions('1.2.0', '1.10.0'), -1);
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
});

test('a release signed by both waits two days, then installs, restarts the box, and says so', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  const first = await w.run();
  assert.equal(first.status, 'waiting');
  assert.equal(first.until, T0 + 48 * HOUR);
  assert.deepEqual(first.signed_by.sort(), ['alice', 'bob']);
  w.now = T0 + 47 * HOUR;
  assert.equal((await w.run()).status, 'waiting');
  assert.equal(w.restarts, 0);
  w.now = T0 + 48 * HOUR;
  const done = await w.run();
  assert.equal(done.status, 'current');
  assert.equal(done.version, '1.0.1');
  assert.equal(done.previous, '1.0.0');
  assert.equal(await w.running(), '1.0.1');
  assert.equal(w.restarts, 1);
  assert.equal((await w.shown()).status, 'current');
  // Nothing newer: it stays.
  assert.equal((await w.run()).status, 'current');
  assert.equal(w.restarts, 1);
});

test('one signature is not enough, nor one person signing twice, nor a key not on the list', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice });
  w.publish(release('1.0.2'), { alice: w.keys.alice, bob: w.keys.alice });
  w.publish(release('1.0.3'), { alice: w.keys.alice, mallory: w.keys.mallory });
  w.now = T0 + 30 * DAY;
  await w.run();
  w.now += 30 * DAY;
  const out = await w.run();
  assert.equal(out.status, 'current');
  assert.equal(out.version, '1.0.0');
  assert.equal(out.unsigned.length, 3);
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 0);
});

test('a signature made for something else than box releases does not count', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob }, { namespace: 'file' });
  w.now = T0 + 30 * DAY;
  await w.run();
  w.now += 3 * DAY;
  assert.equal((await w.run()).status, 'current');
  assert.equal(await w.running(), '1.0.0');
});

test('an older or equal release is never installed', async () => {
  const w = await world();
  w.publish(release('0.9.0'), { alice: w.keys.alice, bob: w.keys.bob });
  w.publish(release('1.0.0'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.now += 30 * DAY;
  assert.equal((await w.run()).status, 'current');
  assert.equal(w.restarts, 0);
});

test('a release whose bytes do not match its signed checksum changes nothing', async () => {
  const w = await world();
  const rel = release('1.0.1');
  w.publish(rel, { alice: w.keys.alice, bob: w.keys.bob });
  w.assets.set('https://gh.test/a/ballot-box-1.0.1.tar', Buffer.concat([rel.tar.subarray(0, rel.tar.length - 1), Buffer.from([1])]));
  await w.run();
  w.now += 3 * DAY;
  const out = await w.run();
  assert.equal(out.status, 'error');
  assert.match(out.message, /does not match its signed checksum/);
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 0);
});

test('while a vote runs it waits; after two weeks of that, it says so loudly', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.busy = 3;
  w.now += 3 * DAY;
  assert.equal((await w.run()).status, 'waiting for votes');
  w.now += 14 * DAY;
  assert.equal((await w.run()).status, 'held by votes');
  assert.equal(w.restarts, 0);
  w.busy = 0;
  assert.equal((await w.run()).status, 'current');
  assert.equal(await w.running(), '1.0.1');
});

test('a release that fails its check is refused before the box is touched, and not tried again', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.check = 1;
  w.now += 3 * DAY;
  const out = await w.run();
  assert.equal(out.status, 'refused');
  assert.match(out.message, /refused: the node speaks API 4/);
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 0);
  w.check = 0;
  assert.equal((await w.run()).status, 'current');
  assert.equal(await w.running(), '1.0.0');
});

test('a release that does not come up healthy is rolled back by itself, and not tried again', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.newStarts = false;
  w.now += 3 * DAY;
  const out = await w.run();
  assert.equal(out.status, 'rolled back');
  assert.equal(out.refused, '1.0.1');
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 2);
  assert.equal((await w.shown()).status, 'rolled back');
  w.newStarts = true;
  const after = await w.run();
  assert.equal(after.status, 'current');
  assert.deepEqual(after.held_back, ['1.0.1'], 'the roll-back stays named for the watcher');
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 2);
  // A later release, signed, goes in as usual.
  w.publish(release('1.0.2'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.now += 3 * DAY;
  const later = await w.run();
  assert.equal(later.version, '1.0.2');
  assert.equal(later.held_back, undefined, 'a later release that went in clears it');
});

test('a keeper pauses everything with one file', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await writeFile(w.config.pause_file, '');
  w.now += 30 * DAY;
  assert.equal((await w.run()).status, 'paused');
  assert.equal((await w.shown()).status, 'paused');
  assert.equal(await w.running(), '1.0.0');
});

test('the second box of a pair waits until the first has run the release well for a day', async () => {
  const w = await world({ partner: 'https://partner.test', afterPartner: 24 });
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.now = T0 + 48 * HOUR;
  w.partner = { version: '1.0.0', started_at: T0 - DAY };
  assert.equal((await w.run()).status, 'waiting for partner');
  w.partner = { version: '1.0.1', started_at: w.now };
  w.now += 23 * HOUR;
  assert.equal((await w.run()).status, 'waiting for partner');
  w.now += HOUR;
  assert.equal((await w.run()).status, 'current');
  assert.equal(await w.running(), '1.0.1');
});

test('a partner that never updates holds the second box back for a week, no longer', async () => {
  const w = await world({ partner: 'https://partner.test', afterPartner: 24 });
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.partner = { version: '1.0.0', started_at: T0 - DAY };
  w.now = T0 + 48 * HOUR + 7 * DAY - 1;
  assert.equal((await w.run()).status, 'waiting for partner');
  w.now += 1;
  assert.equal((await w.run()).status, 'current');
});

test('what the release holds is unpacked inside its own folder only', async () => {
  const w = await world();
  w.publish(release('1.0.1', { files: { 'tools/ballot-box/README.md': 'hello' } }), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.now += 3 * DAY;
  await w.run();
  assert.equal(await readFile(join(w.config.home, 'releases/1.0.1/tools/ballot-box/README.md'), 'utf8'), 'hello');
  assert.equal(await readlink(join(w.config.home, 'current')), join(w.config.home, 'releases/1.0.1'));
});
