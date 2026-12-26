// What a box says about its partner (box.mjs, lookAtPeer). node --test tools/ballot-box/peer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookAtPeer } from './box.mjs';

const C = `0x${'ab'.repeat(32)}`;
const reply = (status, value = {}) => ({ status, json: async () => value });
/** A partner box: its /health status and the digests it holds, by "contract/poll". */
const partner = ({ health = 200, digests = {}, away = false } = {}) => async (url) => {
  if (away) throw new Error('connect ECONNREFUSED');
  const path = new URL(url).pathname;
  if (path === '/health') return reply(health, { ok: health === 200 });
  const m = path.match(/^\/vote\/(0x[0-9a-f]{64})\/(\d+)$/);
  const d = m && digests[`${m[1]}/${m[2]}`];
  return d ? reply(200, { digest: d }) : reply(429, { message: 'not ready' });
};
const URL_ = 'https://box.example.net';

test('a partner that does not answer is down', async () => {
  assert.equal(await lookAtPeer(URL_, [], new Map(), { fetcher: partner({ away: true }) }), 'down');
  assert.equal(await lookAtPeer(URL_, [], new Map(), { fetcher: partner({ health: 502 }) }), 'down');
});

test('a partner that answers 503 is there: its own /health says what is wrong', async () => {
  assert.equal(await lookAtPeer(URL_, [], new Map(), { fetcher: partner({ health: 503 }) }), 'ok');
});

test('a partner with the same reading of every open vote is ok', async () => {
  const votes = [{ contract: C, poll: 1, digest: 'd1' }];
  assert.equal(await lookAtPeer(URL_, votes, new Map(), { fetcher: partner({ digests: { [`${C}/1`]: 'd1' } }) }), 'ok');
});

test('a partner that reads a vote differently says so at once', async () => {
  const votes = [{ contract: C, poll: 1, digest: 'd1' }];
  assert.equal(await lookAtPeer(URL_, votes, new Map(), { fetcher: partner({ digests: { [`${C}/1`]: 'other' } }) }), 'reads a vote differently');
});

test('a partner without an open vote is given time, then named', async () => {
  const votes = [{ contract: C, poll: 2, digest: 'd2' }];
  const missing = new Map();
  const fetcher = partner();
  assert.equal(await lookAtPeer(URL_, votes, missing, { fetcher, at: 1000, grace: 900 }), 'ok');
  assert.equal(await lookAtPeer(URL_, votes, missing, { fetcher, at: 1899, grace: 900 }), 'ok');
  assert.equal(await lookAtPeer(URL_, votes, missing, { fetcher, at: 1900, grace: 900 }), 'missing a vote');
  // Once it has the vote, it is ok again and the clock starts over.
  const now = partner({ digests: { [`${C}/2`]: 'd2' } });
  assert.equal(await lookAtPeer(URL_, votes, missing, { fetcher: now, at: 2000, grace: 900 }), 'ok');
  assert.equal(missing.size, 0);
});

test('a vote that closed is forgotten', async () => {
  const missing = new Map([[`${C}/3`, 0]]);
  assert.equal(await lookAtPeer(URL_, [], missing, { fetcher: partner(), at: 5000 }), 'ok');
  assert.equal(missing.size, 0);
});
