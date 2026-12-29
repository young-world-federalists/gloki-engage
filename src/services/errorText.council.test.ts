// What an error says to the person, and which errors mean "the node was not reached" (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coded, errorKind, errorText, failureText, isUnreachable } from './errorText.ts';

const english = (_key: string, words?: string) => words ?? '';

test('a node that restarts, or is away, is unreachable, also as the text the store keeps', () => {
  let empty: unknown;
  try { JSON.parse(''); } catch (err) { empty = err; }
  for (const err of [empty, new TypeError('Failed to fetch'), 'TypeError: Failed to fetch', String(empty), 'unreachable: could not read the profile: Error: x',
    coded('no answer', 'unreachable'), new Error('The node did not answer in time')]) assert.equal(isUnreachable(err), true, String(err));
});

test('a session that ended, or a refusal, is not', () => {
  for (const err of [new Error('Please sign in again.'), coded('no', 'refused'), 'Error: this needs your approval', null]) assert.equal(isUnreachable(err), false, String(err));
});

test('an answer that was lost never says that nothing went through', () => {
  const lost = coded('no answer from the node', 'no-answer', new TypeError('Failed to fetch'));
  assert.equal(errorKind(lost), 'noAnswer');
  assert.match(errorText(lost, english), /We do not know if it went through/);
});

test('approving with another account sends the person to the node\'s own sign-out, not to Gloki\'s', () => {
  const words = errorText(coded('approved with another account', 'other-account'), english);
  assert.match(words, /not done for this account/);
  assert.match(words, /node’s own page, press “Sign out” there/);
});

test('what did not happen is said only where that is known', () => {
  const said = (err: unknown) => failureText(err, english, (error) => `Your request was not sent. ${error}`);
  for (const code of ['no-answer', 'closed'] as const) assert.equal(said(coded('x', code)), errorText(coded('x', code), english));
  for (const code of ['dismissed', 'unreachable', 'refused', 'blocked'] as const) assert.match(said(coded('x', code)), /^Your request was not sent\. ./);
});
