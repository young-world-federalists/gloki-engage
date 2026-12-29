// Who this browser keeps signed in, as its storage gives it (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStoredUser, readStoredUser } from './storedUser.ts';

test('a kept session is read; anything else is no session', () => {
  assert.deepEqual(parseStoredUser('{"publicKey":"0xa","serverUrl":"https://n.test"}'), { publicKey: '0xa', serverUrl: 'https://n.test' });
  for (const text of [null, '', 'null', '{', '[]', '7', '{"publicKey":"0xa"}', '{"publicKey":1,"serverUrl":"x"}']) assert.equal(parseStoredUser(text), null);
});

test('storage that is blocked is no session, and no crash', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
  assert.equal(readStoredUser(), null);
});
