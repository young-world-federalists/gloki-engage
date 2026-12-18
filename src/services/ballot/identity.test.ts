// One device secret, one key per community and per paper taken there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDENTITIES_PER_GROUP, commitmentOf, identityKeyFor, newVoterSecret, voterIdentityFor, voterIdentityFromKey } from './identity.ts';

const GROUP = '0x' + '11'.repeat(32);
const OTHER = '0x' + '22'.repeat(32);
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

test('a group\'s key gives the same identity as the secret does, whatever the case of the group\'s id', () => {
  const secret = newVoterSecret();
  assert.equal(commitmentOf(voterIdentityFromKey(identityKeyFor(secret, GROUP))), commitmentOf(voterIdentityFor(secret, GROUP)));
  assert.equal(hex(identityKeyFor(secret, GROUP.toUpperCase().replace('0X', '0x'))), hex(identityKeyFor(secret, GROUP)));
});

test('the key for one group is not the secret, and not the key for another group', () => {
  const secret = newVoterSecret();
  const key = identityKeyFor(secret, GROUP);
  assert.notEqual(hex(key), hex(secret));
  assert.notEqual(hex(key), hex(identityKeyFor(secret, OTHER)));
  // What a member copies to another device is this key: used as a secret it gives another identity, so it opens no other group.
  assert.notEqual(commitmentOf(voterIdentityFor(key, OTHER)), commitmentOf(voterIdentityFor(secret, OTHER)));
});

test('each paper a secret takes in a group has its own key; the first is the one without a turn', () => {
  const secret = newVoterSecret();
  const keys = Array.from({ length: IDENTITIES_PER_GROUP }, (_, turn) => hex(identityKeyFor(secret, GROUP, turn)));
  assert.equal(new Set(keys).size, IDENTITIES_PER_GROUP);
  assert.equal(keys[0], hex(identityKeyFor(secret, GROUP)));
  assert.equal(commitmentOf(voterIdentityFor(secret, GROUP, 3)), commitmentOf(voterIdentityFromKey(identityKeyFor(secret, GROUP, 3))));
});

test('no key past the last turn, for a short secret or without a group', () => {
  const secret = newVoterSecret();
  assert.throws(() => identityKeyFor(secret, GROUP, IDENTITIES_PER_GROUP), /turn/);
  assert.throws(() => identityKeyFor(secret, GROUP, -1), /turn/);
  assert.throws(() => identityKeyFor(secret.slice(1), GROUP), /32 bytes/);
  assert.throws(() => identityKeyFor(secret, ''), /group/);
  assert.throws(() => voterIdentityFromKey(secret.slice(1)), /32 bytes/);
});
