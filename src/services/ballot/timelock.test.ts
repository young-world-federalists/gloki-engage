import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAND_QUICKNET } from './beacon.ts';
import { fromUtf8, utf8 } from './encoding.ts';
import { newTestBeacon } from './testBeacon.ts';
import { failsWith, testNetwork } from './testSupport.ts';
import { assertSafeToSeal, parseTimelock, seal, sealedTo, unseal, type Timelock } from './timelock.ts';

test('what is sealed to a round opens with that round\'s signature, and only with it', async () => {
  const { timelock, signature } = testNetwork();
  const sealed = await seal(utf8('three approvals'), timelock);
  assert.match(fromUtf8(sealed), /^-----BEGIN AGE ENCRYPTED FILE-----/);
  assert.deepEqual(sealedTo(sealed), { round: timelock.round, hash: timelock.chain.hash });
  assert.equal(fromUtf8((await unseal(sealed, timelock, signature()))!), 'three approvals');
  await failsWith('bad-beacon', () => unseal(sealed, timelock, signature(timelock.round + 1)));
  await failsWith('bad-beacon', () => unseal(sealed, timelock, testNetwork().signature()));
});

test('a text sealed to another round or another beacon is unreadable for this poll, not an error', async () => {
  const { timelock, signature } = testNetwork();
  const laterRound = await seal(utf8('x'), { ...timelock, round: timelock.round + 1 });
  assert.equal(await unseal(laterRound, timelock, signature()), null);
  const other = testNetwork();
  assert.equal(await unseal(await seal(utf8('x'), other.timelock), timelock, signature()), null);
});

test('a changed or meaningless sealed text is unreadable', async () => {
  const { timelock, signature } = testNetwork();
  const sealed = fromUtf8(await seal(utf8('x'), timelock));
  const lines = sealed.split('\n');
  lines[4] = lines[4].slice(0, 10) + (lines[4][10] === 'A' ? 'B' : 'A') + lines[4].slice(11);
  assert.equal(await unseal(utf8(lines.join('\n')), timelock, signature()), null);
  assert.equal(await unseal(utf8('hello'), timelock, signature()), null);
  assert.equal(sealedTo(utf8('hello')), null);
});

test('a device seals only when the round comes a margin after the close, and leaves time to open', async () => {
  const { timelock, chain, rules } = testNetwork(10);
  const due = chain.genesis_time + 9 * chain.period;
  assertSafeToSeal(timelock, due - 60, due + 3600, rules);
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 59, due + 3600, rules));
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due + 1, due + 3600, rules));
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 60, due + 3599, rules));
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 60, due - 1, rules));
  assertSafeToSeal(timelock, due - 5, due + 10, { ...rules, margin: 5, openingWindow: 10 });
  // A round far after the close would put the count off for as long as the organizer liked.
  assertSafeToSeal(timelock, due - 3600, due + 3600, rules);
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 3601, due + 3600, rules));
});

test('a device trusts nothing an organizer wrote into the timelock', async () => {
  const { timelock, chain, schedule, rules } = testNetwork(10);
  const safe = (t: Timelock, r = rules) => assertSafeToSeal(t, chain.genesis_time, chain.genesis_time + 86_400, r);
  safe(timelock);
  // A chain this device was never told about, however well formed.
  const own = newTestBeacon(schedule).chain;
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: own }));
  await failsWith('unsafe-timelock', () => safe(timelock, { trustedBeacons: [] }));
  // The trusted hash, with the organizer's own key behind it.
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, public_key: own.public_key } }));
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...own, hash: chain.hash } }));
  // The trusted hash and key, on a schedule that makes a signed round look far off.
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, genesis_time: chain.genesis_time + 3600 } }));
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, period: 3600 } }));
  // The trusted hash and key under a scheme whose rounds are signed another way.
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, schemeID: 'pedersen-bls-chained' } }));
});

test('public drand quicknet is accepted value for value, and only if the device was told to', async () => {
  const round = 30_000_000_000;
  const due = DRAND_QUICKNET.genesis_time + (round - 1) * DRAND_QUICKNET.period;
  const drand: Timelock = { chain: DRAND_QUICKNET, round, sources: ['https://api.drand.sh'], boxes: ['https://box-1.example'] };
  const check = (t: Timelock, trusted = [DRAND_QUICKNET.hash]) => assertSafeToSeal(t, due - 60, due + 3600, { trustedBeacons: trusted });
  check(drand);
  await failsWith('unsafe-timelock', () => check(drand, []));
  const other = testNetwork();
  await failsWith('unsafe-timelock', () => check({ ...drand, chain: { ...DRAND_QUICKNET, public_key: other.chain.public_key } }));
  await failsWith('unsafe-timelock', () => check({ ...drand, chain: { ...DRAND_QUICKNET, genesis_time: DRAND_QUICKNET.genesis_time + 3600 } }));
});

test('a poll\'s timelock is read strictly', async () => {
  const { timelock } = testNetwork();
  assert.deepEqual(parseTimelock(JSON.stringify(timelock)), timelock);
  const bad = [
    '',
    '{}',
    'null',
    '7',
    JSON.stringify({ ...timelock, round: 0 }),
    JSON.stringify({ ...timelock, sources: [] }),
    JSON.stringify({ ...timelock, sources: [null] }),
    JSON.stringify({ ...timelock, sources: [7] }),
    JSON.stringify({ ...timelock, sources: ['javascript:alert(1)'] }),
    JSON.stringify({ ...timelock, sources: ['https://box.example/ with a space'] }),
    JSON.stringify({ ...timelock, boxes: [] }),
    JSON.stringify({ ...timelock, boxes: undefined }),
    JSON.stringify({ ...timelock, boxes: ['ftp://box.example'] }),
    JSON.stringify({ ...timelock, chain: null }),
    JSON.stringify({ ...timelock, chain: { ...timelock.chain, period: 0 } }),
    JSON.stringify({ ...timelock, chain: { ...timelock.chain, public_key: 'abc' } }),
    JSON.stringify({ ...timelock, chain: { ...timelock.chain, group_hash: undefined } }),
  ];
  for (const text of bad) await failsWith('malformed', () => parseTimelock(text));
});
