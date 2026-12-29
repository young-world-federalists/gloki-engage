import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boxDigests, fetchRoundSignature, submitBallotCode } from './network.ts';
import { failsWith, NOW, testNetwork } from './testSupport.ts';

type Route = (url: URL, init?: RequestInit) => Response | Promise<Response>;
const fake = (route: Route): typeof fetch => (async (input: RequestInfo | URL, init?: RequestInit) => route(new URL(String(input)), init)) as typeof fetch;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

test('a ballot code goes to every box, and each box\'s answer comes back', async () => {
  const seen: { url: string; body: string; credentials?: string }[] = [];
  const fetcher = fake(async (url, init) => {
    seen.push({ url: url.href, body: String(init?.body), credentials: init?.credentials });
    if (url.host === 'down.example') throw new TypeError('fetch failed');
    return url.host === 'a.example' ? json({ ok: true, message: 'recorded' }) : json({ ok: false, message: 'this box is busy' }, 429);
  });
  const answers = await submitBallotCode(['https://a.example', 'https://b.example/box/', 'https://down.example'], 'gloki-ballot-2.abc', fetcher);
  assert.deepEqual(answers, [
    { url: 'https://a.example', ok: true, message: 'recorded', status: 200 },
    { url: 'https://b.example/box/', ok: false, message: 'this box is busy', status: 429 },
    { url: 'https://down.example', ok: false, message: 'fetch failed' },
  ]);
  assert.deepEqual(seen.map((s) => s.url), ['https://a.example/ballot', 'https://b.example/box/ballot', 'https://down.example/ballot']);
  assert.ok(seen.every((s) => s.body === '{"code":"gloki-ballot-2.abc"}' && s.credentials === 'omit'));
});

test('a box that has not read the vote yet is told apart from one that is away', async () => {
  const digest = `0x${'d'.repeat(64)}`;
  const fetcher = fake((url) => {
    if (url.host === 'down.example') throw new TypeError('fetch failed');
    return url.host === 'a.example' ? json({ digest }) : json({ message: 'no' }, url.host === 'soon.example' ? 429 : 503);
  });
  const soon: string[] = [];
  const boxes = ['https://a.example', 'https://soon.example', 'https://broken.example', 'https://down.example'];
  assert.deepEqual(await boxDigests(boxes, '0x1', 1, fetcher, (url) => soon.push(url)), [digest, null, null, null]);
  assert.deepEqual(soon, ['https://soon.example']);
});

test('the round comes from the first source that answers, in drand\'s own URL shape, and its signature is checked', async () => {
  const { timelock, signature, chain } = testNetwork();
  const sources = ['https://down.example', 'https://box-1.example/drand/'];
  const asked: string[] = [];
  const fetcher = fake((url) => {
    asked.push(url.href);
    return url.host === 'down.example' ? json({}, 502) : json({ round: timelock.round, signature: signature() });
  });
  assert.equal(await fetchRoundSignature({ ...timelock, sources }, fetcher), signature());
  assert.deepEqual(asked, [
    `https://down.example/${chain.hash}/public/${timelock.round}`,
    `https://box-1.example/drand/${chain.hash}/public/${timelock.round}`,
  ]);
});

test('a source can delay a count but not fake one', async () => {
  const { timelock, signature, chain } = testNetwork();
  // A wrong signature from the first source: the second is still asked.
  const lying = fake((url) => json({ signature: url.host.startsWith('box-1') ? signature(timelock.round + 1) : signature() }));
  assert.equal(await fetchRoundSignature(timelock, lying), signature());
  await failsWith('bad-beacon', () => fetchRoundSignature(timelock, fake(() => json({ signature: testNetwork().signature() }))));
  await failsWith('bad-beacon', () => fetchRoundSignature(timelock, fake(() => json({}))));
  await failsWith('network', () => fetchRoundSignature(timelock, fake(() => json({ message: 'down' }, 503))));
  await failsWith('network', () => fetchRoundSignature(timelock, fake(() => { throw new TypeError('fetch failed'); })));
  // drand answers 404 for a round it has not made yet; a box answers 425.
  await failsWith('too-early', () => fetchRoundSignature(timelock, fake(() => json({}, 404))));
  await failsWith('too-early', () => fetchRoundSignature(timelock, fake(() => json({ message: 'this round is not due yet' }, 425))));
  // The device does not even ask before the round is due.
  const future = { ...timelock, round: Math.ceil((NOW + 3600 - chain.genesis_time) / chain.period) + 1 };
  await failsWith('too-early', () => fetchRoundSignature(future, fake(() => assert.fail('asked a source'))));
});
