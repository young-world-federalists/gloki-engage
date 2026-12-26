import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLines, canWriteTo, emptyNotes, isBlocked, isHidden, isPaused, judgeRequest, keyChanged, mergeNotes, parseNotes,
  pickConversation, sharedCommunity, storedSeq, unreadCount, withBlock, withDeclined, withResumed, withUnblock,
  type Intake, type WriteFacts,
} from './rules.ts';
import { cardIdFrom, cardMarker, visibleLanguages, withMarkers } from '../people/marker.ts';

const L = '0x1111111111111111111111111111111111111111';
const H = '0x9999999999999999999999999999999999999999';

test('a request comes only from a members-only community both are in', () => {
  const open = { name: 'Open', membersOnly: false, members: [L, H] };
  const closed = { name: 'Closed', membersOnly: true, members: [L.toUpperCase(), H] };
  assert.equal(sharedCommunity([open], L, H), null);
  assert.equal(sharedCommunity([open, closed], L, H), 'Closed');
  assert.equal(sharedCommunity([{ ...closed, members: [H] }], L, H), null);
});

const intake: Intake = {
  me: H, from: L, blocked: false, declined: false, hosted: false, joined: false, community: 'Closed', ownRequestOpen: false,
};

test('which request shows', () => {
  assert.equal(judgeRequest(intake), 'show');
  assert.equal(judgeRequest({ ...intake, blocked: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, declined: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, community: null }), 'ignore');
  assert.equal(judgeRequest({ ...intake, from: H }), 'ignore');
  assert.equal(judgeRequest({ ...intake, joined: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, hosted: true, community: null }), 'resend-pointer');
  assert.equal(judgeRequest({ ...intake, hosted: true, blocked: true }), 'ignore');
});

test('when both wrote first, only the lower address accepts', () => {
  assert.equal(judgeRequest({ ...intake, me: L, from: H, ownRequestOpen: true }), 'accept-now');
  assert.equal(judgeRequest({ ...intake, ownRequestOpen: true }), 'wait');
  assert.equal(judgeRequest({ ...intake, me: L, from: H, ownRequestOpen: true, community: null }), 'ignore');
});

test('both sides pick the same conversation', () => {
  const a = { contract: '0xbb', host: H };
  const b = { contract: '0xcc', host: L };
  const c = { contract: '0xaa', host: H };
  assert.equal(pickConversation([a, b, c]), b);
  assert.equal(pickConversation([a, c]), c);
  assert.equal(pickConversation([]), null);
});

const facts: WriteFacts = {
  self: false, blocked: false, conversation: false, paused: false, declined: false, theirRequest: false,
  ownRequest: false, shared: true, card: 'on', keyChanged: false,
};

test('what canWriteTo says', () => {
  const says = (f: Partial<WriteFacts>) => canWriteTo({ ...facts, ...f });
  assert.equal(says({}), 'request');
  assert.equal(says({ self: true, blocked: true }), 'self');
  assert.equal(says({ blocked: true, conversation: true }), 'blocked');
  assert.equal(says({ theirRequest: true }), 'they-asked');
  assert.equal(says({ ownRequest: true }), 'waiting');
  assert.equal(says({ shared: false, card: 'not-asked' }), 'no-shared-community');
  assert.equal(says({ card: 'not-asked' }), null);
  assert.equal(says({ card: 'off' }), 'not-on');
  assert.equal(says({ card: 'unreachable' }), 'unreachable');
  assert.equal(says({ keyChanged: true }), 'key-changed');
  assert.equal(says({ conversation: true, shared: false }), 'yes');
  assert.equal(says({ conversation: true, card: 'unreachable' }), 'yes');
  assert.equal(says({ conversation: true, card: 'off' }), 'not-on');
  assert.equal(says({ conversation: true, keyChanged: true }), 'key-changed');
  assert.equal(says({ conversation: true, paused: true }), 'they-asked');
  assert.equal(says({ conversation: true, paused: true, declined: true }), 'yes');
  assert.equal(keyChanged(undefined, '0xab'), false);
  assert.equal(keyChanged('0xAB', '0xab'), false);
  assert.equal(keyChanged('0xab', '0xcd'), true);
});

test('a retry after a timeout knows its own stored message', () => {
  const item = { text: 'ok', at: 5_000_400 };
  const mine = [{ seq: 1, sentAt: 5000, text: 'ok' }, { seq: 2, sentAt: 5000, text: 'no' }];
  assert.equal(storedSeq(item, 0, mine), 1);
  // Seq 1 is already confirmed: the same words again are a new message.
  assert.equal(storedSeq(item, 1, mine), null);
  assert.equal(storedSeq({ ...item, at: 6_000_000 }, 0, mine), null);
});

test('a block hides what was sent while it stood, and stays hidden after', () => {
  let notes = withBlock(emptyNotes(), H, 2);
  assert.equal(isBlocked(notes, H), true);
  assert.equal(isHidden(notes, H, 2), false);
  assert.equal(isHidden(notes, H, 3), true);
  notes = withUnblock(notes, H, 4);
  assert.equal(isBlocked(notes, H), false);
  assert.equal(isHidden(notes, H, 4), true);
  assert.equal(isHidden(notes, H, 5), false);
  assert.equal(unreadCount(notes, H, 0, 6), 4);
  assert.equal(unreadCount(withBlock(notes, H, 6), H, 6, 9), 0);
});

test('two devices merge their notes without losing an unblock or a resume', () => {
  const stale = withDeclined(withBlock(emptyNotes(), H, 1), '0xAA');
  const fresh = withResumed(withUnblock(stale, H, 3), '0xbb');
  const other = { ...stale, paused: ['0xbb'] };
  for (const merged of [mergeNotes(fresh, other), mergeNotes(other, fresh)]) {
    assert.equal(isBlocked(merged, H), false);
    assert.equal(isPaused(merged, '0xBB'), false);
    assert.deepEqual(merged.declined, ['0xaa']);
    assert.equal(merged.blocked.length, 1);
  }
});

test('one bad note does not lose the list', () => {
  const notes = parseNotes(JSON.stringify({ blocked: [null, { agent: 3 }, { agent: H, fromSeq: 0 }], declined: [1, '0xAB'] }));
  assert.equal(notes.blocked.length, 1);
  assert.deepEqual(notes.declined, ['0xab']);
  assert.deepEqual(parseNotes('not json'), emptyNotes());
});

test('lines: hidden ones left out, a key change in its place, waiting ones last', () => {
  const lines = buildLines(
    withBlock(emptyNotes(), H, 1),
    H,
    [
      { sender: 'them', seq: 1, at: 10, text: 'a' },
      { sender: 'me', seq: 1, at: 20, failed: 'cannot-open' },
      { sender: 'them', seq: 2, at: 30, text: 'hidden' },
      { sender: 'me', seq: 2, at: 40, text: 'b' },
    ],
    [25],
    [{ id: 'w', text: 'c', at: 5 }],
    'waiting',
  );
  assert.deepEqual(lines.map((l) => l.id), ['them:1', 'me:1', 'key:25', 'me:2', 'w']);
});

test('the marker in a profile', () => {
  const id = `0x${'ab'.repeat(32)}`;
  assert.equal(cardIdFrom(['en', cardMarker(id)]), id);
  assert.equal(cardIdFrom(['en', 'x-gloki-card:1:nonsense', 7]), null);
  assert.deepEqual(visibleLanguages(['en', cardMarker(id), 'x-other', null]), ['en']);
  assert.deepEqual(withMarkers(['en', cardMarker(id), 'x-other'], 'new'), ['en', 'x-other', 'x-gloki-card:1:new']);
});
