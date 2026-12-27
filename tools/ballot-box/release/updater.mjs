// The ballot box's updater: a box installed once keeps itself up to date, and
// no one person can change what it runs. Not audited.
//
//   node updater.mjs run    [config]     (what the hourly timer runs, as root)
//   node updater.mjs status [config]     (what it would do now, and why; changes nothing)
//
// config: /etc/gloki-box/updates.json (README.md in this folder says what it holds).
//
// It installs a release only when all of these hold:
//
//   1. Enough people signed it. The manifest (build.mjs) carries the release's
//      checksum; each signer rebuilds the release from its commit, checks that
//      the bytes match, and signs the manifest with their own SSH key
//      (sign.sh). The keys and how many are needed are set on this server at
//      install (/etc/gloki-box): a release cannot change them.
//   2. It is newer than what runs, and was not rolled back here before.
//   3. It has been out for `wait_hours` (48) since this box first saw it
//      signed: time for anyone to see it and for a keeper to pause.
//   4. One box at a time: a box with a `partner` waits until the partner has
//      run it, healthy, for `after_partner_hours` (24); a box set to go first
//      (after_partner_hours 0) does not. After `partner_wait_days` (7) it stops
//      waiting for a partner that never updates (its keeper may have paused).
//   5. No vote the box carries is open or being counted (box.mjs busy). If
//      that holds it back for `vote_wait_days` (14), /health says so and the
//      watcher tells the keeper.
//   6. The new version passes `box.mjs check` (it would start, its node serves
//      its ibc client, its daemon serves its chain) before the box is touched.
//
// Then it switches the box to the new version and restarts it; if /health
// does not answer ok with the new version within two minutes, it switches
// back, restarts, and never tries that version again by itself.
//
// A keeper pauses all of this with `touch /etc/gloki-box/PAUSE` and resumes
// by deleting the file. What the updater last did is in the box's /health
// (`update`), so the watcher can see it from outside.
import { execFile as execFileCb } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { chmod, mkdir, readFile, readlink, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { unpack } from './tar.mjs';

const execFile = promisify(execFileCb);
export const NAME = 'gloki-ballot-box';
export const NAMESPACE = 'gloki-ballot-box'; // ssh-keygen -Y sign -n: a signature made for something else does not count here

export const DEFAULTS = {
  releases: 'https://api.github.com/repos/young-world-federalists/gloki-engage/releases?per_page=30',
  signers: '/etc/gloki-box/allowed_signers',
  needed: 2,
  wait_hours: 48,
  partner: '',
  after_partner_hours: 24,
  partner_wait_days: 7,
  vote_wait_days: 14,
  box_dir: '/var/lib/ballot-box',
  home: '/opt/gloki-ballot-box',
  service: 'ballot-box',
  box_user: 'ballot-box',
  health: 'http://127.0.0.1:8090/health',
  pause_file: '/etc/gloki-box/PAUSE',
  state: '/var/lib/gloki-box-updater/state.json',
  health_wait_s: 120,
};

const HOUR = 3600;
const DAY = 24 * HOUR;

// ─── Versions ────────────────────────────────────────────────────────────────

export const parseVersion = (v) => {
  const m = /^([0-9]+)\.([0-9]+)\.([0-9]+)$/.exec(String(v ?? '').trim());
  return m ? m.slice(1).map(Number) : null;
};
/** a > b: 1, a < b: -1, equal: 0. */
export const compareVersions = (a, b) => {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
};

// ─── What a machine does, kept apart so that tests can stand in for it ───────

/** The real machine. Tests pass their own. */
export function machine() {
  return {
    now: () => Math.floor(Date.now() / 1000),
    fetch: (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(60_000), headers: { 'user-agent': 'gloki-ballot-box-updater', ...(options.headers ?? {}) } }),
    run: async (cmd, args, { user, input, cwd } = {}) => {
      const [file, argv] = user ? ['runuser', ['-u', user, '--', cmd, ...args]] : [cmd, args];
      try {
        const child = execFile(file, argv, { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60_000, env: { ...process.env, npm_config_update_notifier: 'false' } });
        if (input !== undefined) child.child.stdin.end(input);
        const { stdout, stderr } = await child;
        return { code: 0, stdout, stderr };
      } catch (err) {
        return { code: typeof err.code === 'number' ? err.code : 1, stdout: err.stdout ?? '', stderr: err.stderr ?? String(err.message) };
      }
    },
    sleep: (s) => new Promise((r) => setTimeout(r, s * 1000)),
    exists: async (path) => readFile(path).then(() => true, () => false),
    readText: (path) => readFile(path, 'utf8'),
    readlink,
    write: async (path, data, mode) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.new`, data, mode ? { mode } : undefined);
      await rename(`${path}.new`, path);
    },
    mkdir: (path) => mkdir(path, { recursive: true }),
    rm: (path) => rm(path, { recursive: true, force: true }),
    rename,
    symlink,
    readdir: (path) => readdir(path).catch(() => []),
    chmod,
  };
}

// ─── Signatures ──────────────────────────────────────────────────────────────

/**
 * Who signed the manifest, among the allowed signers: their names, each once.
 * `sigs` maps a signer's name (from the file name ballot-box-<v>.json.<name>.sig)
 * to the signature's text. Checked with ssh-keygen against the allowed signers
 * file, for this namespace only.
 */
export async function signersOf(manifest, sigs, signersFile, m, scratch) {
  const ok = [];
  for (const [who, sig] of Object.entries(sigs)) {
    if (!/^[A-Za-z0-9._@-]{1,64}$/.test(who)) continue;
    const sigPath = join(scratch, `check-${process.pid}-${who}.sig`);
    await m.write(sigPath, sig);
    try {
      const out = await m.run('ssh-keygen', ['-Y', 'verify', '-f', signersFile, '-I', who, '-n', NAMESPACE, '-s', sigPath], { input: manifest });
      if (out.code === 0) ok.push(who);
    } finally {
      await m.rm(sigPath);
    }
  }
  return [...new Set(ok)];
}

// ─── Releases ────────────────────────────────────────────────────────────────

async function getJson(m, url) {
  const res = await m.fetch(url, { headers: { accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

async function getBytes(m, url, most = 64 * 1024 * 1024) {
  const res = await m.fetch(url, { headers: { accept: 'application/octet-stream' } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > most) throw new Error(`${url} is too large`);
  return bytes;
}

/**
 * The newest release that is newer than `installed`, not refused here
 * before, and signed by enough of the allowed signers: { version, manifest
 * (text), meta (parsed), tarUrl, signers } or null. Releases with too few
 * signatures are skipped, and named in `unsigned`.
 */
export async function newestSigned(config, installed, bad, m) {
  const list = await getJson(m, config.releases);
  const found = [];
  for (const r of Array.isArray(list) ? list : []) {
    const version = /^box-v([0-9]+\.[0-9]+\.[0-9]+)$/.exec(r?.tag_name ?? '')?.[1];
    if (!version || r.draft || r.prerelease) continue;
    if (installed && compareVersions(version, installed) <= 0) continue;
    if (bad.includes(version)) continue;
    found.push({ version, assets: Array.isArray(r.assets) ? r.assets : [] });
  }
  found.sort((a, b) => compareVersions(b.version, a.version));
  const unsigned = [];
  for (const { version, assets } of found) {
    const base = `ballot-box-${version}`;
    const asset = (name) => assets.find((a) => a?.name === name)?.browser_download_url;
    const manifestUrl = asset(`${base}.json`);
    const tarUrl = asset(`${base}.tar`);
    if (!manifestUrl || !tarUrl) continue;
    const manifest = (await getBytes(m, manifestUrl, 64 * 1024)).toString('utf8');
    let meta;
    try {
      meta = JSON.parse(manifest);
    } catch {
      continue;
    }
    if (meta?.name !== NAME || meta.version !== version || meta.tar !== `${base}.tar` || !/^[0-9a-f]{64}$/.test(meta.sha256 ?? '')) continue;
    const sigs = {};
    for (const a of assets) {
      const who = a?.name?.startsWith(`${base}.json.`) && a.name.endsWith('.sig') ? a.name.slice(`${base}.json.`.length, -'.sig'.length) : null;
      if (who) sigs[who] = (await getBytes(m, a.browser_download_url, 16 * 1024)).toString('utf8');
    }
    const signers = await signersOf(manifest, sigs, config.signers, m, dirname(config.state));
    if (signers.length >= config.needed) return { version, manifest, meta, tarUrl, signers, unsigned };
    unsigned.push(`${version} (${signers.length} of ${config.needed} signatures)`);
  }
  return { unsigned };
}

// ─── State ───────────────────────────────────────────────────────────────────

async function loadState(config, m) {
  try {
    return { seen: {}, bad: [], ...JSON.parse(await m.readText(config.state)) };
  } catch {
    return { seen: {}, bad: [] };
  }
}

/** What the box shows in its /health as `update`: no paths, no keys. */
async function tell(config, m, state, update) {
  state.update = { ...update, at: m.now() };
  await m.write(config.state, JSON.stringify(state, null, 2) + '\n');
  await m.write(join(config.box_dir, 'update.json'), JSON.stringify(state.update) + '\n', 0o644);
  return state.update;
}

const currentDir = (config) => join(config.home, 'current');
const boxScript = (dir) => join(dir, 'tools/ballot-box/box.mjs');

async function installedVersion(config, m) {
  try {
    return (await m.readText(join(currentDir(config), 'tools/ballot-box/VERSION'))).trim();
  } catch {
    return null;
  }
}

async function partnerHealth(config, m) {
  try {
    const res = await m.fetch(`${config.partner.replace(/\/+$/, '')}/health`, { headers: { accept: 'application/json' } });
    return { status: res.status, body: await res.json() };
  } catch {
    return null;
  }
}

async function healthOf(config, m) {
  try {
    const res = await m.fetch(config.health, { headers: { accept: 'application/json' } });
    return { status: res.status, body: await res.json() };
  } catch {
    return null;
  }
}

/** Points `current` at `target` in one step: a box never starts from half a switch. */
async function pointCurrent(config, m, target) {
  const link = currentDir(config);
  await m.rm(`${link}.new`);
  await m.symlink(target, `${link}.new`);
  await m.rename(`${link}.new`, link);
}

// ─── One run ─────────────────────────────────────────────────────────────────

/**
 * Looks once, and installs if every rule allows it. With `dryRun` it only
 * says what it would do. Returns the `update` it reports.
 */
export async function runOnce(config, m = machine(), { dryRun = false } = {}) {
  config = { ...DEFAULTS, ...config };
  const state = await loadState(config, m);
  const report = (update) => (dryRun ? { ...update, dry_run: true } : tell(config, m, state, update));
  const installed = await installedVersion(config, m);
  if (await m.exists(config.pause_file)) return report({ status: 'paused', version: installed });
  if (!installed) return report({ status: 'error', version: null, message: 'no installed release found (run install.sh first)' });

  let pick;
  try {
    pick = await newestSigned(config, installed, state.bad, m);
  } catch (err) {
    return report({ status: 'error', version: installed, message: `could not read the releases: ${String(err.message).slice(0, 200)}` });
  }
  // A newer release this box refused or rolled back stays named until a later one goes in: the watcher may
  // look only every half hour, and must not miss it because the next run found nothing else to do.
  const heldBack = state.bad.filter((v) => parseVersion(v) && compareVersions(v, installed) > 0);
  if (!pick.version) return report({ status: 'current', version: installed, ...(heldBack.length ? { held_back: heldBack } : {}), ...(pick.unsigned.length ? { unsigned: pick.unsigned } : {}) });
  const { version } = pick;
  const t = m.now();

  // 3. Out long enough.
  state.seen[version] ??= t;
  const ready = state.seen[version] + config.wait_hours * HOUR;
  if (t < ready) return report({ status: 'waiting', version: installed, next: version, until: ready, signed_by: pick.signers });

  // 4. One box at a time.
  if (config.partner && config.after_partner_hours > 0) {
    const giveUp = ready + config.partner_wait_days * DAY;
    const p = await partnerHealth(config, m);
    const theirs = p?.body?.version;
    const since = Number(p?.body?.started_at);
    const partnerDone = p?.status === 200 && p.body?.ok === true && typeof theirs === 'string' && parseVersion(theirs) && compareVersions(theirs, version) >= 0
      && Number.isFinite(since) && t - since >= config.after_partner_hours * HOUR;
    if (!partnerDone && t < giveUp) return report({ status: 'waiting for partner', version: installed, next: version, until: giveUp });
  }

  // 5. No vote running.
  const busyNow = async () => m.run('node', [boxScript(currentDir(config)), 'busy', config.box_dir], { user: config.box_user, cwd: currentDir(config) });
  let busy = await busyNow();
  if (busy.code === 3) {
    state.votes_since ??= t;
    const tooLong = t - state.votes_since >= config.vote_wait_days * DAY;
    return report({ status: tooLong ? 'held by votes' : 'waiting for votes', version: installed, next: version, since: state.votes_since });
  }
  delete state.votes_since;
  if (busy.code !== 0) return report({ status: 'error', version: installed, next: version, message: 'could not tell whether a vote is running; nothing was changed' });
  if (dryRun) return report({ status: 'would install', version: installed, next: version, signed_by: pick.signers });

  // Fetch, check, unpack, install its packages.
  const tar = await getBytes(m, pick.tarUrl);
  if (tar.length !== pick.meta.size || createHash('sha256').update(tar).digest('hex') !== pick.meta.sha256) {
    return report({ status: 'error', version: installed, next: version, message: 'the downloaded release does not match its signed checksum; nothing was changed' });
  }
  const releases = join(config.home, 'releases');
  const part = join(releases, `${version}.part`);
  const target = join(releases, version);
  const top = `ballot-box-${version}/`;
  await m.rm(part);
  for (const f of unpack(tar)) {
    if (!f.name.startsWith(top)) throw new Error('the release holds a file outside its folder');
    const path = join(part, f.name.slice(top.length));
    await m.mkdir(dirname(path));
    await m.write(path, f.data, f.mode);
  }
  const npm = await m.run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: part });
  if (npm.code !== 0) {
    await m.rm(part);
    return report({ status: 'error', version: installed, next: version, message: 'npm ci failed for the new release; nothing was changed (it tries again next hour)' });
  }
  await m.rm(target);
  await m.rename(part, target);

  // 6. Would it start?
  const check = await m.run('node', [boxScript(target), 'check', config.box_dir], { user: config.box_user, cwd: target });
  if (check.code !== 0) {
    state.bad.push(version);
    return report({ status: 'refused', version: installed, next: version, message: `the new release failed its check before the box was touched: ${check.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join(' ').slice(0, 300)}` });
  }
  busy = await busyNow();
  if (busy.code !== 0) return report({ status: busy.code === 3 ? 'waiting for votes' : 'error', version: installed, next: version, since: t });

  // Switch, restart, watch.
  const previous = await m.readlink(currentDir(config)).catch(() => null);
  await pointCurrent(config, m, target);
  await m.run('systemctl', ['restart', config.service]);
  for (let waited = 0; waited <= config.health_wait_s; waited += 5) {
    const h = await healthOf(config, m);
    if (h?.status === 200 && h.body?.ok === true && h.body.version === version) {
      await prune(config, m, [version, previous && previous.split('/').pop()]);
      return report({ status: 'current', version, previous: installed, installed_at: m.now(), signed_by: pick.signers });
    }
    await m.sleep(5);
  }
  // Back to what ran before, and this version is not tried again here by itself.
  state.bad.push(version);
  if (previous) await pointCurrent(config, m, previous);
  await m.run('systemctl', ['restart', config.service]);
  return report({ status: 'rolled back', version: installed, refused: version, message: `${version} did not answer ok within ${config.health_wait_s} s; the box runs ${installed} again` });
}

/** Keeps the releases named, and the two newest others; removes the rest. */
async function prune(config, m, keep) {
  const releases = join(config.home, 'releases');
  const all = (await m.readdir(releases)).filter((n) => parseVersion(n)).sort((a, b) => compareVersions(b, a));
  const kept = new Set([...keep.filter(Boolean), ...all.slice(0, 2)]);
  for (const name of all) if (!kept.has(name)) await m.rm(join(releases, name));
}

// ─── Command line ────────────────────────────────────────────────────────────

// Run as a program, also through a link (the installer starts the box as /opt/gloki-ballot-box/current/…,
// a link to the release's folder): Node names a module by its real path, so the path given is resolved first.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [command, file = '/etc/gloki-box/updates.json'] = process.argv.slice(2);
  if (command !== 'run' && command !== 'status') {
    console.error('usage: updater.mjs run|status [config]');
    process.exit(2);
  }
  const config = JSON.parse(await readFile(file, 'utf8'));
  const out = await runOnce(config, machine(), { dryRun: command === 'status' });
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.status === 'error' || out.status === 'rolled back' || out.status === 'refused' ? 1 : 0);
}
