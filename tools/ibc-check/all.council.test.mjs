import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('running all checks runs the ones after a failed one, and reports each', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ibc-check-'));
  try {
    writeFileSync(join(dir, 'a.mjs'), 'process.exit(1);');
    writeFileSync(join(dir, 'b.mjs'), 'console.log("b ran");');
    writeFileSync(join(dir, 'lib.mjs'), 'process.exit(1);');
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('./all.mjs', import.meta.url)), dir], { encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stdout, /b ran/);
    assert.match(run.stdout, /FAILED {2}a\.mjs\nok {6}b\.mjs\n1 of 2 scripts passed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
