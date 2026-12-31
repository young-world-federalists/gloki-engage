// Builds a ballot box release from one commit of this repository:
//
//   node tools/ballot-box/release/build.mjs <out dir> [commit]      (commit: HEAD if left out)
//
// Writes ballot-box-<version>.tar and ballot-box-<version>.json (the manifest
// that release signers sign). Everything comes from the commit, never from
// the working tree, and the tar is written the same way every time
// (tar.mjs): two people who build the same commit get the same bytes, so each
// can check the published release against their own build before they sign
// (sign.sh). The version is tools/ballot-box/VERSION at that commit.
//
// What goes in: the box (box.mjs) and the updater (release/updater.mjs) with
// every file they import, the files they read (the verification key, the
// ballot contract's source), the box's own package.json and lock
// (release/package.json: the app's packages never change what a box runs),
// the installer and the systemd units. No node_modules: the updater installs
// them with `npm ci`, which checks every package against the lock's hashes.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pack } from './tar.mjs';

const ROOT = normalize(join(dirname(fileURLToPath(import.meta.url)), '../../..'));
export const NAME = 'gloki-ballot-box';

const ENTRIES = ['tools/ballot-box/box.mjs', 'tools/ballot-box/release/updater.mjs'];
const ALSO = [
  'tools/ballot-box/VERSION',
  'tools/ballot-box/README.md',
  'tools/ballot-box/release/README.md',
  'tools/ballot-box/release/install.sh',
  'tools/ballot-box/release/allowed_signers', // only a first install copies it to the server
  'tools/ballot-box/release/systemd/ballot-box.service',
  'tools/ballot-box/release/systemd/gloki-box-update.service',
  'tools/ballot-box/release/systemd/gloki-box-update.timer',
  'tools/ballot-box/release/systemd/restart-always.conf',
  'LICENSE',
];
const FOLDERS = ['src/assets/contracts/sol/ballot/'];
// Read by the box at run time through new URL(…, import.meta.url), but only by the app's devices: not shipped.
const NOT_SHIPPED = ['public/'];
const EXECUTABLE = /\.sh$/;

const git = (args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });

/** The files a release holds, from `commit`, by their path in the repository. */
export function releaseFiles(commit) {
  const show = (path) => git(['show', `${commit}:${path}`]);
  const files = new Map();
  const add = (path) => {
    if (files.has(path) || NOT_SHIPPED.some((p) => path.startsWith(p))) return false;
    files.set(path, show(path));
    return true;
  };
  const queue = [...ENTRIES];
  while (queue.length) {
    const path = queue.shift();
    if (!add(path)) continue;
    if (!/\.(mjs|js|ts)$/.test(path)) continue;
    const text = files.get(path).toString('utf8');
    const refs = [
      ...text.matchAll(/(?:^|[\s;])(?:import|export)\s(?:[^'";]*?\sfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]/gm),
      ...text.matchAll(/import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g),
      ...text.matchAll(/new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g),
    ].map((m) => m[1]);
    for (const ref of refs) {
      const target = normalize(join(dirname(path), ref));
      if (ref.endsWith('/')) continue; // a folder: FOLDERS lists those the box needs
      queue.push(target);
    }
  }
  for (const folder of FOLDERS) {
    for (const path of git(['ls-tree', '-r', '--name-only', commit, folder]).toString('utf8').split('\n').filter(Boolean)) add(path);
  }
  for (const path of ALSO) add(path);
  return files;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Builds the release of `commit`: { version, tar, manifest } (manifest as the exact text that is signed). */
export function build(commit = 'HEAD') {
  const full = git(['rev-parse', '--verify', `${commit}^{commit}`]).toString('utf8').trim();
  const version = git(['show', `${full}:tools/ballot-box/VERSION`]).toString('utf8').trim();
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) throw new Error(`tools/ballot-box/VERSION is not a version: ${version}`);
  const top = `ballot-box-${version}`;
  const files = releaseFiles(full);
  const entries = [...files].map(([path, data]) => ({ name: `${top}/${path}`, data, mode: EXECUTABLE.test(path) ? 0o755 : 0o644 }));
  // The box's own packages stand at the top, where Node looks for node_modules.
  entries.push({ name: `${top}/package.json`, data: git(['show', `${full}:tools/ballot-box/release/package.json`]) });
  entries.push({ name: `${top}/package-lock.json`, data: git(['show', `${full}:tools/ballot-box/release/package-lock.json`]) });
  const tar = pack(entries);
  const lock = JSON.parse(git(['show', `${full}:tools/ballot-box/release/package-lock.json`]).toString('utf8'));
  // The manifest is what signers sign: the same commit gives the same text, byte for byte.
  const manifest = JSON.stringify({
    name: NAME,
    version,
    commit: full,
    tar: `${top}.tar`,
    sha256: sha256(tar),
    size: tar.length,
    ibc_client: lock.packages?.['node_modules/@ouripoupko/ibc']?.version ?? null,
    node: '>=22.18',
  }, null, 2) + '\n';
  return { version, tar, manifest, files: entries.length };
}

// Run as a program, also through a link (the installer starts the box as /opt/gloki-ballot-box/current/…,
// a link to the release's folder): Node names a module by its real path, so the path given is resolved first.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [out, commit] = process.argv.slice(2);
  if (!out) {
    console.error('usage: build.mjs <out dir> [commit]');
    process.exit(2);
  }
  const made = build(commit);
  await mkdir(out, { recursive: true });
  await writeFile(join(out, `ballot-box-${made.version}.tar`), made.tar);
  await writeFile(join(out, `ballot-box-${made.version}.json`), made.manifest);
  process.stdout.write(made.manifest);
  console.error(`${made.files} files, ${made.tar.length} bytes`);
}
