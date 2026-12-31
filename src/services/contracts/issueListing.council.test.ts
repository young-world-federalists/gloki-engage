// An issue listed twice in its community is read where it was listed first.
//   node --test src/services/contracts/issueListing.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstListings, isFirstHome, oncePerIssue } from './issueListing.ts';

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

test('an issue two communities list is shown once, under the one that listed it first', () => {
  const one = { id: '0xAb01', communityId: 'c1', listedAt: 100 };
  const again = { id: '0xab01', communityId: 'c2', listedAt: 200 };
  const own = { id: '0xAb02', communityId: 'c2', listedAt: 300 };
  assert.deepEqual(oncePerIssue([one, again, own]), [one, own]);
  assert.deepEqual(oncePerIssue([again, own, one]), [own, one]);
  // The same second, or no time: the same answer whichever list came first.
  const tie = { ...again, listedAt: 100 };
  assert.deepEqual(oncePerIssue([tie, one]), [one]);
  assert.deepEqual(oncePerIssue([one, tie]), [one]);
  assert.deepEqual(oncePerIssue([{ id: 'x', communityId: 'b' }, { id: 'x', communityId: 'a' }]), [{ id: 'x', communityId: 'a' }]);
});

test('a later listing elsewhere does not change where an issue is read, in whatever order the lists arrive', () => {
  const homes = new Map();
  assert.equal(isFirstHome(homes, 'c2', { contract: '0xAB01', at: 200 }), true);
  assert.equal(isFirstHome(homes, 'c1', { contract: '0xab01', at: 100 }), true);
  assert.equal(isFirstHome(homes, 'c2', { contract: '0xAB01', at: 200 }), false);
  assert.equal(isFirstHome(homes, 'c1', { contract: '0xab01', at: 100 }), true);
});
