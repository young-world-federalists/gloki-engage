// The updater's rules (updater.mjs), against a stand-in for GitHub, the box and
// systemd, with real files and real SSH signatures (ssh-keygen).
//   node --test tools/ballot-box/release/updater.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, readlink, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pack } from './tar.mjs';
import { NAMESPACE, compareVersions, machine, runOnce, underLock } from './updater.mjs';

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
    busy: 0, newBusy: 0, check: 0, newStarts: true, parts: {}, newParts: {}, calls: [], partner: null, restarts: 0,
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
        const old = running === '1.0.0';
        const parts = { node: 'ok', client: 'ok', beacon: 'ok', count: 'ok', ...w.parts, ...(old ? {} : w.newParts) };
        if (old ? w.oldOff : !w.newStarts) return Response.json({ ok: false, start: 'failed', version: running }, { status: 503 });
        const fine = Object.values(parts).every((v) => v === 'ok');
        return Response.json({ ok: fine, version: running, started_at: w.now, ...parts }, { status: fine ? 200 : 503 });
      }
      if (partner && url === `${partner}/health`) {
        if (!w.partner) throw new Error('away');
        return Response.json({ ok: true, ...w.partner });
      }
      throw new Error(`unexpected fetch ${url}`);
    },
    run: async (cmd, args, options) => {
      w.calls.push([cmd, ...args].join(' '));
      if (cmd === 'ssh-keygen') return real.run(cmd, args, options);
      if (cmd === 'node' && args[1] === 'busy') return { code: args[0].includes('/current/') ? w.busy : w.newBusy, stdout: '', stderr: '' };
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

test('a release that fails its check is refused before the box is touched, and goes in once the check passes', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.check = 1; // this hour the node, or the daemon, was restarting
  w.now += 3 * DAY;
  const out = await w.run();
  assert.equal(out.status, 'refused');
  assert.match(out.message, /refused: the node speaks API 4/);
  assert.equal(out.since, w.now);
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 0);
  w.now += HOUR;
  assert.equal((await w.run()).since, w.now - HOUR, 'it says since when');
  assert.equal(w.calls.filter((c) => c.startsWith('npm')).length, 1, 'unpacked once, not every hour');
  w.check = 0;
  w.now += HOUR;
  const later = await w.run();
  assert.equal(later.status, 'current');
  assert.equal(later.held_back, undefined);
  assert.equal(await w.running(), '1.0.1');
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

/** The hourly timer, for so many hours; stops early when `until` says so. */
async function hours(w, n, until = () => false) {
  let out;
  for (let i = 0; i < n; i++) {
    w.now += HOUR;
    out = await w.run();
    if (until(out)) return out;
  }
  return out;
}
const both = (w) => ({ alice: w.keys.alice, bob: w.keys.bob });

test('a partner that never updates holds the second box back for a week, no longer', async () => {
  const w = await world({ partner: 'https://partner.test', afterPartner: 24 });
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.partner = { version: '1.0.0', started_at: T0 - DAY };
  w.now = T0 + 48 * HOUR;
  assert.equal((await w.run()).status, 'waiting for partner');
  assert.equal((await hours(w, 7 * 24 - 1)).status, 'waiting for partner');
  assert.equal((await hours(w, 1)).status, 'current');
  assert.equal(await w.running(), '1.0.1');
});

test('after a vote longer than that week, the second box still lets the first go first', async () => {
  const w = await world({ partner: 'https://partner.test', afterPartner: 24 });
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.busy = 3;
  w.partner = { version: '1.0.0', started_at: T0, update: { status: 'waiting for votes', next: '1.0.1' } };
  w.now = T0 + 48 * HOUR;
  assert.equal((await hours(w, 9 * 24)).status, 'waiting for votes', 'and says so, so that its partner knows');
  // The vote ends for both; the first box installs at once, the second a day later.
  w.busy = 0;
  assert.equal((await hours(w, 1)).status, 'waiting for partner');
  w.partner = { version: '1.0.1', started_at: w.now, update: { status: 'current' } };
  assert.equal((await hours(w, 23)).status, 'waiting for partner');
  assert.equal(w.restarts, 0);
  assert.equal((await hours(w, 1)).version, '1.0.1');
});

test('a partner that took the release in the last hours is waited for, also after the week', async () => {
  const w = await world({ partner: 'https://partner.test', afterPartner: 24 });
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.partner = { version: '1.0.0', started_at: T0 };
  w.now = T0 + 48 * HOUR;
  await hours(w, 7 * 24);
  w.partner = { version: '1.0.1', started_at: w.now };
  assert.equal((await hours(w, 5)).status, 'waiting for partner');
  assert.equal(w.restarts, 0);
});

test('what the partner rolled back is not installed here, however long it lasts; the next release is', async () => {
  for (const update of [{ status: 'current', held_back: ['1.0.1'] }, { status: 'rolled back', refused: '1.0.1' }, { status: 'refused', next: '1.0.1' }]) {
    const w = await world({ partner: 'https://partner.test', afterPartner: 24 });
    w.publish(release('1.0.1'), both(w));
    await w.run();
    w.partner = { version: '1.0.0', started_at: T0, update };
    w.now = T0 + 30 * DAY;
    const out = await hours(w, 8 * 24);
    assert.equal(out.status, 'waiting for partner');
    assert.match(out.message, /refused or rolled back 1\.0\.1/);
    assert.equal(await w.running(), '1.0.0');
    w.publish(release('1.0.2'), both(w));
    await hours(w, 1);
    w.now += 3 * DAY;
    w.partner = { version: '1.0.2', started_at: w.now - DAY };
    assert.equal((await hours(w, 1)).version, '1.0.2');
  }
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

test('a box whose node refuses its old client is updated: the new release says whether a vote runs', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.busy = 1; // "this client speaks 3"
  w.parts = { node: 'unreachable', client: 'refused: the node speaks API 4' };
  w.newParts = { node: 'ok', client: 'ok' };
  w.newBusy = 3;
  assert.equal((await w.run()).status, 'waiting for votes');
  w.newBusy = 1;
  const neither = await w.run();
  assert.equal(neither.status, 'error');
  assert.match(neither.message, /neither with the installed version nor with the new one/);
  assert.equal(w.restarts, 0);
  w.newBusy = 0;
  const out = await w.run();
  assert.equal(out.status, 'current');
  assert.equal(await w.running(), '1.0.1');
});

test('the same when the box is off altogether', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.busy = 1;
  w.oldOff = true;
  assert.equal((await w.run()).version, '1.0.1');
});

test('settings that would switch a rule off are refused: nothing is installed', async () => {
  for (const wrong of [{ needed: null }, { needed: 0 }, { needed: '' }, { needed: '2' }, { needed: 1.5 }, { needed: NaN }, { needed: 1 }, { wait_hours: null }, { wait_hours: '48' }, { wait_hours: -1 }, { partner: 'no address' }]) {
    const w = await world();
    Object.assign(w.config, wrong);
    w.publish(release('1.0.1'), 'needed' in wrong ? {} : both(w));
    await w.run();
    w.now += 30 * DAY;
    const out = await w.run();
    assert.equal(out.status, 'error', JSON.stringify(wrong));
    assert.match(out.message, /updates\.json/);
    assert.equal(await w.running(), '1.0.0');
  }
});

test('one signature is enough only where the keeper chose that in so many words', async () => {
  const w = await world();
  Object.assign(w.config, { needed: 1, allow_one_signature: true });
  w.publish(release('1.0.1'), { alice: w.keys.alice });
  await w.run();
  w.now += 3 * DAY;
  assert.equal((await w.run()).version, '1.0.1');
});

test('one key listed under two names, or under a pattern, is one signer', async () => {
  for (const [lines, names] of [[(p) => `alice ${p}\nalice2 ${p}\n`, ['alice', 'alice2']], [(p) => `*@org ${p}\n`, ['a@org', 'b@org']]]) {
    const w = await world();
    await writeFile(w.config.signers, lines((await readFile(`${w.keys.alice}.pub`, 'utf8')).trim()));
    w.publish(release('1.0.1'), Object.fromEntries(names.map((n) => [n, w.keys.alice])));
    const out = await w.run();
    assert.equal(out.status, 'current');
    assert.deepEqual(out.unsigned, ['1.0.1 (1 of 2 signatures)']);
  }
});

test('a release replaced under the same number waits its own 48 hours', async () => {
  const w = await world();
  w.publish(release('1.0.1', { files: { 'x.txt': 'first' } }), both(w));
  await w.run();
  w.now += 60 * HOUR;
  w.releases.length = 0;
  w.publish(release('1.0.1', { files: { 'x.txt': 'other' } }), both(w));
  const out = await w.run();
  assert.equal(out.status, 'waiting');
  assert.equal(out.until, w.now + 48 * HOUR);
  assert.equal(w.restarts, 0);
});

test('releases that come faster than every 48 hours do not starve the box', async () => {
  const w = await world();
  for (let h = 0; h < 10 * 24; h += 6) {
    w.now = T0 + h * HOUR;
    if (h % 36 === 0) w.publish(release(`1.0.${1 + h / 36}`), both(w));
    await w.run();
  }
  // Published every 36 hours; at hour 234 the newest that is 48 hours old is the one of hour 180.
  assert.equal(await w.running(), '1.0.6');
});

test('a box whose daemon or node is not fine is left alone until it is, and the release goes in then', async () => {
  for (const part of ['beacon', 'node']) {
    const w = await world();
    w.publish(release('1.0.1'), both(w));
    await w.run();
    w.now += 3 * DAY;
    w.parts = { [part]: 'unreachable' };
    const out = await w.run();
    assert.equal(out.status, 'waiting for box');
    assert.equal(w.restarts, 0);
    w.parts = {};
    assert.equal((await w.run()).version, '1.0.1');
  }
});

test('a box that already says its count fails can be updated: the release may be the cure', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.parts = { count: 'failing' };
  assert.equal((await w.run()).version, '1.0.1');
  // One that starts to fail with the new version is the release's doing.
  const x = await world();
  x.publish(release('1.0.1'), both(x));
  await x.run();
  x.now += 3 * DAY;
  x.newParts = { count: 'failing' };
  assert.equal((await x.run()).status, 'rolled back');
  assert.deepEqual((await x.run()).held_back, ['1.0.1']);
});

test('a daemon that goes away during the switch does not count against the release, three times at most', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.newParts = { beacon: 'behind (round 1 of 9)' };
  const first = await w.run();
  assert.equal(first.status, 'rolled back');
  assert.equal(first.held_back, undefined);
  assert.match(first.message, /tried again/);
  w.newParts = {};
  assert.equal((await w.run()).version, '1.0.1');

  const x = await world();
  x.publish(release('1.0.1'), both(x));
  await x.run();
  x.now += 3 * DAY;
  x.newParts = { beacon: 'behind (round 1 of 9)' };
  for (let i = 0; i < 3; i++) assert.equal((await x.run()).status, 'rolled back');
  assert.deepEqual((await x.run()).held_back, ['1.0.1']);
  assert.equal(x.restarts, 6);
});

/** Starts a run and leaves it for dead at the first pause of its watch over /health, as a reboot would. */
async function cutShort(w) {
  const { sleep } = w.machine;
  await new Promise((resolve) => {
    w.machine.sleep = () => { resolve(); return new Promise(() => {}); };
    void w.run();
  });
  w.machine.sleep = sleep;
}

test('a server that goes down in the middle of a switch: the next run rolls a broken release back', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.newStarts = false;
  await cutShort(w);
  assert.equal(await w.running(), '1.0.1');
  w.now += HOUR;
  const out = await w.run();
  assert.equal(out.status, 'rolled back');
  assert.equal(await w.running(), '1.0.0');
  assert.deepEqual((await w.run()).held_back, ['1.0.1']);
});

test('the same with a release that works: the next run finishes the switch without a restart', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.newStarts = false; // still starting when the server goes down
  await cutShort(w);
  w.newStarts = true;
  const restarts = w.restarts;
  w.busy = 3; // a vote began meanwhile: nothing here stops the box
  const out = await w.run();
  assert.equal(out.status, 'current');
  assert.equal(out.previous, '1.0.0');
  assert.equal(w.restarts, restarts);
  assert.equal(JSON.parse(await readFile(w.config.state, 'utf8')).switching, undefined);
});

test('a half-done switch is not taken back during a vote, nor while the daemon is the trouble', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  w.newParts = { count: 'failing' };
  await cutShort(w);
  const { restarts } = w;
  w.busy = 3;
  assert.equal((await w.run()).status, 'waiting for votes');
  w.newParts = { beacon: 'unreachable' };
  w.busy = 0;
  assert.equal((await w.run()).status, 'waiting for box');
  assert.equal(w.restarts, restarts);
  w.newParts = {};
  assert.equal((await w.run()).version, '1.0.1');
});

test('a pause set while an update is being prepared is seen before the switch', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.now += 3 * DAY;
  const { run } = w.machine;
  w.machine.run = async (cmd, args, options) => {
    if (cmd === 'npm') await writeFile(w.config.pause_file, '');
    return run(cmd, args, options);
  };
  assert.equal((await w.run()).status, 'paused');
  assert.equal(await w.running(), '1.0.0');
  assert.equal(w.restarts, 0);
});

test('a link left in the box\'s folder does not make root overwrite another file', async () => {
  const w = await world();
  const victim = join(w.dir, 'etc/allowed_signers');
  const before = await readFile(victim, 'utf8');
  await symlink(victim, join(w.config.box_dir, 'update.json.new'));
  await symlink(victim, join(w.config.box_dir, 'update.json'));
  await w.run();
  assert.equal(await readFile(victim, 'utf8'), before);
  assert.equal((await w.shown()).status, 'current');
  assert.deepEqual((await readdir(w.config.box_dir)).sort(), ['update.json', 'update.json.new'], 'and nothing of its own is left behind');
});

test('notes that cannot be read stop the updater: it could install again what it rolled back', async () => {
  const w = await world();
  w.publish(release('1.0.1'), both(w));
  await w.run();
  w.newStarts = false;
  w.now += 3 * DAY;
  assert.equal((await w.run()).status, 'rolled back');
  for (const damaged of ['', '{"seen":', '{"seen":{},"bad":null}']) {
    await writeFile(w.config.state, damaged);
    w.now += 3 * DAY;
    assert.equal((await w.run()).status, 'error');
    assert.equal((await w.shown()).status, 'error');
    assert.equal(await readFile(w.config.state, 'utf8'), damaged, 'left for the keeper to look at');
  }
  assert.equal(w.restarts, 2);
});

test('an updater that fails says so in /health, and since when', async () => {
  const w = await world();
  const { fetch } = w.machine;
  w.machine.fetch = async (url) => { if (url === w.config.releases) throw new Error('no network'); return fetch(url); };
  const first = await w.run();
  assert.equal(first.status, 'error');
  w.now += 5 * HOUR;
  const later = await w.run();
  assert.equal(later.since, T0);
  assert.equal(later.at, T0 + 5 * HOUR);
  w.machine.fetch = fetch;
  assert.equal((await w.run()).since, undefined);
});

test('node and npm are found when the PATH does not name them', async () => {
  const { PATH } = process.env;
  process.env.PATH = '/usr/sbin:/sbin';
  try {
    assert.equal((await machine().run('node', ['--version'])).stdout.trim(), process.version);
    assert.equal((await machine().run('npm', ['--version'])).code, 0);
  } finally {
    process.env.PATH = PATH;
  }
});

test('a roll-back cut short before its restart: the stand-in of the version that cannot start is restarted too', async () => {
  const w = await world();
  // As goBack leaves it on disk when it is stopped right after it moved the link back.
  await writeFile(w.config.state, JSON.stringify({ seen: {}, bad: ['1.0.1'], switching: { version: '1.0.1', id: 'x', from: '1.0.0', previous: join(w.config.home, 'releases/1.0.0'), was_up: true, before: [] } }));
  const { fetch } = w.machine;
  w.machine.fetch = async (url) => (url === w.config.health && w.restarts === 0 ? Response.json({ ok: false, start: 'failed', version: '1.0.1' }, { status: 503 }) : fetch(url));
  const out = await w.run();
  assert.equal(out.status, 'rolled back');
  assert.equal(w.restarts, 1);
});

test('one run at a time: a second finds the lock taken and does nothing, and the lock goes with its holder', { skip: process.platform !== 'linux' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'updater-lock-'));
  const lock = join(dir, 'state/lock');
  const touch = (name) => underLock(lock, 'touch', [join(dir, name)]);
  assert.equal(touch('a'), 0);
  assert.equal(underLock(lock, 'bash', ['-c', '[ "$GLOKI_BOX_LOCKED" = 1 ] && exit 2']), 2, 'the command\'s own exit code');
  const holder = spawn('flock', [lock, 'bash', '-c', 'echo held; exec sleep 60'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
  await new Promise((resolve) => holder.stdout.once('data', resolve));
  assert.equal(touch('b'), 0);
  process.kill(-holder.pid, 'SIGKILL');
  await new Promise((resolve) => holder.once('exit', resolve));
  assert.equal(touch('c'), 0);
  assert.deepEqual((await readdir(dir)).sort(), ['a', 'c', 'state']);
});

test('two boxes of a pair set the same way install nothing, and say what to change; set opposite ways they go on', async () => {
  for (const [afterPartner, order, cure] of [[24, 'second', /install\.sh again with --first/], [0, 'first', /install\.sh again with --second/]]) {
    const w = await world({ partner: 'https://box2.test', afterPartner });
    w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
    assert.equal((await w.run()).order, order, 'each box says which it is');
    // The partner is set the same way: without this check both would install in the same hour
    // (two "first" boxes now, two "second" ones when their week of waiting ends).
    w.partner = { version: '1.0.0', started_at: T0 - 30 * DAY, update: { status: 'waiting', version: '1.0.0', order } };
    for (const later of [48 * HOUR, 30 * DAY]) {
      w.now = T0 + later;
      const out = await w.run();
      assert.equal(out.status, 'error');
      assert.match(out.message, cure);
      assert.equal(await w.running(), '1.0.0');
    }
    assert.equal(w.restarts, 0);
    // One keeper changes theirs: the pair goes on as usual.
    w.partner.update.order = order === 'first' ? 'second' : 'first';
    if (order === 'second') Object.assign(w.partner, { version: '1.0.1', started_at: w.now - 25 * HOUR });
    assert.equal((await w.run()).status, 'current');
    assert.equal(await w.running(), '1.0.1');
  }
  // A partner from before this check says no order: nothing changes for it.
  const w = await world({ partner: 'https://box2.test', afterPartner: 0 });
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  w.partner = { version: '1.0.0', started_at: T0, update: { status: 'current', version: '1.0.0' } };
  w.now = T0 + 48 * HOUR;
  assert.equal((await w.run()).status, 'current');
  assert.equal(await w.running(), '1.0.1');
});

test('a PAUSE made as a folder is a pause too', async () => {
  const w = await world();
  w.publish(release('1.0.1'), { alice: w.keys.alice, bob: w.keys.bob });
  await w.run();
  await mkdir(w.config.pause_file);
  w.now = T0 + 48 * HOUR;
  assert.equal((await w.run()).status, 'paused');
  assert.equal(await w.running(), '1.0.0');
});
