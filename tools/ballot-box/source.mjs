// The SecretBallot contract's source as a node takes it: every file by the
// path the imports use. Deploying and joining both send it.
import { readFile } from 'node:fs/promises';

const DIR = new URL('../../src/assets/contracts/sol/ballot/', import.meta.url);
const FILES = [
  'SecretBallot.sol',
  'vendor/SemaphoreVerifier.sol',
  'vendor/SemaphoreVerifierKeyPts.sol',
  'vendor/Constants.sol',
  'vendor/PoseidonT3.sol',
];

export const CONTRACT = 'SecretBallot';

export async function ballotSource() {
  const entries = await Promise.all(FILES.map(async (f) => [f, await readFile(new URL(f, DIR), 'utf8')]));
  return Object.fromEntries(entries);
}

export const ARTIFACTS = {
  wasm: new URL('../../public/ballot/semaphore-16.wasm', import.meta.url).pathname,
  zkey: new URL('../../public/ballot/semaphore-16.zkey', import.meta.url).pathname,
};
