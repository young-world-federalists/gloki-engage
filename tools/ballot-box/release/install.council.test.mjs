// install.sh, run for real against a scratch folder: every system path in it is
// moved under that folder, and systemctl, curl, npm, runuser, useradd, id and
// sleep are stand-ins. Nothing on this computer is installed or restarted.
//   node --test tools/ballot-box/release/install.council.test.mjs
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const test = (name, fn) => nodeTest(name, { skip: process.platform !== 'linux' }, fn);

const keys = mkdtempSync(join(tmpdir(), 'install-keys-'));
const pub = (who) => {
  const file = join(keys, who);
  if (!existsSync(file)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', who, '-f', file]);
  return readFileSync(`${file}.pub`, 'utf8').trim();
};
const line = (who, key = who) => `${who} namespaces="gloki-ballot-box" ${pub(key)}\n`;

const README_UNIT = (dir, { user = 'ballot-box', port = ' 8090', extra = '' } = {}) => `[Service]
${user ? `User=${user}\n` : ''}${extra}WorkingDirectory=/srv/gloki-engage
ExecStart=/usr/bin/node tools/ballot-box/box.mjs serve ${dir}${port}
Restart=always
`;

/** A server to install on, and an unpacked release (version 1.0.1) beside it. */
function server({ signers = line('alice') + line('bob') } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'install-'));
  const at = (...p) => join(root, ...p);
  for (const d of ['etc/systemd/system', 'lib/systemd/system', 'usr/lib/systemd/system', 'opt', 'var/lib', 'stub']) mkdirSync(at(d), { recursive: true });
  const rel = at('ballot-box-1.0.1');
  const release = join(rel, 'tools/ballot-box/release');
  mkdirSync(release, { recursive: true });
  cpSync(join(HERE, 'systemd'), join(release, 'systemd'), { recursive: true });
  cpSync(join(HERE, 'install.sh'), join(release, 'install.sh'));
  writeFileSync(join(release, 'allowed_signers'), `# who may sign\n${signers}`);
  writeFileSync(join(rel, 'package.json'), '{ "name": "gloki-ballot-box" }\n');
  writeFileSync(join(rel, 'tools/ballot-box/VERSION'), '1.0.1\n');
  // The release's box program: it answers busy and check as the test says.
  writeFileSync(join(rel, 'tools/ballot-box/box.mjs'), `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const root = ${JSON.stringify(root)};
const [command, dir] = process.argv.slice(2);
appendFileSync(root + '/log', 'box ' + command + '\\n');
if (command === 'init') writeFileSync(dir + '/box.json', '{ "organizers": [], "peers": [] }');
const f = root + '/' + command;
process.exit(existsSync(f) ? Number(readFileSync(f, 'utf8')) : 0);
`);
  for (const f of [join(release, 'install.sh'), ...readdirSync(join(release, 'systemd')).map((n) => join(release, 'systemd', n))]) {
    const text = readFileSync(f, 'utf8').replace(/\/usr\/local\/lib\/systemd\/system|\/usr\/lib\/systemd\/system|(?<![\w/])\/lib\/systemd\/system|\/etc\/systemd\/system|\/etc\/gloki-box|\/opt\/gloki-ballot-box|\/var\/lib\/|\/proc\//g, (p) => root + p);
    writeFileSync(f, text);
  }
  const stub = (name, body) => { writeFileSync(at('stub', name), `#!/bin/bash\nR=${root}\n${body}\n`); chmodSync(at('stub', name), 0o755); };
  const unit = at('etc/systemd/system/ballot-box.service');
  stub('systemctl', `echo "systemctl $*" >> $R/log
case "$1 $2 $3" in
  "restart ballot-box.service "*) if grep -q "$R/opt" ${unit}; then basename "$(readlink $R/opt/gloki-ballot-box/current)" > $R/running; else echo old > $R/running; fi ;;
  "stop ballot-box.service "*) rm -f $R/running ;;
  "is-active --quiet ballot-box"*) [ -f $R/running ] ;;
  "is-enabled --quiet ballot-box"*) [ -f $R/enabled ] ;;
  "enable ballot-box.service "*) touch $R/enabled ;;
  "disable ballot-box.service "*) rm -f $R/enabled ;;
  "cat "*) [ -f "$R/etc/systemd/system/$2" ] ;;
  "show -p Type") cat "$R/type-$5" 2>/dev/null || echo simple ;;
esac`);
  // What the running box answers: the old one always "ok"; the new one what the test put in $R/health (ok, notok, failed, none).
  stub('curl', `url="\${@: -1}"; fail=0; case "$1" in -f*) fail=1 ;; esac
echo "curl $url" >> $R/log
case "$url" in */chains) [ -f $R/drand ] ; exit ;; esac
[ -f $R/running ] || exit 7
v="$(cat $R/running)"; how="$(cat $R/health 2>/dev/null || echo ok)"; [ "$v" = 1.0.1 ] || how="$(cat $R/health-old 2>/dev/null || echo ok)"
case "$how" in
  ok) echo '{"ok":true,"version":"'$v'","started_at":'$(cat $R/started 2>/dev/null || date +%s)'}' ;;
  notok) [ $fail = 1 ] && exit 22; echo '{"ok":false,"version":"'$v'","beacon":"behind","started_at":'$(date +%s)'}' ;;
  failed) [ $fail = 1 ] && exit 22; echo '{"ok":false,"start":"failed","version":"'$v'"}' ;;
  none) exit 7 ;;
esac`);
  stub('runuser', 'shift 3; exec "$@"');
  stub('npm', 'echo "npm $*" >> $R/log; [ ! -f $R/npm-fails ] || exit 1; mkdir -p node_modules');
  stub('id', '[ "$1" = -u ] && [ $# = 1 ] && echo 0; [ "$1" = -gn ] && cat $R/group 2>/dev/null; exit 0');
  stub('useradd', 'exit 0');
  stub('sleep', '[ ! -f $R/cut ] || kill -HUP $PPID; exit 0');
  stub('dpkg', 'exit 0');
  stub('install', 'args=(); while [ $# -gt 0 ]; do case "$1" in -o|-g) shift 2 ;; *) args+=("$1"); shift ;; esac; done; exec /usr/bin/install "${args[@]}"');
  const s = {
    root, at, rel, unit,
    dir: at('var/lib/ballot-box'),
    set: (name, text = '') => writeFileSync(at(name), String(text)),
    read: (...p) => readFileSync(at(...p), 'utf8'),
    settings: () => JSON.parse(readFileSync(at('etc/gloki-box/updates.json'), 'utf8')),
    log: () => (existsSync(at('log')) ? readFileSync(at('log'), 'utf8').split('\n').filter(Boolean) : []),
    install: (...options) => {
      rmSync(at('log'), { force: true });
      const out = spawnSync('bash', [join(release, 'install.sh'), ...options], { env: { ...process.env, PATH: `${at('stub')}:${dirname(process.execPath)}:${process.env.PATH}` }, encoding: 'utf8' });
      return { code: out.status, text: out.stdout + out.stderr };
    },
    touched: () => s.log().filter((l) => /^systemctl (restart|stop|start|enable|disable|daemon-reload)/.test(l)),
  };
  /** A box installed by hand from a checkout, serving. */
  s.oldBox = (unitText = README_UNIT(s.dir), box = { organizers: ['a'], peers: [] }) => {
    mkdirSync(s.dir, { recursive: true });
    writeFileSync(join(s.dir, 'box.json'), JSON.stringify(box, null, 2));
    writeFileSync(unit, unitText);
    s.set('running', 'old\n');
    s.set('enabled');
    return s;
  };
  return s;
}

test('taking over a serving box: it is asked first, and restarted once', () => {
  const s = server().oldBox();
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  const log = s.log();
  const restart = log.indexOf('systemctl restart ballot-box.service');
  assert.ok(log.indexOf('box busy') >= 0 && log.indexOf('box busy') < restart, log.join('\n'));
  assert.ok(log.indexOf('box check') >= 0 && log.indexOf('box check') < log.indexOf('box busy'), 'whether a vote runs is asked last');
  assert.equal(log.filter((l) => l === 'systemctl restart ballot-box.service').length, 1);
  assert.equal(s.read('running').trim(), '1.0.1');
  assert.match(readFileSync(s.unit, 'utf8'), /box\.mjs serve \S+ 8090\n/);
  assert.equal(readdirSync(s.at('etc/systemd/system')).filter((n) => n.includes('.before-')).length, 1);
  assert.equal(s.settings().needed, 2);
  assert.ok(s.log().includes('systemctl enable --now gloki-box-update.timer'));
});

test('a vote that runs, or an unknown answer, stops the install before the box is touched', () => {
  for (const [code, says] of [[3, /a vote is running/], [1, /could not tell whether a vote is running/]]) {
    const s = server().oldBox();
    s.set('busy', code);
    const out = s.install();
    assert.notEqual(out.code, 0);
    assert.match(out.text, says);
    assert.deepEqual(s.touched(), []);
    assert.equal(readFileSync(s.unit, 'utf8'), README_UNIT(s.dir));
    assert.ok(!existsSync(s.at('opt/gloki-ballot-box/current')));
    assert.ok(!existsSync(s.at('etc/gloki-box/updates.json')));
    // Only a keeper who says so in so many words goes on.
    assert.equal(s.install('--even-during-a-vote').code, 0);
    assert.equal(s.read('running').trim(), '1.0.1');
  }
});

test('a release that would not start here stops the install before the box is touched', () => {
  const s = server().oldBox();
  s.set('check', 1);
  const out = s.install('--even-during-a-vote');
  assert.notEqual(out.code, 0);
  assert.match(out.text, /would not start here/);
  assert.deepEqual(s.touched(), []);
  assert.equal(readFileSync(s.unit, 'utf8'), README_UNIT(s.dir));
});

test('a new box that does not come up: the old one is put back, runs again, and the exit code says so', () => {
  for (const how of ['none', 'failed', 'notok']) {
    const s = server().oldBox();
    s.set('health', how);
    const out = s.install();
    assert.equal(out.code, 1, how);
    assert.match(out.text, /what ran before was put back, and answers ok again/);
    assert.equal(readFileSync(s.unit, 'utf8'), README_UNIT(s.dir));
    assert.equal(s.read('running').trim(), 'old');
    assert.ok(!existsSync(s.at('opt/gloki-ballot-box/current')));
    assert.ok(!s.log().some((l) => l.includes('enable --now gloki-box-update.timer')), 'no updater for a box that is not this one');
  }
});

test('the same when an earlier release was installed: `current` goes back to it', () => {
  const s = server();
  s.oldBox(README_UNIT(s.dir).replace('tools/ballot-box/box.mjs', `${s.at('opt/gloki-ballot-box/current')}/tools/ballot-box/box.mjs`));
  const old = s.at('opt/gloki-ballot-box/releases/1.0.0');
  mkdirSync(old, { recursive: true });
  symlinkSync(old, s.at('opt/gloki-ballot-box/current'));
  s.set('running', '1.0.0\n');
  s.set('health', 'none');
  assert.equal(s.install().code, 1);
  assert.equal(readlinkSync(s.at('opt/gloki-ballot-box/current')), old);
  assert.equal(s.read('running').trim(), '1.0.0');
});

test('an installer cut off while it waits (a lost connection) puts the old box back too', () => {
  const s = server().oldBox();
  s.set('health', 'none');
  s.set('cut');
  const out = s.install();
  assert.notEqual(out.code, 0);
  assert.equal(readFileSync(s.unit, 'utf8'), README_UNIT(s.dir));
  assert.equal(s.read('running').trim(), 'old');
});

test('a box that was not ok before (its daemon is behind) stays on the new release if that runs', () => {
  const s = server().oldBox();
  s.set('health-old', 'notok');
  s.set('health', 'notok');
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  assert.match(out.text, /says it is not ok/);
  assert.equal(s.read('running').trim(), '1.0.1');
});

test('packages that do not install stop it before the box is touched', () => {
  const s = server().oldBox();
  s.set('npm-fails');
  assert.notEqual(s.install().code, 0);
  assert.deepEqual(s.touched(), []);
});

test('--needed takes a whole number of 2 or more; 1 only when said in so many words', () => {
  for (const bad of ['two', '0', '', '-1', '2.5', '1']) {
    const s = server();
    const out = s.install('--needed', bad);
    assert.notEqual(out.code, 0, bad);
    assert.ok(!existsSync(s.at('etc/gloki-box/updates.json')));
  }
  const s = server();
  assert.equal(s.install('--needed', '1', '--one-signature-is-enough').code, 0);
  assert.equal(s.settings().needed, 1);
  assert.equal(s.settings().allow_one_signature, true);
});

test('too few signers, a key listed twice, or a pattern for a name stop the install', () => {
  for (const [signers, says] of [['', /lists 0 signer/], [line('alice'), /lists 1 signer/], [line('alice') + line('alice2', 'alice'), /have the same key/], [line('alice') + line('*@org', 'bob'), /is not one name/]]) {
    const s = server({ signers }).oldBox();
    const out = s.install();
    assert.notEqual(out.code, 0);
    assert.match(out.text, says);
    assert.deepEqual(s.touched(), []);
  }
  // Without the updater nobody's signature is asked for, and an empty list is not kept for later.
  const s = server({ signers: '' });
  const out = s.install('--no-updates');
  assert.equal(out.code, 0, out.text);
  assert.ok(!existsSync(s.at('etc/gloki-box/allowed_signers')));
});

test('installing again keeps the keeper\'s signers and settings, and changes what is named', () => {
  const s = server();
  assert.equal(s.install().code, 0);
  const kept = s.read('etc/gloki-box/allowed_signers') + line('carol');
  writeFileSync(s.at('etc/gloki-box/allowed_signers'), kept);
  writeFileSync(s.at('etc/gloki-box/updates.json'), JSON.stringify({ ...s.settings(), wait_hours: 72, needed: 3 }));
  const out = s.install('--partner', 'https://box.example.net/');
  assert.equal(out.code, 0, out.text);
  assert.equal(s.read('etc/gloki-box/allowed_signers'), kept);
  const now = s.settings();
  assert.deepEqual([now.wait_hours, now.needed, now.partner, now.after_partner_hours], [72, 3, 'https://box.example.net', 24]);
  assert.match(out.text, /signed by 3 of the signers/, 'it says what is in force');
  assert.equal(s.install('--needed', '2', '--first').code, 0);
  assert.deepEqual([s.settings().needed, s.settings().after_partner_hours, s.settings().partner], [2, 0, 'https://box.example.net']);
  // A list named on the command line does replace it.
  writeFileSync(s.at('mine'), line('alice') + line('carol'));
  assert.equal(s.install('--signers', s.at('mine')).code, 0);
  assert.equal(s.read('etc/gloki-box/allowed_signers'), line('alice') + line('carol'));
  // Settings with a broken threshold are not passed over.
  writeFileSync(s.at('etc/gloki-box/updates.json'), JSON.stringify({ ...s.settings(), needed: null }));
  assert.match(s.install().text, /--needed/);
});

test('a taken-over box that knows its partner updates after it, and the installer says so', () => {
  const s = server();
  s.oldBox(undefined, { organizers: ['a'], peers: ['https://box.example.net'] });
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  assert.deepEqual([s.settings().partner, s.settings().after_partner_hours], ['https://box.example.net', 24]);
  assert.match(out.text, /updates go one box at a time/);
});

test('an old unit without a port is a box on 2700; one that runs as root stops with what to do', () => {
  const s = server();
  s.oldBox(README_UNIT(s.dir, { port: '' }));
  assert.equal(s.install().code, 0);
  assert.match(readFileSync(s.unit, 'utf8'), /serve \S+ 2700\n/);
  assert.equal(s.settings().health, 'http://127.0.0.1:2700/health');
  for (const [unit, says] of [
    [(d) => README_UNIT(d, { user: '' }), /run as root so far/],
    [() => README_UNIT('box'), /full path/],
    [(d) => README_UNIT(d).replace('box.mjs serve', 'start.sh'), /cannot read the box's folder and port/],
    [(d) => README_UNIT(d, { extra: 'Environment=BOX_HOST=0.0.0.0\n' }), /listens on 0\.0\.0\.0/],
  ]) {
    const r = server();
    r.oldBox(unit(r.dir));
    const out = r.install();
    assert.notEqual(out.code, 0);
    assert.match(out.text, says);
    assert.deepEqual(r.touched(), []);
  }
});

test('a one-shot unit gets no restart setting, which would keep it from starting', () => {
  const s = server();
  writeFileSync(s.at('etc/systemd/system/drand.service'), '');
  writeFileSync(s.at('etc/systemd/system/caddy.service'), '');
  s.set('type-drand.service', 'oneshot');
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  assert.ok(!existsSync(s.at('etc/systemd/system/drand.service.d')));
  assert.ok(existsSync(s.at('etc/systemd/system/caddy.service.d/restart-always.conf')));
  assert.match(out.text, /drand runs as a one-shot unit/);
});

test('a new box is made, started, and the rest is listed', () => {
  const s = server();
  s.set('drand');
  const out = s.install('--node', 'https://node.example.org', '--partner', 'https://box.example.net', '--first');
  assert.equal(out.code, 0, out.text);
  assert.ok(s.log().includes('box init'));
  assert.equal(s.read('running').trim(), '1.0.1');
  assert.match(out.text, /tell the box its partner/);
  assert.equal(s.settings().after_partner_hours, 0);
});

test('beside a running updater the installer stops before it changes anything', async () => {
  const s = server().oldBox();
  mkdirSync(s.at('var/lib/gloki-box-updater'));
  const holder = spawn('flock', [s.at('var/lib/gloki-box-updater/lock'), 'bash', '-c', 'echo held; exec sleep 60'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
  await new Promise((resolve) => holder.stdout.once('data', resolve));
  const out = s.install();
  assert.equal(out.code, 1);
  assert.match(out.text, /at work on this box right now/);
  assert.deepEqual(s.log(), []);
  process.kill(-holder.pid, 'SIGKILL');
  await new Promise((resolve) => holder.once('exit', resolve));
  assert.equal(s.install().code, 0);
});

test('a box of the same version that something else keeps on the port is not taken for the new one', () => {
  const s = server().oldBox();
  s.set('started', 1_700_000_000); // it answers ok, as this version, and was started long before this install
  const out = s.install();
  assert.equal(out.code, 1);
  assert.match(out.text, /the new box does not come up/);
  assert.equal(readFileSync(s.unit, 'utf8'), README_UNIT(s.dir));
});

test('a server whose own Node.js is too old: the installer says how to name another, and takes the one named', () => {
  const s = server().oldBox();
  // What `command -v node` finds first: an old one.
  writeFileSync(s.at('stub/node'), '#!/bin/bash\nif [ "$1" = --version ]; then echo v22.1.0; exit 0; fi\nexit 1\n');
  chmodSync(s.at('stub/node'), 0o755);
  const out = s.install();
  assert.notEqual(out.code, 0);
  assert.match(out.text, /v22\.1\.0 .* is too old.*--nodejs \/path\/to\/bin\/node/);
  assert.deepEqual(s.touched(), []);
  assert.match(s.install('--nodejs', s.at('stub/node')).text, /--nodejs .* is v22\.1\.0: the box needs 22\.18 or later/);
  assert.match(s.install('--nodejs', 'node').text, /full path of a node program/);
  const named = s.install('--nodejs', process.execPath);
  assert.equal(named.code, 0, named.text);
  assert.ok(readFileSync(s.unit, 'utf8').includes(`ExecStart=${process.execPath} `));
  assert.ok(readFileSync(s.at('etc/systemd/system/gloki-box-update.service'), 'utf8').includes(`ExecStart=${process.execPath} `));
  // Run again without the option: the Node.js the box runs with now is kept.
  const again = s.install();
  assert.equal(again.code, 0, again.text);
  assert.ok(readFileSync(s.unit, 'utf8').includes(`ExecStart=${process.execPath} `));
});

test('run from a checkout of the repository it stops: a box never gets the app\'s packages', () => {
  const s = server().oldBox();
  writeFileSync(join(s.rel, 'package.json'), '{ "name": "communities2", "dependencies": { "react": "19" } }\n');
  const out = s.install();
  assert.notEqual(out.code, 0);
  assert.match(out.text, /from an unpacked release .* not from a checkout/);
  assert.deepEqual(s.log(), []);
  assert.ok(!existsSync(s.at('opt/gloki-ballot-box')));
});

test('a box that runs under another unit name is not doubled: the installer stops and says what to do', () => {
  const proc = (s, pid, cmd, cgroup = '0::/system.slice/my-box.service') => {
    mkdirSync(s.at('proc', pid), { recursive: true });
    writeFileSync(s.at('proc', pid, 'cmdline'), cmd.split(' ').join('\0') + '\0');
    writeFileSync(s.at('proc', pid, 'cgroup'), `${cgroup}\n`);
  };
  const s = server();
  mkdirSync(s.dir, { recursive: true });
  writeFileSync(join(s.dir, 'box.json'), '{ "organizers": ["a"], "peers": [] }');
  proc(s, '4242', `/opt/node-v24/bin/node /srv/gloki-engage/tools/ballot-box/box.mjs serve ${s.dir} 2700`);
  proc(s, '77', '/usr/bin/node /srv/other/server.mjs serve');
  const out = s.install('--port', '8090');
  assert.notEqual(out.code, 0);
  assert.match(out.text, /already runs on this server, outside ballot-box\.service:\n\s+4242: .*box\.mjs serve/);
  assert.doesNotMatch(out.text, /77:/);
  assert.match(out.text, /move its unit file to .*ballot-box\.service/);
  assert.deepEqual(s.log(), []);
  assert.ok(!existsSync(s.unit) && !existsSync(s.at('opt/gloki-ballot-box')));
  // Said in so many words, a second box goes in beside it, with a folder and a port of its own named.
  assert.match(s.install('--beside-another-box', '--port', '8091').text, /needs a folder and a port of the second box's own/);
  const beside = s.install('--beside-another-box', '--dir', s.at('var/lib/box-two'), '--port', '8091');
  assert.equal(beside.code, 0, beside.text);
  // A program whose name only ends in box.mjs is no box.
  const inbox = server();
  proc(inbox, '55', '/usr/bin/node /srv/push/inbox.mjs serve');
  assert.equal(inbox.install('--node', 'https://node.example').code, 0);
  // The box of ballot-box.service itself is the one taken over, whatever starts it.
  const own = server().oldBox();
  proc(own, '9', `/usr/bin/node tools/ballot-box/box.mjs serve ${own.dir} 8090`, '0::/system.slice/ballot-box.service');
  const taken = own.install();
  assert.equal(taken.code, 0, taken.text);
});

test('a box whose user has a group of another name keeps it', () => {
  const s = server().oldBox(README_UNIT(join(server().root, 'var/lib/ballot-box'), { user: 'ouri' }).replace(/serve \S+/, 'serve @'));
  writeFileSync(s.unit, readFileSync(s.unit, 'utf8').replace('serve @', `serve ${s.dir}`));
  s.set('group', 'staff\n');
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  assert.match(readFileSync(s.unit, 'utf8'), /^User=ouri\nGroup=staff$/m);
});

test('--second undoes --first, both together are refused, and what else is left is said', () => {
  const s = server().oldBox(undefined, { organizers: ['a'], peers: ['https://box.example.net'] });
  assert.equal(s.install('--first').code, 0);
  assert.equal(s.settings().after_partner_hours, 0);
  mkdirSync(`${s.unit}.d`);
  writeFileSync(`${s.unit}.d/override.conf`, '[Service]\nEnvironment=X=1\n');
  const out = s.install('--second');
  assert.equal(out.code, 0, out.text);
  assert.equal(s.settings().after_partner_hours, 24);
  assert.match(out.text, /drop-ins of its own/);
  assert.match(out.text, /no drand\.service on this server/);
  const both = s.install('--first', '--second');
  assert.notEqual(both.code, 0);
  assert.match(both.text, /cannot both be given/);
});

test('going back to an older release by hand: the installer says that the updater would undo it', () => {
  const s = server().oldBox();
  assert.equal(s.install().code, 0);
  writeFileSync(join(s.rel, 'tools/ballot-box/VERSION'), '1.0.0\n');
  writeFileSync(s.at('stub/curl'), readFileSync(s.at('stub/curl'), 'utf8').replace(/1\.0\.1/g, '1.0.0'));
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  assert.match(out.text, /ran release 1\.0\.1 before, which is newer than 1\.0\.0.*touch .*PAUSE/);
});

test('a box under another unit name that is stopped right now is not doubled either', () => {
  const s = server();
  writeFileSync(s.at('lib/systemd/system/gloki-box.service'), `[Service]\nUser=ouri\nExecStart=/opt/node-v24/bin/node /srv/gloki-engage/tools/ballot-box/box.mjs serve ${s.dir} 8090\n`);
  const out = s.install('--node', 'https://node.example');
  assert.notEqual(out.code, 0);
  assert.match(out.text, /the unit gloki-box\.service/);
  assert.deepEqual(s.log(), []);
});

test('a ballot-box.service that a package put under /lib is taken over with its user, folder and port', () => {
  const s = server().oldBox();
  const lib = s.at('lib/systemd/system/ballot-box.service');
  writeFileSync(lib, README_UNIT(s.dir, { user: 'keeper', port: ' 8095' }));
  rmSync(s.unit);
  const out = s.install();
  assert.equal(out.code, 0, out.text);
  assert.match(out.text, /taking over the existing box: user keeper, folder .* port 8095/);
  assert.match(readFileSync(s.unit, 'utf8'), /^User=keeper$/m);
  assert.ok(existsSync(lib), 'the package\'s own unit stays where it is');
});

test('a Node.js named otherwise than node is kept when the installer runs again', () => {
  const s = server().oldBox();
  const node24 = s.at('opt/node24');
  symlinkSync(process.execPath, node24);
  const first = s.install('--nodejs', node24);
  assert.equal(first.code, 0, first.text);
  writeFileSync(s.at('stub/node'), '#!/bin/bash\nif [ "$1" = --version ]; then echo v22.1.0; exit 0; fi\nexit 1\n');
  chmodSync(s.at('stub/node'), 0o755);
  const again = s.install();
  assert.equal(again.code, 0, again.text);
  assert.ok(readFileSync(s.unit, 'utf8').includes(`ExecStart=${node24} `));
});
