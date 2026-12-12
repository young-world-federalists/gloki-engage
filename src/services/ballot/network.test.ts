import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchRoundSignature, submitBallotCode } from './network.ts';
import { failsWith, NOW, twoBoxes } from './testSupport.ts';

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
  const answers = await submitBallotCode(['https://a.example', 'https://b.example/box/', 'https://down.example'], 'gloki-ballot-1.abc', fetcher);
  assert.deepEqual(answers, [
    { url: 'https://a.example', ok: true, message: 'recorded' },
    { url: 'https://b.example/box/', ok: false, message: 'this box is busy' },
    { url: 'https://down.example', ok: false, message: 'fetch failed' },
  ]);
  assert.deepEqual(seen.map((s) => s.url), ['https://a.example/ballot', 'https://b.example/box/ballot', 'https://down.example/ballot']);
  assert.ok(seen.every((s) => s.body === '{"code":"gloki-ballot-1.abc"}' && s.credentials === 'omit'));
});

test('the round is collected from every box, each part checked, and the sum checked against the beacon', async () => {
  const { timelock, parts, signature, chain } = twoBoxes();
  const byHost = new Map(timelock.sources.map((s, i) => [new URL(s.url).host, parts()[i]]));
  const fetcher = fake((url) => json({ round: timelock.round, part: byHost.get(url.host) }));
  assert.equal(await fetchRoundSignature(timelock, fetcher), signature());

  const swapped = fake((url) => json({ part: [...byHost.entries()].find(([host]) => host !== url.host)![1] }));
  await failsWith('bad-beacon', () => fetchRoundSignature(timelock, swapped));
  const oneDown = fake((url) => (url.host.startsWith('box-1') ? json({ part: byHost.get(url.host) }) : json({ message: 'down' }, 503)));
  await failsWith('network', () => fetchRoundSignature(timelock, oneDown));
  const early = fake(() => json({ message: 'this round is not due yet' }, 425));
  await failsWith('too-early', () => fetchRoundSignature(timelock, early));
  // The device does not even ask before the round is due.
  const future = { ...timelock, round: Math.ceil((NOW + 3600 - chain.genesis_time) / chain.period) + 1 };
  await failsWith('too-early', () => fetchRoundSignature(future, fake(() => assert.fail('asked a box'))));
});

test('a public drand network: the first endpoint that answers, and its signature is still checked', async () => {
  const { timelock, signature } = twoBoxes();
  const drand = { ...timelock, kind: 'drand' as const, sources: [{ url: 'https://down.example/chain' }, { url: 'https://api.example/chain' }] };
  const asked: string[] = [];
  const fetcher = fake((url) => {
    asked.push(url.href);
    return url.host === 'down.example' ? json({}, 502) : json({ round: drand.round, signature: signature() });
  });
  assert.equal(await fetchRoundSignature(drand, fetcher), signature());
  assert.deepEqual(asked, [`https://down.example/chain/public/${drand.round}`, `https://api.example/chain/public/${drand.round}`]);
  await failsWith('bad-beacon', () => fetchRoundSignature(drand, fake(() => json({ signature: signature(drand.round + 1) }))));
});
