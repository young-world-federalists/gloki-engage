// Checks the two Semaphore v4 files a device needs to make a ballot's proof at
// tree depth 16: the circuit (wasm) and the proving key (zkey). They are the
// published output of Semaphore's trusted setup, 5.3 MB together. The app
// serves them from public/ballot/, so they are kept in the repo; this script
// checks them against the hashes below, and fetches them again if one is
// missing or wrong. (The small verification key is
// src/services/ballot/semaphore-16.json.)
//
//   node tools/ballot-box/fetch-artifacts.mjs
//
// Fetching tries the publisher's own host first, then the npm package that
// carries the same files (a 109 MB download, of which only these two are kept).
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

export const ARTIFACTS = new URL('../../public/ballot/', import.meta.url);
const VERSION = '4.13.0';
const FILES = {
  'semaphore-16.wasm': '06df31461d17db86897fc234f0e6e5f5e2f6add1b8c821b5c6ae75030b3e0d7c',
  'semaphore-16.zkey': '948763c7315a337b7722c0344a28af4be66fbbc618474d6dbe9036e799d1a3b5',
};
const HOST = `https://snark-artifacts.pse.dev/semaphore/${VERSION}/`;
const TARBALL = `https://registry.npmjs.org/@zk-kit/semaphore-artifacts/-/semaphore-artifacts-${VERSION}.tgz`;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function have(name) {
  try {
    return sha256(await readFile(new URL(name, ARTIFACTS))) === FILES[name];
  } catch {
    return false;
  }
}

async function keep(name, bytes) {
  if (sha256(bytes) !== FILES[name]) throw new Error(`${name}: the download does not match the expected hash`);
  const path = new URL(name, ARTIFACTS);
  await writeFile(new URL(`${name}.part`, ARTIFACTS), bytes);
  await rename(new URL(`${name}.part`, ARTIFACTS), path);
}

async function fromHost(names) {
  for (const name of names) {
    const res = await fetch(HOST + name);
    if (!res.ok) throw new Error(`${HOST}${name}: ${res.status}`);
    await keep(name, new Uint8Array(await res.arrayBuffer()));
  }
}

/** Reads the wanted files out of the npm tarball as it streams by. */
async function fromTarball(names) {
  const res = await fetch(TARBALL);
  if (!res.ok) throw new Error(`${TARBALL}: ${res.status}`);
  const wanted = new Set(names.map((n) => `package/${n}`));
  let buffer = Buffer.alloc(0);
  let file = null; // the entry being read: { name, left, chunks }
  let skip = 0; // bytes to drop: an unwanted entry's content, or padding
  for await (const chunk of Readable.fromWeb(res.body).pipe(createGunzip())) {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    while (buffer.length) {
      if (skip) {
        const n = Math.min(skip, buffer.length);
        buffer = buffer.subarray(n);
        skip -= n;
      } else if (file) {
        const n = Math.min(file.left, buffer.length);
        file.chunks.push(buffer.subarray(0, n));
        buffer = buffer.subarray(n);
        file.left -= n;
        if (file.left === 0) {
          await keep(file.name.slice('package/'.length), Buffer.concat(file.chunks));
          wanted.delete(file.name);
          if (wanted.size === 0) return;
          skip = file.pad;
          file = null;
        }
      } else {
        if (buffer.length < 512) break;
        const header = buffer.subarray(0, 512);
        buffer = buffer.subarray(512);
        const text = (from, to) => header.subarray(from, to).toString('utf8').replace(/\0.*$/, '').trim();
        const name = text(0, 100);
        if (!name) continue;
        const size = parseInt(text(124, 136), 8) || 0;
        const pad = (512 - (size % 512)) % 512;
        if (wanted.has(name) && size > 0) file = { name, left: size, pad, chunks: [] };
        else skip = size + pad;
      }
    }
  }
  if (wanted.size) throw new Error(`not in the npm package: ${[...wanted].join(', ')}`);
}

export async function fetchArtifacts(log = console.log) {
  await mkdir(ARTIFACTS, { recursive: true });
  const missing = [];
  for (const name of Object.keys(FILES)) if (!(await have(name))) missing.push(name);
  if (missing.length === 0) return;
  log(`fetching ${missing.join(', ')}`);
  try {
    await fromHost(missing);
  } catch (err) {
    log(`${err.message}; trying the npm package (109 MB)`);
    await fromTarball(missing);
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  await fetchArtifacts();
  console.log('The Semaphore files in public/ballot/ match their published hashes.');
}
