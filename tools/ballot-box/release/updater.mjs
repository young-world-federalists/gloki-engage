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
//      signed: time for anyone to see it and for a keeper to pause. The clock
//      belongs to the signed manifest, not to the version number. Of several
//      releases, the newest that has waited long enough goes in.
//   4. One box at a time: a box with a `partner` waits until the partner has
//      run it, healthy, for `after_partner_hours` (24); a box set to go first
//      (after_partner_hours 0) does not. After `partner_wait_days` (7) it stops
//      waiting for a partner that never updates (its keeper may have paused);
//      days on which a vote holds either box back do not count. What the
//      partner refused or rolled back is not installed here either. Each box
//      says in its /health whether it goes first or second (`order`); two boxes
//      of a pair set the same way would update in the same hour, so neither
//      installs anything until one keeper changes it.
//   5. No vote the box carries is open or being counted (box.mjs busy). If
//      that holds it back for `vote_wait_days` (14), /health says so and the
//      watcher tells the keeper. When the installed version cannot tell (its
//      node may refuse its old client: an update is then the cure), the new
//      release is asked instead; when neither can tell, nothing is changed.
//   6. The box's node and drand daemon are fine, or the box is not running
//      anyway: at a bad moment nobody can tell whether a new version works.
//   7. The new version passes `box.mjs check` (it would start, its node serves
//      its ibc client, its daemon serves its chain) before the box is touched.
//      If not, it is asked again an hour later: the trouble may be elsewhere.
//
// Then it switches the box to the new version and restarts it; if /health
// does not answer ok with the new version within two minutes, it switches
// back and restarts. It never tries that version again by itself, unless what
// failed was the node or the daemon next to the box and not the version. A
// switch cut short (a reboot) is finished, or taken back, by the next run.
//
// A keeper pauses all of this with `touch /etc/gloki-box/PAUSE` and resumes
// by deleting the file. What the updater last did is in the box's /health
// (`update`), so the watcher can see it from outside.
import { execFile as execFileCb, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, realpathSync } from 'node:fs';
import { mkdir, open, readFile, readlink, readdir, rename, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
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
  allow_one_signature: false, // true: this keeper chose, in so many words, that one signature is enough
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

/** Held by an updater run and by install.sh, from start to end: two at once could each take the other's switch for a failure. */
const LOCK = '/var/lib/gloki-box-updater/lock';
const LOCK_TAKEN = 75; // what flock answers when another run holds it

/**
 * Runs this same command again under flock(1), which lets go of the lock when
 * the command ends, however it ends. Returns its exit code; a run that finds
 * the lock taken does nothing, and that is no failure. LOCK_TAKEN is told
 * apart from the command's own codes (0, 1, 2).
 */
export function underLock(lock, command, args, env = process.env) {
  mkdirSync(dirname(lock), { recursive: true, mode: 0o700 });
  const out = spawnSync('flock', ['-n', '-E', String(LOCK_TAKEN), lock, command, ...args], { stdio: 'inherit', env: { ...env, GLOKI_BOX_LOCKED: '1' } });
  if (out.error) throw new Error(`cannot take the lock ${lock}: ${out.error.message}`);
  if (out.status !== LOCK_TAKEN) return out.status ?? 1;
  console.log('another updater run, or install.sh, is at work on this box: nothing was done');
  return 0;
}

const HOUR = 3600;
const DAY = 24 * HOUR;
const MOST_TRIES = 3; // a version that keeps failing to come up is given up, whatever the reason seemed to be

/**
 * What is wrong with the settings, in words, or null. A setting that is not a
 * number would switch its rule off without a word (0 >= null is true), so the
 * updater does nothing until it is put right.
 */
export function configTrouble(config) {
  const least = config.allow_one_signature === true ? 1 : 2;
  if (!Number.isSafeInteger(config.needed) || config.needed < least) return `updates.json: "needed" must be a whole number of at least 2 (or 1 together with "allow_one_signature": true)`;
  for (const key of ['wait_hours', 'after_partner_hours', 'partner_wait_days', 'vote_wait_days', 'health_wait_s']) {
    if (typeof config[key] !== 'number' || !Number.isFinite(config[key]) || config[key] < 0) return `updates.json: "${key}" must be a number, 0 or more`;
  }
  if (config.partner !== '' && !(typeof config.partner === 'string' && /^https?:\/\/[^\s/]+/.test(config.partner))) return 'updates.json: "partner" must be the other box\'s address (https://…), or empty';
  return null;
}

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
      // The Node.js that runs this, and the npm beside it: systemd's PATH may name neither.
      const program = cmd === 'node' ? process.execPath : cmd;
      const PATH = [dirname(process.execPath), process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'].join(delimiter);
      const [file, argv] = user ? ['runuser', ['-u', user, '--', program, ...args]] : [program, args];
      try {
        const child = execFile(file, argv, { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60_000, env: { ...process.env, PATH, npm_config_update_notifier: 'false' } });
        if (input !== undefined) child.child.stdin.end(input);
        const { stdout, stderr } = await child;
        return { code: 0, stdout, stderr };
      } catch (err) {
        return { code: typeof err.code === 'number' ? err.code : 1, stdout: err.stdout ?? '', stderr: err.stderr ?? String(err.message) };
      }
    },
    sleep: (s) => new Promise((r) => setTimeout(r, s * 1000)),
    // Whatever stands there: a PAUSE made as a folder is a pause too.
    exists: async (path) => stat(path).then(() => true, () => false),
    readText: (path) => readFile(path, 'utf8'),
    readlink,
    write: async (path, data, mode) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.new`, data, mode ? { mode } : undefined);
      await rename(`${path}.new`, path);
    },
    /**
     * Writes a file in a folder that another user owns: under a name nobody can
     * guess, that must not exist yet, so root never follows a link left there.
     */
    writeShared: async (path, data, mode) => {
      const part = `${path}.${randomBytes(12).toString('hex')}.new`;
      const file = await open(part, 'wx', mode);
      try {
        await file.writeFile(data);
        await file.chmod(mode);
      } finally {
        await file.close();
      }
      await rename(part, path).catch(async (err) => {
        await unlink(part).catch(() => {});
        throw err;
      });
    },
    mkdir: (path) => mkdir(path, { recursive: true }),
    rm: (path) => rm(path, { recursive: true, force: true }),
    rename,
    symlink,
    readdir: (path) => readdir(path).catch(() => []),
  };
}

// ─── Signatures ──────────────────────────────────────────────────────────────

/**
 * Who signed the manifest, among the allowed signers: their names, each key
 * once (a key listed under two names, or under a pattern, is one signer).
 * `sigs` maps a signer's name (from the file name ballot-box-<v>.json.<name>.sig)
 * to the signature's text. Checked with ssh-keygen against the allowed signers
 * file, for this namespace only.
 */
export async function signersOf(manifest, sigs, signersFile, m, scratch) {
  const ok = new Map(); // key fingerprint → name
  for (const [who, sig] of Object.entries(sigs)) {
    if (!/^[A-Za-z0-9._@-]{1,64}$/.test(who)) continue;
    const sigPath = join(scratch, `check-${process.pid}-${who}.sig`);
    await m.write(sigPath, sig);
    try {
      const out = await m.run('ssh-keygen', ['-Y', 'verify', '-f', signersFile, '-I', who, '-n', NAMESPACE, '-s', sigPath], { input: manifest });
      const key = out.code === 0 ? /\bSHA256:[A-Za-z0-9+/=]+/.exec(out.stdout)?.[0] : null;
      if (key && !ok.has(key)) ok.set(key, who);
    } finally {
      await m.rm(sigPath);
    }
  }
  return [...ok.values()];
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
 * The releases that are newer than `installed`, not rolled back here before,
 * and signed by enough of the allowed signers, newest first: { signed:
 * [{ version, id, meta (parsed), tarUrl, signers }], unsigned }. `id` is the
 * checksum of the manifest that was signed. Releases with too few signatures
 * are skipped, and named in `unsigned`.
 */
export async function signedReleases(config, installed, bad, m) {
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
  const signed = [];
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
    if (signers.length >= config.needed) signed.push({ version, id: createHash('sha256').update(manifest).digest('hex'), meta, tarUrl, signers });
    else unsigned.push(`${version} (${signers.length} of ${config.needed} signatures)`);
  }
  return { signed, unsigned };
}

// ─── State ───────────────────────────────────────────────────────────────────

/**
 * What the updater remembers: `seen` (manifest checksum → when this box first
 * saw it signed), `bad` (versions rolled back here), `switching` (a switch
 * under way), and the clocks of its waits. No file yet is a fresh start; a file
 * that cannot be read is null: what it held (a version rolled back) matters.
 */
async function loadState(config, m) {
  let text;
  try {
    text = await m.readText(config.state);
  } catch (err) {
    return err?.code === 'ENOENT' ? { seen: {}, bad: [] } : null;
  }
  try {
    const state = { seen: {}, bad: [], ...JSON.parse(text) };
    return state.seen && typeof state.seen === 'object' && Array.isArray(state.bad) ? state : null;
  } catch {
    return null;
  }
}

const saveState = (config, m, state) => m.write(config.state, JSON.stringify(state, null, 2) + '\n');

/** What the box shows in its /health as `update`: no paths, no keys. The box's user owns that folder. */
async function show(config, m, update) {
  try {
    await m.writeShared(join(config.box_dir, 'update.json'), JSON.stringify(update) + '\n', 0o644);
  } catch (err) {
    console.error(`could not write the box's update.json: ${String(err?.message ?? err)}`);
  }
  return update;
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

async function healthAt(url, m) {
  try {
    const res = await m.fetch(url, { headers: { accept: 'application/json' } });
    return { status: res.status, body: await res.json() };
  } catch {
    return null;
  }
}
const healthOf = (config, m) => healthAt(config.health, m);

/** Whether a box answers for itself: not a web front, not the stand-in of a box that could not start. */
const isUp = (h) => Boolean(h?.body) && typeof h.body === 'object' && typeof h.body.version === 'string' && h.body.start !== 'failed';

/** Which box of its pair this one is: it goes first, or second (a day after its partner). None without a partner. */
export const orderOf = (config) => (config.partner ? (config.after_partner_hours > 0 ? 'second' : 'first') : undefined);

const PARTS = ['node', 'client', 'beacon', 'count', 'ledger'];
/** The parts of a box that are not fine, by its /health ("behind" of the client still works). */
const troubled = (h) => PARTS.filter((p) => h?.body?.[p] !== undefined && h.body[p] !== 'ok' && !(p === 'client' && !String(h.body[p]).startsWith('refused')));

/** Watches /health for up to `health_wait_s`: did `version` come up well, no worse than `before`? */
async function comesUp(config, m, version, before) {
  let last = null;
  for (let waited = 0; waited <= config.health_wait_s; waited += 5) {
    const h = await healthOf(config, m);
    if (isUp(h) && h.body.version === version) {
      last = h;
      const parts = troubled(h);
      if ((h.status === 200 && h.body.ok === true) || (parts.length > 0 && parts.every((p) => before.includes(p)))) return { well: true, last };
    }
    await m.sleep(5);
  }
  return { well: false, last };
}
/** It came up, and only the node or the daemon next to it is not fine: that says nothing about the version. */
const elsewhere = (h) => h !== null && troubled(h).length > 0 && troubled(h).every((p) => p === 'node' || p === 'beacon');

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
  const installed = await installedVersion(config, m);
  const report = async (update) => {
    const out = { ...update };
    // Since when it goes wrong, so that the watcher can tell a bad hour from trouble that lasts.
    if (out.status === 'error' || out.status === 'refused') {
      if (state) state.trouble_since ??= m.now();
      if (state) out.since = state.trouble_since;
    } else if (state) delete state.trouble_since;
    // A newer release this box rolled back stays named until a later one goes in: the watcher may look
    // only every half hour, and its partner must not install it either.
    const heldBack = (state?.bad ?? []).filter((v) => parseVersion(v) && parseVersion(out.version) && compareVersions(v, out.version) > 0);
    if (heldBack.length > 0) out.held_back = heldBack;
    // Which box of the pair this is, for its partner to read: two set the same way must not both go.
    if (orderOf(config) && configTrouble(config) === null) out.order = orderOf(config);
    if (dryRun) return { ...out, dry_run: true };
    out.at = m.now();
    if (state) {
      state.update = out;
      await saveState(config, m, state);
    }
    return show(config, m, out);
  };
  // Without its notes it could install again what it rolled back, so it leaves them as they are and stops.
  if (!state) return report({ status: 'error', version: installed, message: 'its own notes (state.json) cannot be read; nothing is updated until a keeper repairs or deletes that file' });
  try {
    return await lookOnce(config, m, state, installed, report, dryRun);
  } catch (err) {
    console.error(err);
    return report({ status: 'error', version: await installedVersion(config, m), message: 'the updater failed; its log says why (journalctl -u gloki-box-update)' });
  }
}

async function lookOnce(config, m, state, installed, report, dryRun) {
  const paused = () => m.exists(config.pause_file);
  if (await paused()) return report({ status: 'paused', version: installed });
  if (!installed) return report({ status: 'error', version: null, message: 'no installed release found (run install.sh first)' });
  const trouble = configTrouble(config);
  if (trouble) return report({ status: 'error', version: installed, message: trouble });

  // What a box.mjs says of votes: the installed one's, or a new release's.
  const askBusy = (dir) => m.run('node', [boxScript(dir), 'busy', config.box_dir], { user: config.box_user, cwd: dir });

  // Before anything else, a switch that an earlier run could not finish.
  if (state.switching) {
    if (dryRun) return report({ status: 'finishing a switch', version: installed, next: state.switching.version });
    const done = await finishSwitch(config, m, state, installed, askBusy, report);
    if (done) return done;
    installed = await installedVersion(config, m);
  }

  let found;
  try {
    found = await signedReleases(config, installed, state.bad, m);
  } catch (err) {
    return report({ status: 'error', version: installed, message: `could not read the releases: ${String(err.message).slice(0, 200)}` });
  }
  if (found.signed.length === 0) return report({ status: 'current', version: installed, ...(found.unsigned.length ? { unsigned: found.unsigned } : {}) });
  const t = m.now();

  // 3. Out long enough: the newest that has been. The clock belongs to what was signed, not to its number.
  for (const r of found.signed) r.ready = (state.seen[r.id] ??= t) + config.wait_hours * HOUR;
  const ready = found.signed.filter((r) => t >= r.ready);
  if (ready.length === 0) {
    const next = found.signed.reduce((a, b) => (b.ready < a.ready ? b : a));
    return report({ status: 'waiting', version: installed, next: next.version, until: next.ready, signed_by: next.signers });
  }

  // 4. One box at a time, and nothing the partner found bad.
  const partner = config.partner ? await healthAt(`${config.partner.replace(/\/+$/, '')}/health`, m) : null;
  const theirUpdate = partner?.body?.update ?? {};
  const partnerRefuses = (v) => theirUpdate.refused === v || (theirUpdate.status === 'refused' && theirUpdate.next === v) || (Array.isArray(theirUpdate.held_back) && theirUpdate.held_back.includes(v));
  // One box at a time needs one box that goes first and one that follows. Two set the same way (each keeper left
  // --first out, or each added it) would install in the same hour: neither does, and both say so.
  if (theirUpdate.order !== undefined && theirUpdate.order === orderOf(config)) {
    const cure = orderOf(config) === 'first'
      ? 'both are set to go first. On one of them, and only one: run install.sh again with --second'
      : 'each waits for the other to go first. On one of them, and only one: run install.sh again with --first';
    return report({ status: 'error', version: installed, next: ready[0].version, message: `this box and its partner would update in the same hour: ${cure}. Nothing is installed until then` });
  }
  const pick = ready.find((r) => !partnerRefuses(r.version));
  if (!pick) return report({ status: 'waiting for partner', version: installed, next: ready[0].version, message: `the partner box refused or rolled back ${ready[0].version}` });
  const { version } = pick;

  // 5. No vote running, as far as the installed version can tell (asked again below, right before the switch).
  let busy = await askBusy(currentDir(config));
  if (busy.code === 0) delete state.votes_since;
  const heldByVotes = () => {
    state.votes_since ??= t;
    const tooLong = t - state.votes_since >= config.vote_wait_days * DAY;
    return report({ status: tooLong ? 'held by votes' : 'waiting for votes', version: installed, next: version, since: state.votes_since });
  };

  if (config.partner && config.after_partner_hours > 0) {
    const theirs = partner?.body?.version;
    const has = typeof theirs === 'string' && parseVersion(theirs) && compareVersions(theirs, version) >= 0;
    const since = Number(partner?.body?.started_at);
    const longEnough = Number.isFinite(since) && t - since >= config.after_partner_hours * HOUR;
    const partnerDone = has && partner.status === 200 && partner.body?.ok === true && longEnough;
    if (!partnerDone) {
      // It stops waiting after `partner_wait_days` in which no vote held either box back; time between runs that
      // were far apart (this server was off) counts for an hour or two, not for all of it.
      const free = busy.code !== 3 && theirUpdate.status !== 'waiting for votes' && theirUpdate.status !== 'held by votes';
      const wait = state.partner_wait?.id === pick.id ? state.partner_wait : { id: pick.id, waited: 0, free: false, at: t };
      if (free && wait.free) wait.waited += Math.max(0, Math.min(t - wait.at, 2 * HOUR));
      state.partner_wait = { ...wait, free, at: t };
      const left = config.partner_wait_days * DAY - state.partner_wait.waited;
      if (busy.code === 3) return heldByVotes(); // the partner reads this, and stops its own clock too
      // A partner that took it in the last hours is being watched: that wait has its own end.
      if (left > 0 || (has && !longEnough)) return report({ status: 'waiting for partner', version: installed, next: version, ...(free && left > 0 ? { until: t + left } : {}) });
    }
  }

  if (busy.code === 3) return heldByVotes();

  // 6. Not at a bad moment. A box that is off, or that its node refuses, is what an update may cure.
  const before = await healthOf(config, m);
  const parts = isUp(before) ? troubled(before) : [];
  const away = parts.filter((p) => p === 'node' || p === 'beacon');
  if (away.length > 0 && !parts.includes('client')) {
    return report({ status: 'waiting for box', version: installed, next: version, message: `the box says its ${away.map((p) => (p === 'node' ? 'ibc node' : 'drand daemon')).join(' and its ')} is not fine; it updates once that is over` });
  }
  if (dryRun) return report({ status: 'would install', version: installed, next: version, signed_by: pick.signers, ...(busy.code !== 0 ? { message: 'the installed version cannot tell whether a vote is running: the new one is asked first' } : {}) });

  const target = await unpackRelease(config, m, state, pick);
  if (target.error) return report({ status: 'error', version: installed, next: version, message: target.error });

  // Whom to ask about votes: the installed version, or, if it cannot tell, the new one.
  let asked = currentDir(config);
  if (busy.code !== 0) {
    asked = target.dir;
    busy = await askBusy(asked);
    if (busy.code === 3) return heldByVotes();
    if (busy.code !== 0) return report({ status: 'error', version: installed, next: version, message: 'could not tell whether a vote is running, neither with the installed version nor with the new one; nothing was changed' });
  }
  delete state.votes_since;

  // 7. Would it start? If not, it is asked again next hour: the node or the daemon may be away just now.
  const check = await m.run('node', [boxScript(target.dir), 'check', config.box_dir], { user: config.box_user, cwd: target.dir });
  if (check.code !== 0) {
    return report({ status: 'refused', version: installed, next: version, message: `the new release failed its check before the box was touched (it is checked again each hour): ${check.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join(' ').slice(0, 300)}` });
  }
  busy = await askBusy(asked);
  if (busy.code === 3) return heldByVotes();
  if (busy.code !== 0) return report({ status: 'error', version: installed, next: version, message: 'could not tell whether a vote is running; nothing was changed' });
  if (await paused()) return report({ status: 'paused', version: installed });

  // Switch, restart, watch. What is under way stands on disk first, so that a run after a reboot can finish it.
  const previous = await m.readlink(currentDir(config)).catch(() => null);
  const tolerated = isUp(before) ? parts : ['beacon', 'count', 'ledger']; // a box that was off: up is better than off
  state.switching = { version, id: pick.id, from: installed, previous, was_up: isUp(before), before: tolerated, signed_by: pick.signers };
  await saveState(config, m, state);
  await pointCurrent(config, m, target.dir);
  await m.run('systemctl', ['restart', config.service]);
  const { well, last } = await comesUp(config, m, version, tolerated);
  if (well) return switched(config, m, state, report);
  return goBack(config, m, state, last, report);
}

/** Fetches, checks and unpacks a release and installs its packages: { dir } or { error }. */
async function unpackRelease(config, m, state, pick) {
  const { version } = pick;
  const releases = join(config.home, 'releases');
  const part = join(releases, `${version}.part`);
  const dir = join(releases, version);
  // A release that waits (for its check, for votes) is unpacked once a day, not every hour.
  const u = state.unpacked;
  if (u?.id === pick.id && m.now() - u.at < DAY && (await m.exists(boxScript(dir)))) return { dir };
  const tar = await getBytes(m, pick.tarUrl);
  if (tar.length !== pick.meta.size || createHash('sha256').update(tar).digest('hex') !== pick.meta.sha256) {
    return { error: 'the downloaded release does not match its signed checksum; nothing was changed' };
  }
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
    return { error: 'npm ci failed for the new release; nothing was changed (it tries again next hour)' };
  }
  await m.rm(dir);
  await m.rename(part, dir);
  state.unpacked = { id: pick.id, at: m.now() };
  await saveState(config, m, state);
  return { dir };
}

/** The new version runs well: the switch is done. */
async function switched(config, m, state, report) {
  const { version, from, previous, signed_by } = state.switching;
  for (const key of ['switching', 'partner_wait', 'votes_since', 'tries']) delete state[key];
  state.bad = state.bad.filter((v) => v !== version);
  await prune(config, m, [version, previous && previous.split('/').pop()]);
  return report({ status: 'current', version, previous: from, installed_at: m.now(), signed_by });
}

/**
 * Back to what ran before. The version is not tried here again by itself,
 * unless the trouble was not its own: it came up and only the node or the
 * daemon was away, or the version before it does not come up now either.
 */
async function goBack(config, m, state, last, report) {
  const { version, id, from, previous, was_up, before } = state.switching;
  const tries = (state.tries?.id === id ? state.tries.n : 0) + 1;
  state.tries = { id, n: tries };
  const notItsOwn = elsewhere(last);
  // Counted as bad until shown otherwise, and on disk before anything moves: a cut here must not lose it.
  if (!notItsOwn && !state.bad.includes(version)) state.bad.push(version);
  await saveState(config, m, state);
  if (previous) await pointCurrent(config, m, previous);
  await m.run('systemctl', ['restart', config.service]);
  const { well } = await comesUp(config, m, from, before ?? []);
  if (!well) state.bad = state.bad.filter((v) => v !== version);
  // A box that ran before gives a version three chances at most; one that was off anyway loses nothing by trying.
  if (was_up && tries >= MOST_TRIES && !state.bad.includes(version)) state.bad.push(version);
  delete state.switching;
  const again = !state.bad.includes(version);
  return report({
    status: 'rolled back', version: from, refused: version,
    message: `${version} did not answer ok within ${config.health_wait_s} s; ${well ? `the box runs ${from} again` : `the box was put back on ${from}, which does not answer ok either`}${again ? `. The trouble may not be the release's: it is tried again` : ''}`,
  });
}

/**
 * Finishes a switch an earlier run left half done (the server went down, the
 * run was stopped). Returns what to report, or null to go on as usual.
 */
async function finishSwitch(config, m, state, installed, askBusy, report) {
  const s = state.switching;
  let h = await healthOf(config, m);
  if (installed !== s.version) {
    // The switch never happened, or the way back was cut short before its restart.
    // The stand-in of a new version that cannot start counts too: it would go on trying that version for ever.
    if (h?.body?.version === s.version) await m.run('systemctl', ['restart', config.service]);
    delete state.switching;
    await saveState(config, m, state);
    return state.bad.includes(s.version) ? report({ status: 'rolled back', version: installed, refused: s.version, message: `${s.version} did not come up well; the box runs ${installed} again` }) : null;
  }
  if (isUp(h) && h.body.version === s.from && s.previous) {
    // The link was moved, but the box was never restarted: it still runs the old version. Start over.
    await pointCurrent(config, m, s.previous);
    delete state.switching;
    await saveState(config, m, state);
    return null;
  }
  const { well, last } = await comesUp(config, m, s.version, s.before ?? []);
  if (well) return switched(config, m, state, report);
  h = last;
  if (h) {
    // It runs, but not well. A vote may have started since, and trouble next to the box is not cured by going back.
    if (elsewhere(h)) return report({ status: 'waiting for box', version: s.version, message: `${s.version} runs, but the box says its node or drand daemon is not fine; whether the update stays is decided once that is over` });
    if ((await askBusy(currentDir(config))).code === 3) return report({ status: 'waiting for votes', version: s.version, message: `${s.version} runs but is not well, and a vote is running: going back waits until it is over` });
  }
  return goBack(config, m, state, last, report);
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
  // What a run started by hand unpacks must be readable by the box's user, whatever root's own umask is.
  process.umask(0o022);
  if (command === 'run' && process.env.GLOKI_BOX_LOCKED !== '1') process.exit(underLock(LOCK, process.execPath, process.argv.slice(1)));
  const config = JSON.parse(await readFile(file, 'utf8'));
  const out = await runOnce(config, machine(), { dryRun: command === 'status' });
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.status === 'error' || out.status === 'rolled back' || out.status === 'refused' ? 1 : 0);
}
