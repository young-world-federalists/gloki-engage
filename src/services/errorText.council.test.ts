// What an error says to the person, and which errors mean "the node was not reached" (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coded, errorKind, errorText, failureText, isSlowLine, isUnreachable, isWrongTime, resumeFailure } from './errorText.ts';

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

test('a request turned away for its time never ends a session, and sends the person to the clock', () => {
  const said = 'query expired, or its time is wrong: check the clock';
  // As the client throws it, as the stream does, with its code, and as the text the store and the sign-in page keep.
  for (const err of [new Error(said), new Error(`event stream: ${said}`), coded(said, 'clock'), new Error('x', { cause: coded(said, 'clock') }), `unreachable: Error: ${said}`]) {
    assert.equal(isUnreachable(err), true, String(err));
    assert.equal(isWrongTime(err), true, String(err));
    assert.equal(errorKind(err), 'clock', String(err));
  }
  assert.match(errorText(new Error(said), english), /date or time on this device/);
  // Nothing went through, and that is known.
  assert.match(failureText(coded(said, 'clock'), english, (error) => `It was not sent. ${error}`), /^It was not sent\. The date/);
});

test('a kept session that a wrong clock stops is told apart from a node that is away, and from one that ended', () => {
  const said = 'query expired, or its time is wrong: check the clock';
  // With its code, and as the text the store hands on (store/slices/userSlice.ts `fetchContracts`).
  for (const err of [coded(said, 'clock'), `unreachable: Error: ${said}`, `unreachable: could not read the profile: Error: ${said}`]) assert.equal(resumeFailure(err), 'clock', String(err));
  for (const err of [coded('stopped arriving: slow line', 'slow-line'), 'unreachable: Error: The list of contracts stopped arriving: slow line, timed out']) assert.equal(resumeFailure(err), 'slowLine', String(err));
  for (const err of [new TypeError('Failed to fetch'), 'unreachable: TypeError: Failed to fetch', String(coded('The request reached the node too late: timed out', 'unreachable', new Error(said)))]) assert.equal(resumeFailure(err), 'unreachable', String(err));
  for (const err of [new Error('Please sign in again.'), coded('no', 'refused')]) assert.equal(resumeFailure(err), null, String(err));
});

test('one that was only late is a node that could not be reached', () => {
  const late = coded('The request reached the node too late: timed out', 'unreachable', new Error('query expired, or its time is wrong: check the clock'));
  assert.equal(isWrongTime(late), false);
  assert.equal(errorKind(late), 'network');
  assert.equal(isUnreachable(String(late)), true);
});

test('other words about time are not the clock', () => {
  for (const err of [new Error('timed out'), new Error('The proposal has expired'), new Error('query already used'), new Error('Please sign in again.'), null]) assert.equal(isWrongTime(err), false, String(err));
});

test('what the verified list refuses has a sentence of its own, never "reload the page"', () => {
  const says: [string, string, RegExp][] = [
    ['You have asked as many people as you can', 'askLimit', /50 people.*Take back/],
    ['No founder is named yet', 'noFounder', /has not named/],
    ['Only the named founder can start verification', 'notFounder', /named can start/],
    ['Verification has not started', 'notStarted', /Nobody is verified/],
    ['Verification has already started', 'alreadyStarted', /already been started.*not started a second time/],
    ['Someone else is being verified right now', 'placeTaken', /Someone else is being verified/],
    ['Someone else holds the place now', 'placeMoved', /Someone else holds the place now, so nothing was changed/],
    ['Nobody holds the place now', 'placeFree', /already free/],
    ['Too long', 'tooLong', /longer than/],
  ];
  for (const [words, kind, sentence] of says) {
    for (const err of [new Error(words), coded(words, 'refused'), new Error(`execution reverted: ${words}`)]) {
      assert.equal(errorKind(err), kind);
      assert.match(errorText(err, english), sentence);
      assert.doesNotMatch(errorText(err, english), /Reload|did not go through/);
    }
  }
  assert.equal(errorKind(coded('A label is too long', 'refused')), 'refused');
});

test('an answer that stopped on its way is the person\'s connection: unreachable, so the session stays, also as stored text', () => {
  const stopped = coded('The list of contracts stopped arriving: slow line, timed out', 'slow-line');
  for (const err of [stopped, `unreachable: ${String(stopped)}`]) {
    assert.equal(isSlowLine(err), true, String(err));
    assert.equal(isUnreachable(err), true, String(err));
  }
  assert.equal(errorKind(stopped), 'network');
  assert.equal(isWrongTime(stopped), false);
  for (const err of [new Error('The node did not answer: timed out'), coded('no answer', 'unreachable'), coded('query expired', 'clock')]) {
    assert.equal(isSlowLine(err), false, String(err));
  }
});
