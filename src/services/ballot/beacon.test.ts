import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import {
  DRAND_QUICKNET as QUICKNET,
  beaconOf,
  boxShareOf,
  checkBoxShare,
  checkRoundShare,
  checkRoundSignature,
  combineRoundShares,
  firstRoundFrom,
  newBoxSecret,
  roundTime,
  signRoundShare,
} from './beacon.ts';
import { failsWith, twoBoxes } from './testSupport.ts';

// Round 1000 of drand's public quicknet, as api.drand.sh serves it.
const SCHEDULE = { genesis_time: 1_790_000_000, period: 60 };
const QUICKNET_ROUND_1000 = 'b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39';

test('the round check accepts a real drand quicknet round, so public drand can stand in for the boxes', () => {
  assert.equal(checkRoundSignature(QUICKNET, 1000, QUICKNET_ROUND_1000), true);
  assert.equal(checkRoundSignature(QUICKNET, 1001, QUICKNET_ROUND_1000), false);
});

test('two boxes: each part checks against its own box, and only all parts together sign the round', () => {
  const { shares, chain, parts, signature } = twoBoxes();
  const [a, b] = parts(7);
  assert.equal(checkRoundShare(shares[0], 7, a), true);
  assert.equal(checkRoundShare(shares[1], 7, b), true);
  assert.equal(checkRoundShare(shares[0], 7, b), false);
  assert.equal(checkRoundShare(shares[0], 8, a), false);
  assert.equal(checkRoundSignature(chain, 7, signature(7)), true);
  assert.equal(checkRoundSignature(chain, 7, a), false);
  assert.equal(checkRoundSignature(chain, 7, b), false);
  assert.equal(checkRoundSignature(chain, 8, signature(7)), false);
  assert.equal(checkRoundSignature(chain, 7, combineRoundShares([a, a])), false);
});

test('three boxes work the same way', () => {
  const secrets = [newBoxSecret(), newBoxSecret(), newBoxSecret()];
  const chain = beaconOf(secrets.map((s) => boxShareOf(s, SCHEDULE)), SCHEDULE);
  const parts = secrets.map((s) => signRoundShare(s, 3));
  assert.equal(checkRoundSignature(chain, 3, combineRoundShares(parts)), true);
  assert.equal(checkRoundSignature(chain, 3, combineRoundShares(parts.slice(0, 2))), false);
});

test('a box must prove it holds its key', async () => {
  const honest = boxShareOf(newBoxSecret(), SCHEDULE);
  const other = boxShareOf(newBoxSecret(), SCHEDULE);
  assert.equal(checkBoxShare(honest, SCHEDULE), true);
  assert.equal(checkBoxShare({ public_key: honest.public_key, possession: other.possession }, SCHEDULE), false);
  assert.equal(checkBoxShare({ public_key: 'not hex', possession: honest.possession }, SCHEDULE), false);
  await failsWith('bad-beacon', () => beaconOf([honest, { ...other, possession: honest.possession }], SCHEDULE));
  await failsWith('bad-beacon', () => beaconOf([honest, honest], SCHEDULE));
});

test('a share is bound to the schedule its box signs on', async () => {
  // Boxes sign a round when it is due on their own schedule. If a share passed
  // on a later schedule, a round could look far off and already be signed.
  const secrets = [newBoxSecret(), newBoxSecret()];
  const shares = secrets.map((s) => boxShareOf(s, SCHEDULE));
  for (const other of [{ ...SCHEDULE, genesis_time: SCHEDULE.genesis_time + 3600 }, { ...SCHEDULE, period: 120 }]) {
    assert.equal(checkBoxShare(shares[0], other), false);
    await failsWith('bad-beacon', () => beaconOf(shares, other));
  }
  assert.notEqual(beaconOf(shares, SCHEDULE).hash, beaconOf(secrets.map((s) => boxShareOf(s, { ...SCHEDULE, period: 120 })), { ...SCHEDULE, period: 120 }).hash);
});

test('the rogue-key attack is what the proof of possession stops', async () => {
  // The attacker publishes last: a key chosen so that the sum is a key they alone hold.
  const honest = boxShareOf(newBoxSecret(), SCHEDULE);
  const attackerSecret = newBoxSecret();
  const wanted = bls.G2.Point.fromBytes(bls.shortSignatures.getPublicKey(attackerSecret).toBytes());
  const rogueKey = bytesToHex(wanted.subtract(bls.G2.Point.fromBytes(hexToBytes(honest.public_key))).toBytes());
  // Without the check the beacon's key would be the attacker's own:
  assert.equal(bytesToHex(bls.G2.Point.fromBytes(hexToBytes(honest.public_key)).add(bls.G2.Point.fromBytes(hexToBytes(rogueKey))).toBytes()), bytesToHex(wanted.toBytes()));
  // The attacker can't prove possession of the rogue key, whatever they send.
  await failsWith('bad-beacon', () => beaconOf([honest, { public_key: rogueKey, possession: boxShareOf(attackerSecret, SCHEDULE).possession }], SCHEDULE));
});

test('a possession proof is not a round signature, and the other way round', () => {
  const secret = newBoxSecret();
  const share = boxShareOf(secret, SCHEDULE);
  assert.equal(checkRoundShare(share, 1, share.possession), false);
  assert.equal(checkBoxShare({ public_key: share.public_key, possession: signRoundShare(secret, 1) }, SCHEDULE), false);
});

test('round times', async () => {
  const schedule = { genesis_time: 1000, period: 30 };
  const chain = beaconOf([boxShareOf(newBoxSecret(), schedule)], schedule);
  assert.equal(roundTime(chain, 1), 1000);
  assert.equal(roundTime(chain, 3), 1060);
  assert.equal(firstRoundFrom(chain, 1060), 3);
  assert.equal(firstRoundFrom(chain, 1061), 4);
  assert.equal(firstRoundFrom(chain, 5), 1);
  assert.ok(roundTime(chain, firstRoundFrom(chain, 123_456)) >= 123_456);
  await failsWith('invalid-argument', () => signRoundShare(newBoxSecret(), 0));
  await failsWith('invalid-argument', () => boxShareOf(newBoxSecret(), { genesis_time: 1000, period: 0 }));
  await failsWith('invalid-argument', () => beaconOf([boxShareOf(newBoxSecret(), schedule)], { genesis_time: 1000.5, period: 30 }));
});
