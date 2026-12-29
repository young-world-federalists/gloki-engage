import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beaconChainOf, DRAND_QUICKNET } from './beacon.ts';
import { isHandinKey, newHandinKey, trimBoxUrl } from './handin.ts';
import { assertOwnKeys, readNetworkSetting as readWith } from './setting.ts';

const readNetworkSetting = (text: string) => readWith(text, { beaconChainOf, isHandinKey, trimBoxUrl });

const { hash, schemeID, ...chain } = DRAND_QUICKNET;
const [one, two] = [newHandinKey().publicKey, newHandinKey().publicKey];
const setting = (boxes: unknown[], over: object = {}) => JSON.stringify({ chain: { ...chain, ...over }, boxes });

test('two boxes with a key each, by their addresses', () => {
  const network = readNetworkSetting(setting([{ url: 'https://a.test/', key: one }, { url: 'https://b.test', key: two }]));
  assert.deepEqual(network.boxes, ['https://a.test', 'https://b.test']);
  assert.deepEqual(network.keys, { 'https://a.test': one, 'https://b.test': two });
  assert.deepEqual(network.sources, network.boxes);
  assert.equal(network.chain.hash, hash);
  // Two boxes behind one server, each under its own path, are two boxes.
  assert.equal(readNetworkSetting(setting(['https://a.test/1', 'https://a.test/2'])).boxes.length, 2);
});

test('one box named twice is refused, by address or by key (H1-4)', () => {
  assert.throws(() => readNetworkSetting(setting([{ url: 'https://a.test', key: one }, { url: 'https://a.test/', key: one }])), /named twice/);
  assert.throws(() => readNetworkSetting(setting([{ url: 'https://a.test', key: one }, { url: 'https://A.test:443', key: two }])), /named twice/);
  assert.throws(() => assertOwnKeys(readNetworkSetting(setting([{ url: 'https://a.test', key: one }, { url: 'https://other.test', key: one }]))), /one ballot box named twice/);
  assertOwnKeys(readNetworkSetting(setting([{ url: 'https://a.test', key: one }, { url: 'https://b.test', key: two }])));
  assert.throws(() => readNetworkSetting(setting([{ url: 'https://a.test', key: 'x' }])), /is not a key/);
});

test('a chain hash or scheme that is given must fit', () => {
  const boxes = ['https://a.test'];
  assert.equal(readNetworkSetting(setting(boxes, { hash, schemeID })).chain.hash, hash);
  assert.throws(() => readNetworkSetting(setting(boxes, { hash, beacon_id: 'other' })), /hash does not fit/);
  assert.throws(() => readNetworkSetting(setting(boxes, { schemeID: 'pedersen-bls-chained' })), /scheme/);
});
