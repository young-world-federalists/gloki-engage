import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beaconOf, boxShareOf, DRAND_QUICKNET, newBoxSecret, signRoundShare } from './beacon.ts';
import { fromUtf8, utf8 } from './encoding.ts';
import { failsWith, NOW, twoBoxes } from './testSupport.ts';
import { assertSafeToSeal, parseTimelock, seal, sealedTo, unseal, type Timelock } from './timelock.ts';

test('what is sealed to a round opens with that round\'s signature, and only with it', async () => {
  const { timelock, signature, parts } = twoBoxes();
  const sealed = await seal(utf8('three approvals'), timelock);
  assert.match(fromUtf8(sealed), /^-----BEGIN AGE ENCRYPTED FILE-----/);
  assert.deepEqual(sealedTo(sealed), { round: timelock.round, hash: timelock.chain.hash });
  assert.equal(fromUtf8((await unseal(sealed, timelock, signature()))!), 'three approvals');
  await failsWith('bad-beacon', () => unseal(sealed, timelock, signature(timelock.round + 1)));
  await failsWith('bad-beacon', () => unseal(sealed, timelock, parts()[0]));
});

test('a text sealed to another round or another beacon is unreadable for this poll, not an error', async () => {
  const { timelock, signature } = twoBoxes();
  const laterRound = await seal(utf8('x'), { ...timelock, round: timelock.round + 1 });
  assert.equal(await unseal(laterRound, timelock, signature()), null);
  const other = twoBoxes();
  assert.equal(await unseal(await seal(utf8('x'), other.timelock), timelock, signature()), null);
});

test('a changed or meaningless sealed text is unreadable', async () => {
  const { timelock, signature } = twoBoxes();
  const sealed = fromUtf8(await seal(utf8('x'), timelock));
  const lines = sealed.split('\n');
  lines[4] = lines[4].slice(0, 10) + (lines[4][10] === 'A' ? 'B' : 'A') + lines[4].slice(11);
  assert.equal(await unseal(utf8(lines.join('\n')), timelock, signature()), null);
  assert.equal(await unseal(utf8('hello'), timelock, signature()), null);
  assert.equal(sealedTo(utf8('hello')), null);
});

test('a single box seals too: the round opens with its one signature', async () => {
  const secret = newBoxSecret();
  const schedule = { genesis_time: NOW - 1000, period: 10 };
  const chain = beaconOf([boxShareOf(secret, schedule)], schedule);
  const timelock = { kind: 'boxes' as const, chain, round: 2, sources: [{ url: 'https://box.example', share: boxShareOf(secret, schedule) }] };
  const sealed = await seal(utf8('one box'), timelock);
  assert.equal(fromUtf8((await unseal(sealed, timelock, signRoundShare(secret, 2)))!), 'one box');
});

test('a device seals only when the round comes a margin after the close, and leaves time to open', async () => {
  const { timelock, chain, rules } = twoBoxes(10);
  const due = chain.genesis_time + 9 * chain.period;
  assertSafeToSeal(timelock, due - 60, due + 3600, rules);
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 59, due + 3600, rules));
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due + 1, due + 3600, rules));
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 60, due + 3599, rules));
  await failsWith('unsafe-timelock', () => assertSafeToSeal(timelock, due - 60, due - 1, rules));
  assertSafeToSeal(timelock, due - 5, due + 10, { ...rules, margin: 5, openingWindow: 10 });
});

test('a device trusts nothing an organizer wrote into the timelock', async () => {
  const { timelock, chain, schedule, shares, rules } = twoBoxes(10);
  const safe = (t: Timelock, r = rules) => assertSafeToSeal(t, chain.genesis_time, chain.genesis_time + 86_400, r);
  safe(timelock);
  // A beacon this device was never told about, however well formed.
  const mine = newBoxSecret();
  const own = beaconOf([boxShareOf(mine, schedule)], schedule);
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: own, sources: [{ url: 'https://mine.example', share: boxShareOf(mine, schedule) }] }));
  await failsWith('unsafe-timelock', () => safe(timelock, { trustedBeacons: [] }));
  // The real boxes listed, with the organizer's own key as the beacon's.
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, public_key: own.public_key } }));
  // The real boxes and key, on a schedule that makes a signed round look far off.
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, genesis_time: chain.genesis_time + 3600 } }));
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: { ...chain, period: 3600 } }));
  // One real box left out, so the other could open alone.
  await failsWith('unsafe-timelock', () => safe({ ...timelock, sources: timelock.sources.slice(0, 1) }));
  await failsWith('unsafe-timelock', () => safe({ ...timelock, chain: beaconOf(shares.slice(0, 1), schedule), sources: timelock.sources.slice(0, 1) }));
});

test('the one outside beacon a device accepts is drand quicknet, value for value, and only if told to', async () => {
  const round = 30_000_000_000;
  const due = DRAND_QUICKNET.genesis_time + (round - 1) * DRAND_QUICKNET.period;
  const drand: Timelock = { kind: 'drand', chain: DRAND_QUICKNET, round, sources: [{ url: 'https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971' }] };
  const check = (t: Timelock, trusted = [DRAND_QUICKNET.hash]) => assertSafeToSeal(t, due - 60, due + 3600, { trustedBeacons: trusted });
  check(drand);
  await failsWith('unsafe-timelock', () => check(drand, []));
  const other = twoBoxes();
  await failsWith('unsafe-timelock', () => check({ ...drand, chain: { ...DRAND_QUICKNET, public_key: other.chain.public_key } }));
  await failsWith('unsafe-timelock', () => check({ ...drand, chain: { ...DRAND_QUICKNET, genesis_time: DRAND_QUICKNET.genesis_time + 3600 } }));
});

test('a poll\'s timelock is read strictly', async () => {
  const { timelock } = twoBoxes();
  assert.deepEqual(parseTimelock(JSON.stringify(timelock)), timelock);
  const bad = [
    '',
    '{}',
    'null',
    '7',
    JSON.stringify({ ...timelock, round: 0 }),
    JSON.stringify({ ...timelock, kind: 'trust-me' }),
    JSON.stringify({ ...timelock, sources: [] }),
    JSON.stringify({ ...timelock, sources: [null] }),
    JSON.stringify({ ...timelock, sources: [{ url: 7, share: timelock.sources[0].share }] }),
    JSON.stringify({ ...timelock, sources: [{ url: 'javascript:alert(1)', share: timelock.sources[0].share }] }),
    JSON.stringify({ ...timelock, sources: [{ url: 'https://box.example' }] }),
    JSON.stringify({ ...timelock, sources: [{ url: 'https://box.example', share: { public_key: 'zz', possession: 'zz' } }] }),
    JSON.stringify({ ...timelock, chain: null }),
    JSON.stringify({ ...timelock, chain: { ...timelock.chain, period: 0 } }),
    JSON.stringify({ ...timelock, chain: { ...timelock.chain, public_key: 'abc' } }),
  ];
  for (const text of bad) await failsWith('malformed', () => parseTimelock(text));
});
