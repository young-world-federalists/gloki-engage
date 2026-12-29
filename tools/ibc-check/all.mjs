// Every check in this folder, one after another, also after one has failed; then each one's result.
// The node and the settings are each script's own (IBC_URL, DRAND_URLS, VITE_BALLOT_NETWORK).
//
//   node tools/ibc-check/all.mjs
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Another folder can be named, for the test beside this file.
const dir = resolve(process.argv[2] ?? fileURLToPath(new URL('.', import.meta.url)));
const scripts = readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs') && !['all.mjs', 'lib.mjs'].includes(f)).sort();
const failed = new Set();
for (const script of scripts) {
  console.log(`\n=== ${script} ===`);
  if (spawnSync(process.execPath, [join(dir, script)], { stdio: 'inherit' }).status !== 0) failed.add(script);
}
console.log('\n=== results ===');
for (const script of scripts) console.log(`${failed.has(script) ? 'FAILED' : 'ok    '}  ${script}`);
console.log(`${scripts.length - failed.size} of ${scripts.length} scripts passed`);
process.exit(failed.size || scripts.length === 0 ? 1 : 0);
