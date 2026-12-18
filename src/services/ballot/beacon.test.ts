import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BEACON_SCHEME,
  DRAND_QUICKNET as QUICKNET,
  beaconChainOf,
  chainHashOf,
  checkRoundSignature,
  firstRoundFrom,
  isConsistentChain,
  roundTime,
} from './beacon.ts';
import { newTestBeacon } from './testBeacon.ts';
import { failsWith, testNetwork } from './testSupport.ts';

// Round 1000 of drand's public quicknet, as api.drand.sh serves it.
const QUICKNET_ROUND_1000 = 'b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39';

// A chain two drand daemons (v2.1.9) made between themselves with threshold 2,
// and two of its rounds, as their HTTP API served them.
const TWO_NODE_CHAIN = {
  public_key:
    'a2f6cfa93c9c42420e2666cd4cea6a4026b8f779eb21f72156ec286f3c2acfe5c81528ac3179a81b1105999b5b7e476b00f61cfb35483532d64031c1a0c06dda8e45105eba54f7a253869146341739b224f551d1141f03005de6086b0c889bff',
  period: 3,
  genesis_time: 1797092086,
  group_hash: '737294ac6f461d35ee080088101bdf40c104bac4c8e42c5e23b617843f501b4e',
  beacon_id: 'gloki-ballot-test',
};
const TWO_NODE_HASH = '5d7d67cd7e887a665cb4ee9979e784c4a4a6a178c4112f125e5202cb887c3283';
const TWO_NODE_ROUND_5 = 'ab538b25f207a540647eab4cb88d8b41787c22cebdfb665c155242bb21ca37446a7b2c8889b0b383478fc803efaa6066';
const TWO_NODE_ROUND_6 = '808cb3ec7b69e18bfad0b0f5ce80de0b9cae98d6c1f4149a6ccafba6106aca86d7c186524e9f280a324a336ea6e66539';

test('the chain hash is drand\'s own: quicknet\'s published hash comes out of its published values', () => {
  const { hash, schemeID, ...info } = QUICKNET;
  assert.equal(schemeID, BEACON_SCHEME);
  assert.equal(chainHashOf(info), hash);
  assert.equal(isConsistentChain(QUICKNET), true);
});

test('a chain made by two drand daemons hashes to what they report, and its rounds check', () => {
  const chain = beaconChainOf(TWO_NODE_CHAIN);
  assert.equal(chain.hash, TWO_NODE_HASH);
  assert.equal(checkRoundSignature(chain, 5, TWO_NODE_ROUND_5), true);
  assert.equal(checkRoundSignature(chain, 6, TWO_NODE_ROUND_6), true);
  assert.equal(checkRoundSignature(chain, 6, TWO_NODE_ROUND_5), false);
  assert.equal(checkRoundSignature(QUICKNET, 5, TWO_NODE_ROUND_5), false);
});

test('the round check accepts a real drand quicknet round, so public drand can stand in for the boxes', () => {
  assert.equal(checkRoundSignature(QUICKNET, 1000, QUICKNET_ROUND_1000), true);
  assert.equal(checkRoundSignature(QUICKNET, 1001, QUICKNET_ROUND_1000), false);
  assert.equal(checkRoundSignature(QUICKNET, 1000, 'not hex'), false);
  assert.equal(checkRoundSignature(QUICKNET, 0, QUICKNET_ROUND_1000), false);
});

test('every value of a chain is under its hash', () => {
  const { chain } = testNetwork();
  assert.equal(isConsistentChain(chain), true);
  const other = newTestBeacon({ genesis_time: chain.genesis_time, period: chain.period }).chain;
  const changes: Partial<typeof chain>[] = [
    { public_key: other.public_key },
    { genesis_time: chain.genesis_time + 3600 },
    { period: chain.period * 2 },
    { group_hash: other.group_hash },
    { beacon_id: 'another' },
    { hash: other.hash },
    { schemeID: 'pedersen-bls-chained' },
    { schemeID: 'bls-unchained-on-g1' },
  ];
  for (const change of changes) assert.equal(isConsistentChain({ ...chain, ...change }), false, JSON.stringify(change));
});

test('a chain description is read strictly', async () => {
  const { public_key, period, genesis_time, group_hash, beacon_id } = testNetwork().chain;
  const info = { public_key, period, genesis_time, group_hash, beacon_id };
  beaconChainOf(info);
  beaconChainOf({ ...info, schemeID: BEACON_SCHEME });
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, schemeID: 'pedersen-bls-chained' }));
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, public_key: 'abc' }));
  // Right length, not a point of the curve.
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, public_key: 'ff'.repeat(96) }));
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, group_hash: 'zz' }));
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, period: 0 }));
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, period: 1.5 }));
  await failsWith('bad-beacon', () => beaconChainOf({ ...info, genesis_time: -1 }));
  // "default" and no id hash the same, as in drand.
  assert.equal(chainHashOf({ ...info, beacon_id: 'default' }), chainHashOf({ ...info, beacon_id: '' }));
});

test('round times', () => {
  const chain = { genesis_time: 1000, period: 30 };
  assert.equal(roundTime(chain, 1), 1000);
  assert.equal(roundTime(chain, 3), 1060);
  assert.equal(firstRoundFrom(chain, 1060), 3);
  assert.equal(firstRoundFrom(chain, 1061), 4);
  assert.equal(firstRoundFrom(chain, 5), 1);
  assert.ok(roundTime(chain, firstRoundFrom(chain, 123_456)) >= 123_456);
});
