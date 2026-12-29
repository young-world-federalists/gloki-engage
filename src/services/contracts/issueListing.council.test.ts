// An issue listed twice in its community is read where it was listed first.
//   node --test src/services/contracts/issueListing.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstListings } from './issueListing.ts';

const sam = { address: 'https://sam.example', agent: '0xSam', contract: '0xAb01' };
const eve = { address: 'https://eve.example', agent: '0xEve', contract: '0xAb01' };
const other = { address: 'https://eve.example', agent: '0xEve', contract: '0xAb02' };

test('a later listing of the same issue is left out, whoever made it and however its id is written', () => {
  assert.deepEqual(firstListings([sam, eve]), [sam]);
  assert.deepEqual(firstListings([sam, other, { ...eve, contract: '0xaB01' }]), [sam, other]);
  assert.deepEqual(firstListings([sam, { ...sam, address: 'https://new.example' }]), [sam]);
});

test('the order of the list is kept', () => {
  assert.deepEqual(firstListings([other, sam, eve, other]), [other, sam]);
  assert.deepEqual(firstListings([]), []);
});
