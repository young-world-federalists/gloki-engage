// The issue's writes as issueWrites.ts lists them, checked against the contract's source.
//   node --test src/services/contracts/issueWrites.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectorOf } from '@ouripoupko/ibc';
import {
  COMMENT_WRITES,
  DECISION_WRITES,
  PASS_WRITE,
  ROOT_WRITES,
  SECOND_WRITES,
  SOLUTIONS_WRITES,
  STAGE_WRITE,
  unchangedBy,
} from './issueWrites.ts';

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
  assert.deepEqual(sorted(source.GlokiEngageInitiative ?? []), sorted([...ROOT_WRITES, PASS_WRITE, STAGE_WRITE]));
  assert.deepEqual(sorted(source.Solutions ?? []), sorted(SOLUTIONS_WRITES));
  assert.deepEqual(sorted(source.Decision ?? []), sorted(DECISION_WRITES));
});

test('a write to one part leaves the other parts alone; the pass changes every part, the stage the root and Decision', () => {
  const s = (sig: string) => selectorOf(sig);
  assert.ok(unchangedBy('solutions').has(s('set_property(string,string)')));
  assert.ok(unchangedBy('decision').has(s('set_property(string,string)')));
  assert.ok(!unchangedBy('root').has(s('set_property(string,string)')));
  assert.ok(unchangedBy('root').has(s('allocate(uint256[],uint256[])')));
  assert.ok(unchangedBy('solutions').has(s('allocate(uint256[],uint256[])')));
  assert.ok(!unchangedBy('decision').has(s('allocate(uint256[],uint256[])')));
  assert.ok(unchangedBy('decision').has(s('approve(uint256)')));
  assert.ok(!unchangedBy('solutions').has(s('approve(uint256)')));
  for (const part of ['root', 'solutions', 'decision'] as const) assert.ok(!unchangedBy(part).has(s(PASS_WRITE)), part);
  assert.ok(!unchangedBy('root').has(s(STAGE_WRITE)));
  assert.ok(!unchangedBy('decision').has(s(STAGE_WRITE)));
  assert.ok(unchangedBy('solutions').has(s(STAGE_WRITE)));
});

test('selectors are the node\'s: four bytes, lower-case hex', () => {
  for (const part of ['root', 'solutions', 'decision'] as const) {
    for (const selector of unchangedBy(part)) assert.match(selector, /^0x[0-9a-f]{8}$/);
  }
});

/** The body of the first function `name` that has one (an interface's has none), without its braces. */
function bodyOf(name: string): string {
  for (const m of SOURCE.matchAll(new RegExp(`function\\s+${name}\\s*\\(`, 'g'))) {
    const open = SOURCE.indexOf('{', m.index ?? 0);
    const semi = SOURCE.indexOf(';', m.index ?? 0);
    if (open < 0 || (semi >= 0 && semi < open)) continue;
    let depth = 0;
    for (let i = open; i < SOURCE.length; i++) {
      if (SOURCE[i] === '{') depth++;
      else if (SOURCE[i] === '}' && --depth === 0) return SOURCE.slice(open + 1, i);
    }
  }
  throw new Error(`no body for ${name}`);
}
const nameOf = (signature: string): string => signature.slice(0, signature.indexOf('('));

test('a view of the discussion, or of the seconds, keeps its answer through every other write, a move included', () => {
  const s = (sig: string) => selectorOf(sig);
  for (const view of ['get_discussion', 'get_comments', 'get_comment_votes']) {
    const kept = unchangedBy('root', view);
    for (const w of [STAGE_WRITE, 'set_property(string,string)', 'upvote()', 'add_co_author(address)', 'enter(bytes32)', 'approve(uint256)', 'allocate(uint256[],uint256[])']) assert.ok(kept.has(s(w)), `${view} ${w}`);
    for (const w of [...COMMENT_WRITES, PASS_WRITE]) assert.ok(!kept.has(s(w)), `${view} ${w}`);
  }
  for (const view of ['get_votes', 'get_my_vote']) {
    const kept = unchangedBy('root', view);
    for (const w of [STAGE_WRITE, 'set_property(string,string)', 'add_comment(string,uint256,string,string)', 'add_proposal(string,string[],string[],string,string[],string)']) assert.ok(kept.has(s(w)), `${view} ${w}`);
    for (const w of [...SECOND_WRITES, PASS_WRITE]) assert.ok(!kept.has(s(w)), `${view} ${w}`);
  }
  const overview = unchangedBy('root', 'get_overview');
  for (const w of [...COMMENT_WRITES, 'enter(bytes32)', 'approve(uint256)']) assert.ok(overview.has(s(w)), w);
  for (const w of [STAGE_WRITE, PASS_WRITE, 'set_property(string,string)', 'upvote()', 'add_co_author(address)', 'set_details(string,string,string[],string[])']) assert.ok(!overview.has(s(w)), w);
});

test('a move changes the vote\'s state, not its ballots or backings; a view of another part reads as its part', () => {
  const s = (sig: string) => selectorOf(sig);
  for (const view of ['get_allocations', 'get_my_allocation', 'get_stakes', 'get_my_stake']) {
    assert.ok(unchangedBy('decision', view).has(s(STAGE_WRITE)), view);
    assert.ok(!unchangedBy('decision', view).has(s('allocate(uint256[],uint256[])')), view);
    assert.ok(!unchangedBy('decision', view).has(s(PASS_WRITE)), view);
  }
  assert.ok(!unchangedBy('decision', 'get_config').has(s(STAGE_WRITE)));
  assert.equal(unchangedBy('solutions', 'get_overview'), unchangedBy('solutions'));
  assert.equal(unchangedBy('root', 'has_entered'), unchangedBy('root'));
});

test('the contract bears it out: what each view reads, and what each write touches', () => {
  const touches = (body: string, words: string[]) => words.some((w) => new RegExp(`\\b${w}\\b`).test(body));
  // The discussion's views read only the comments and their votes.
  assert.match(bodyOf('get_discussion').replace(/\s+/g, ' '), /^ ?d\.comments = comments; d\.votes = _commentVotes\(\); ?$/);
  assert.ok(!touches(bodyOf('get_overview'), ['comments', 'commentVotes', '_commentVotes']));
  // The seconds' views read only the problem votes.
  for (const view of ['get_votes', 'get_my_vote']) assert.ok(!touches(bodyOf(view), ['comments', 'stage', 'properties', 'coAuthors', 'details']), view);
  // No other root write touches the discussion, or the seconds.
  for (const w of [...ROOT_WRITES, STAGE_WRITE]) {
    const body = bodyOf(nameOf(w));
    if (!(COMMENT_WRITES as readonly string[]).includes(w)) assert.ok(!touches(body, ['comments', 'commentVotes', 'commentVoteIndex', '_comment']), w);
    if (!(SECOND_WRITES as readonly string[]).includes(w)) assert.ok(!touches(body, ['problemVote', 'voters', '_setProblemVote']), w);
  }
  // `enter` only lets its member act.
  assert.match(bodyOf('enter').replace(/\s+/g, ' '), /^ ?entered\[msg\.sender\] = true; ?$/);
  // Of the vote's views only `get_config` reads the stage.
  assert.match(bodyOf('get_config'), /root\.get_stage\(\)/);
  for (const view of ['get_allocations', 'get_my_allocation', 'get_stakes', 'get_my_stake']) assert.ok(!/stage/i.test(bodyOf(view)), view);
});
