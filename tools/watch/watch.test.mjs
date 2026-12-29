// node --test tools/watch/watch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { look, lookAtAll, plan } from './watch.mjs';

const answer = (status, value) => ({ status, text: async () => (typeof value === 'string' ? value : JSON.stringify(value)) });
const healthy = { ok: true, serving: 2, node: 'ok', beacon: 'ok', count: 'ok', pair: 'ok', peers: { 'https://b.example': 'ok' } };
const box = { kind: 'box', name: 'box1', url: 'https://a.example/', keeper: 'k1' };
const node = { kind: 'node', name: 'node1', url: 'https://n.example', keeper: 'k1' };
const config = { tell: ['k1', 'k2'], targets: [box, node] };

test('a healthy box and node have no problems', async () => {
  assert.deepEqual((await look(box, async () => answer(200, healthy))).problems, []);
  assert.deepEqual((await look(node, async () => answer(200, { apiVersion: 3, minApiVersion: 3 }))).problems, []);
});

test('a box behind a web front that answers 502 is down', async () => {
  const { problems } = await look(box, async () => answer(502, '<html>Bad gateway</html>'));
  assert.equal(problems[0].code, 'http-502');
  assert.match(problems[0].text, /box program behind it is not/);
});

test('a box that does not answer at all is down', async () => {
  const { problems } = await look(box, async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); });
  assert.deepEqual(problems.map((p) => p.code), ['away']);
});

test('a box whose health is ok but whose partner lacks a vote is named', async () => {
  const { problems } = await look(box, async () => answer(200, { ...healthy, peers: { 'https://b.example': 'missing a vote' } }));
  assert.equal(problems.length, 1);
  assert.match(problems[0].text, /partner https:\/\/b\.example is missing a vote/);
});

test('a node that answers with something else than its own reply is a problem', async () => {
  assert.equal((await look(node, async () => answer(200, '<html></html>'))).problems[0].code, 'http-200');
});

test('a blip that is gone when looked at again is not told', async () => {
  let calls = 0;
  const seen = await lookAtAll([box], { fetcher: async () => (++calls === 1 ? answer(502, 'x') : answer(200, healthy)), recheckMs: 1 });
  assert.deepEqual(seen.get(box).problems, []);
});

const issueFrom = (action, number, created) => ({ number, body: action.body, created_at: new Date(created * 1000).toISOString() });

test('an outage opens one issue, assigned to the keeper, mentioning everyone to tell', () => {
  const seen = new Map([[box, { problems: [{ code: 'away', text: 'does not answer' }], info: '' }], [node, { problems: [], info: 'speaks API 3' }]]);
  const actions = plan(config, seen, [], 1000);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].title, 'box1 is down');
  assert.deepEqual(actions[0].assignees, ['k1']);
  assert.match(actions[0].body, /@k1 @k2/);
  assert.match(actions[0].body, /<!-- watch: https:\/\/a\.example -->/);
});

test('the same outage an hour later says nothing; a day later it reminds; a change is told', () => {
  const down = new Map([[box, { problems: [{ code: 'away', text: 'does not answer' }], info: '' }]]);
  const issue = issueFrom(plan(config, down, [], 1000)[0], 7, 1000);
  assert.deepEqual(plan(config, down, [issue], 1000 + 3600), []);
  const later = plan(config, down, [issue], 1000 + 24 * 3600);
  assert.deepEqual(later.map((a) => a.do), ['comment', 'edit']);
  assert.match(later[0].body, /@k1 @k2 Still down/);
  const other = new Map([[box, { problems: [{ code: 'beacon', text: 'its drand daemon is behind' }], info: '' }]]);
  assert.deepEqual(plan(config, other, [issue], 1000 + 3600).map((a) => a.do), ['comment', 'edit']);
});

test('when it answers again the issue gets a comment and closes', () => {
  const down = new Map([[box, { problems: [{ code: 'away', text: 'does not answer' }], info: '' }]]);
  const issue = issueFrom(plan(config, down, [], 1000)[0], 7, 1000);
  const back = plan(config, new Map([[box, { problems: [], info: 'carries 2 ballot contracts' }]]), [issue], 1000 + 2 * 3600);
  assert.deepEqual(back.map((a) => a.do), ['comment', 'close']);
  assert.match(back[0].body, /about 2 hours/);
});

test('a box that carries no vote while its partner carries some is named', async () => {
  const a = { kind: 'box', name: 'A', url: 'https://a.example', keeper: 'k1', partner: 'B' };
  const b = { kind: 'box', name: 'B', url: 'https://b.example', keeper: 'k2', partner: 'A' };
  const fetcher = async (url) => answer(200, { ...healthy, peers: undefined, serving: url.startsWith('https://a.') ? 2 : 0 });
  const seen = await lookAtAll([a, b], { fetcher, recheckMs: 1 });
  assert.deepEqual(seen.get(a).problems, []);
  assert.equal(seen.get(b).problems[0].code, 'carries-none');
  // Both carrying some, even different numbers (an abandoned set-up stays on one box), is fine.
  const both = await lookAtAll([a, b], { fetcher: async (url) => answer(200, { ...healthy, peers: undefined, serving: url.startsWith('https://a.') ? 2 : 1 }), recheckMs: 1 });
  assert.deepEqual(both.get(b).problems, []);
});

test('a box that could not start is named with its reason, not as a bare 503', async () => {
  const { problems } = await look(box, async () => answer(503, { ok: false, start: 'failed', reason: 'its node refuses its ibc client: the node speaks API version 4; the box\'s client speaks API 3. Update the box (tools/ballot-box/release/README.md)' }));
  assert.deepEqual(problems.map((p) => p.code), ['start']);
  assert.match(problems[0].text, /^cannot start: its node refuses its ibc client/);
});

test('a running box whose node no longer serves its client is told before it restarts', async () => {
  const { problems } = await look(box, async () => answer(503, { ...healthy, ok: false, client: 'refused: the node speaks API 4; this box\'s ibc client speaks API 3. Update the box (tools/ballot-box/release/README.md)' }));
  assert.deepEqual(problems.map((p) => p.code), ['client-refused']);
  assert.match(problems[0].text, /^will stop at its next restart: the node speaks API 4/);
});

test('a box whose client is behind but still served is told, gently', async () => {
  const { problems } = await look(box, async () => answer(200, { ...healthy, client: 'behind: the node speaks API 3 to 4; this box\'s ibc client speaks API 3. It still works, but a later node upgrade will stop it: update the box when no vote is open' }));
  assert.deepEqual(problems.map((p) => p.code), ['client-behind']);
});

test('a box says which release it runs', async () => {
  const seen = await look(box, async () => answer(200, { ...healthy, version: '1.0.0', client: 'ok' }));
  assert.deepEqual(seen.problems, []);
  assert.match(seen.info, /runs box 1\.0\.0/);
});

test('an update that was rolled back or refused reaches the keeper; one that waits does not', async () => {
  const back = await look(box, async () => answer(200, { ...healthy, update: { status: 'rolled back', version: '1.0.0', refused: '1.0.1' } }));
  assert.match(back.problems[0].text, /went back to 1\.0\.0 by itself: release 1\.0\.1/);
  const refused = await look(box, async () => answer(200, { ...healthy, update: { status: 'refused', version: '1.0.0', next: '1.0.1' } }));
  assert.match(refused.problems[0].text, /refused release 1\.0\.1/);
  const after = await look(box, async () => answer(200, { ...healthy, update: { status: 'current', version: '1.0.0', held_back: ['1.0.1'] } }));
  assert.match(after.problems[0].text, /rolled back release 1\.0\.1/);
  const held = await look(box, async () => answer(200, { ...healthy, update: { status: 'held by votes', next: '1.0.1' } }));
  assert.equal(held.problems[0].code, 'update-held');
  for (const status of ['waiting', 'waiting for partner', 'waiting for votes', 'current', 'paused']) {
    assert.deepEqual((await look(box, async () => answer(200, { ...healthy, update: { status } }))).problems, [], status);
  }
});

test('an updater that keeps failing, or has stopped, reaches the keeper; one bad hour does not', async () => {
  const at = Math.floor(Date.now() / 1000);
  const problems = async (update, more = {}) => (await look(box, async () => answer(200, { ...healthy, ...more, update }))).problems;
  for (const status of ['error', 'refused']) {
    assert.deepEqual(await problems({ status, next: '1.0.1', message: 'why', since: at - 3600, at }), [], status);
    const lasting = await problems({ status, next: '1.0.1', message: 'why', since: at - 4 * 3600, at });
    assert.equal(lasting.length, 1);
    assert.match(lasting[0].text, /why$/);
    // One that cannot say since when is told at once.
    assert.equal((await problems({ status, at })).length, 1);
  }
  const silent = await problems({ status: 'waiting', next: '1.0.1', at: at - 200 * 86400 });
  assert.deepEqual(silent.map((p) => p.code), ['update-silent']);
  assert.match(silent[0].text, /has stopped/);
  assert.deepEqual(await problems({ status: 'waiting', at: at - 3 * 3600 }), []);
  // A server that was off for two days: its updater runs within the hour.
  assert.deepEqual(await problems({ status: 'current', at: at - 2 * 86400 }, { started_at: at - 600 }), []);
});

test('ballots that do not reach the ledger, and files set aside, are named', async () => {
  const seen = await look(box, async () => answer(503, { ...healthy, ok: false, ledger: 'failing', dropped: 1, set_aside: ['pool.json.damaged'] }));
  assert.deepEqual(seen.problems.map((p) => p.code), ['ledger', 'dropped 1', 'set-aside']);
  assert.match(seen.problems[1].text, /let go of 1 ballot that/);
  assert.deepEqual((await look(box, async () => answer(200, { ...healthy, ledger: 'ok', dropped: 0, set_aside: [] }))).problems, []);
});
