// Someone who is not signed in walks the sample round as an invented member
// (visitor.ts): nothing of that member may reach the real layer or the
// browser's session, and nothing may leave the device.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_RECORD, DEMO_ROUND, VISITOR_USER, record, resetDemoRound, round, setDemoPhase, setDemoVisitor, twoBallots } from './index.ts';
import { resultOf } from '../../pilot/rules.ts';
import { count } from './model.ts';
import { VIEWER } from './people.ts';
import { sampleRound } from './sampleRound.ts';

const R = DEMO_ROUND;
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value); },
    removeItem: (key: string) => { kept.delete(key); },
  },
});

beforeEach(() => {
  kept.clear();
  setDemoVisitor(false);
});

test('a visitor has no node and no agent id, so no real call can be made as them', () => {
  assert.equal(VISITOR_USER.publicKey, VIEWER);
  assert.match(VIEWER, /^demo-/);
  assert.equal(VISITOR_USER.serverUrl, null);
  assert.deepEqual(VISITOR_USER.contracts, []);
  assert.throws(() => { (VISITOR_USER as { serverUrl: string }).serverUrl = 'https://node.example'; });
});

test('a visitor is the invented member, whatever session this browser holds, and it ends with the demo', async () => {
  const session = JSON.stringify({ publicKey: '0xReal', serverUrl: 'https://node.example' });
  kept.set('user', session);
  setDemoVisitor(true);
  assert.equal((await round.readRound(R)).organizer, VISITOR_USER.publicKey);
  assert.equal((await round.listMembers(R))[0].agent, VISITOR_USER.publicKey);
  setDemoVisitor(false);
  assert.equal((await round.readRound(R)).organizer, '0xReal');
  assert.equal(kept.get('user'), session);
});

test('a visitor’s whole walk asks no server and writes only the demo’s own keys', async (t) => {
  const asked: unknown[] = [];
  t.mock.method(globalThis, 'fetch', (url: unknown) => { asked.push(url); return Promise.reject(new Error('no network')); });
  setDemoVisitor(true);
  resetDemoRound();
  await round.listRounds('');
  await round.cosign(R, 8);
  await round.addComment(R, { text: 'Hello' });
  setDemoPhase('voting');
  await twoBallots.checkBoxes(R);
  const sent = await twoBallots.sendBallots(R, { approval: [6], quadratic: { 6: 3 } }, () => {});
  assert.deepEqual(sent.failed, []);
  setDemoPhase('counting');
  await twoBallots.openBallots(R);
  await round.setCredit(R, 'first');
  await record.publishRecord(R);
  assert.ok((await record.readPublicResult(DEMO_RECORD)).record.credits.some((c) => c.name === 'Sam'));
  assert.deepEqual(asked, []);
  assert.ok(kept.size > 0);
  for (const key of kept.keys()) assert.match(key, /^gloki\.pilot\.demo\./);
});

test('a public result opened first shows the sample dataset’s round and stores nothing', async () => {
  const s = sampleRound();
  const ids = s.drafts.map((d) => d.id);
  const { result } = await record.readPublicResult(DEMO_RECORD);
  assert.deepEqual(result, resultOf(count('approval', ids, s.voters), count('quadratic', ids, s.voters), s.eligible));
  assert.equal(kept.size, 0);
});

test('only the demo’s own files know the visitor', () => {
  const src = fileURLToPath(new URL('../../../', import.meta.url));
  const found = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && /VISITOR_USER|setDemoVisitor/.test(readFileSync(join(src, file), 'utf8')))
    .map((file) => relative('.', file).replaceAll('\\', '/'))
    .filter((file) => !file.startsWith('services/demo/pilot/'));
  assert.deepEqual(found, ['components/pilot/demo/DemoVisitor.demo.tsx']);
});
