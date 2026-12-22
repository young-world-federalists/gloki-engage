// The issue's writes as issueWrites.ts lists them, checked against the contract's source.
//   node --test src/services/contracts/issueWrites.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectorOf } from '@ouripoupko/ibc';
import { DECISION_WRITES, ROOT_WRITES, SHARED_WRITES, SOLUTIONS_WRITES, unchangedBy } from './issueWrites.ts';

const SOURCE = readFileSync(new URL('../../assets/contracts/sol/GlokiEngageInitiative.sol', import.meta.url), 'utf8');

/** Every function that writes, as `contract → signatures`, from the source (views, pure and private left out). */
function writesInSource(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const starts = [...SOURCE.matchAll(/^(contract|interface|library) (\w+)/gm)].map((m) => ({ at: m.index ?? 0, name: m[2] }));
  for (const m of SOURCE.matchAll(/function\s+(\w+)\s*\(([^)]*)\)([^{;]*)[{;]/g)) {
    const owner = starts.filter((c) => c.at <= (m.index ?? 0)).pop()?.name ?? '';
    if (owner.startsWith('I') || /\b(view|pure|private|internal)\b/.test(m[3])) continue;
    const types = m[2].split(',').map((p) => p.trim()).filter(Boolean).map((p) => p.split(/\s+/)[0]);
    (out[owner] ??= []).push(`${m[1]}(${types.join(',')})`);
  }
  return out;
}

test('every write of the issue is listed once, in the contract that has it', () => {
  const source = writesInSource();
  const sorted = (list: readonly string[]) => [...list].sort();
  assert.deepEqual(sorted(source.GlokiEngageInitiative ?? []), sorted([...ROOT_WRITES, ...SHARED_WRITES]));
  assert.deepEqual(sorted(source.Solutions ?? []), sorted(SOLUTIONS_WRITES));
  assert.deepEqual(sorted(source.Decision ?? []), sorted(DECISION_WRITES));
});

test('a write to one part leaves the other parts alone; the pass and the stage change every part', () => {
  const s = (sig: string) => selectorOf(sig);
  assert.ok(unchangedBy('solutions').has(s('set_property(string,string)')));
  assert.ok(unchangedBy('decision').has(s('set_property(string,string)')));
  assert.ok(!unchangedBy('root').has(s('set_property(string,string)')));
  assert.ok(unchangedBy('root').has(s('allocate(uint256[],uint256[])')));
  assert.ok(unchangedBy('solutions').has(s('allocate(uint256[],uint256[])')));
  assert.ok(!unchangedBy('decision').has(s('allocate(uint256[],uint256[])')));
  assert.ok(unchangedBy('decision').has(s('approve(uint256)')));
  assert.ok(!unchangedBy('solutions').has(s('approve(uint256)')));
  for (const shared of SHARED_WRITES) {
    for (const part of ['root', 'solutions', 'decision'] as const) assert.ok(!unchangedBy(part).has(s(shared)), `${shared} ${part}`);
  }
});

test('selectors are the node\'s: four bytes, lower-case hex', () => {
  for (const part of ['root', 'solutions', 'decision'] as const) {
    for (const selector of unchangedBy(part)) assert.match(selector, /^0x[0-9a-f]{8}$/);
  }
});
