import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLines, canWriteTo, emptyNotes, isBlocked, isHidden, isPaused, judgeRequest, keptLines, keyChanged, keysForEpoch, lastShown,
  mayWriteAgain, mergeNotes, messageAt, parseNotes, pickConversation, replacedPin, sharedCommunity, threadTaken,
  unreadCount, withBlock, wasSetAside, withDeclined, withPaused, withResumed, withUnblock, withWaiting, type Intake, type WriteFacts,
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
  foreignThread: false,
};

test('which request shows', () => {
  assert.equal(judgeRequest(intake), 'show');
  assert.equal(judgeRequest({ ...intake, blocked: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, declined: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, community: null }), 'ignore');
  assert.equal(judgeRequest({ ...intake, from: H }), 'ignore');
  assert.equal(judgeRequest({ ...intake, joined: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, hosted: true, community: null }), 'resend-pointer');
  assert.equal(judgeRequest({ ...intake, hosted: true, blocked: true }), 'resend-pointer', 'as for anyone else: no answer would tell them');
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
  ownRequest: false, undelivered: false, shared: true, card: 'on', keyChanged: false,
};

test('what canWriteTo says', () => {
  const says = (f: Partial<WriteFacts>) => canWriteTo({ ...facts, ...f });
  assert.equal(says({}), 'request');
  assert.equal(says({ self: true, blocked: true }), 'self');
  assert.equal(says({ blocked: true, conversation: true }), 'blocked');
  assert.equal(says({ theirRequest: true }), 'they-asked');
  assert.equal(says({ ownRequest: true }), 'waiting');
  assert.equal(says({ ownRequest: true, keyChanged: true }), 'waiting');
  assert.equal(says({ ownRequest: true, undelivered: true }), 'waiting');
  assert.equal(says({ ownRequest: true, undelivered: true, card: 'unreachable' }), 'waiting');
  assert.equal(says({ ownRequest: true, undelivered: true, keyChanged: true }), 'key-changed');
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
    { key: [25], device: [35] },
    [{ id: 'w', text: 'c', at: 5 }],
    'waiting',
  );
  assert.deepEqual(lines.map((l) => l.id), ['them:1', 'me:1', 'key:25', 'device:35', 'me:2', 'w']);
});

test('lines: a run of messages another device had is one line', () => {
  const at = (sender: 'me' | 'them', seq: number, failed?: 'elsewhere') =>
    failed ? { sender, seq, at: seq, failed } : { sender, seq, at: seq, text: 't' };
  const lines = buildLines(
    emptyNotes(), H,
    [at('them', 1, 'elsewhere'), at('me', 1, 'elsewhere'), at('them', 2, 'elsewhere'), at('them', 3), at('me', 2, 'elsewhere')],
    { key: [], device: [] }, [], 'waiting',
  );
  assert.deepEqual(lines.map((l) => (l.kind === 'elsewhere' ? l.from : l.kind)), ['both', 'message', 'me']);
});

test('the marker in a profile', () => {
  const id = `0x${'ab'.repeat(32)}`;
  assert.equal(cardIdFrom(['en', cardMarker(id)]), id);
  assert.equal(cardIdFrom(['en', 'x-gloki-card:1:nonsense', 7]), null);
  assert.deepEqual(visibleLanguages(['en', cardMarker(id), 'x-other', null]), ['en']);
  assert.deepEqual(withMarkers(['en', cardMarker(id), 'x-other'], 'new'), ['en', 'x-other', 'x-gloki-card:1:new']);
});

test('a thread belongs to one person', () => {
  const held = { '0xaa': { peer: H } };
  assert.equal(threadTaken(held, {}, '0xAA', H.toUpperCase()), false);
  assert.equal(threadTaken(held, {}, '0xAA', L), true);
  assert.equal(threadTaken({}, { [H]: { thread: '0xaa' } }, '0xaa', L), true);
  assert.equal(threadTaken({}, { [H]: { thread: '0xaa' } }, '0xaa', H), false);
  assert.equal(judgeRequest({ ...intake, foreignThread: true }), 'ignore');
  assert.equal(judgeRequest({ ...intake, foreignThread: true, hosted: true }), 'ignore');
});

test('writing to someone whose request was deleted goes before the delete', () => {
  assert.equal(judgeRequest({ ...intake, me: L, from: H, declined: true, ownRequestOpen: true }), 'accept-now');
  assert.equal(judgeRequest({ ...intake, declined: true, ownRequestOpen: true }), 'wait');
  assert.equal(judgeRequest({ ...intake, declined: true, ownRequestOpen: true, blocked: true }), 'ignore');
});

test('blocking a second time blocks, with no message in between', () => {
  for (const count of [0, 7]) {
    // The same millisecond throughout.
    const first = withBlock(emptyNotes(), H, count, 1000);
    const again = withBlock(withUnblock(first, H, count), H, count, 1000);
    assert.equal(isBlocked(again, H), true);
    assert.equal(isHidden(again, H, count + 1), true);
    assert.equal(isBlocked(mergeNotes(again, first), H), true);
    assert.equal(isBlocked(withUnblock(again, H, count), H), false);
    assert.equal(isBlocked(parseNotes(JSON.stringify(again)), H), true);
  }
  assert.equal(parseNotes(JSON.stringify({ blocked: [{ agent: H, fromSeq: 1 }] })).blocked[0].at, 0);
});

test('a request may be written again after 7 days', () => {
  const day = 86_400_000;
  assert.equal(mayWriteAgain(0, 7 * day - 1), false);
  assert.equal(mayWriteAgain(0, 7 * day), true);
});

test('an older key opens only the epochs seen under it', () => {
  const pin = replacedPin({ keyRecord: '0x01', comparedAt: 5, changedAt: [] }, '0x02', { '0xt': 2 }, 9);
  assert.deepEqual([pin.comparedAt, pin.changedAt], [null, [9]]);
  assert.deepEqual(keysForEpoch(pin, '0xt', 2), ['0x02', '0x01']);
  assert.deepEqual(keysForEpoch(pin, '0xt', 3), ['0x02']);
  assert.deepEqual(keysForEpoch(pin, '0xother', 1), ['0x02']);
  const twice = replacedPin(pin, '0x03', { '0xt': 4 }, 10);
  assert.deepEqual(keysForEpoch(twice, '0xt', 2), ['0x03', '0x02', '0x01']);
  assert.deepEqual(keysForEpoch(twice, '0xt', 4), ['0x03', '0x02']);
  assert.deepEqual(keysForEpoch(undefined, '0xt', 1), []);
});

test('the first message keeps the sender\'s time when it is earlier', () => {
  assert.equal(messageAt(9000, 5, true), 5000);
  assert.equal(messageAt(9000, 12, true), 9000);
  assert.equal(messageAt(9000, 5, false), 9000);
  assert.equal(messageAt(9000, 0, true), 9000);
});

test('a hidden message does not move the list', () => {
  const notes = withBlock(emptyNotes(), H, 1);
  const stored = [{ mine: false, seq: 1, at: 10 }, { mine: true, seq: 1, at: 20 }, { mine: false, seq: 2, at: 30 }];
  assert.equal(lastShown(notes, H, stored)?.at, 20);
  assert.equal(lastShown(emptyNotes(), H, stored)?.at, 30);
  assert.equal(lastShown(notes, H, [stored[2]]), null);
});

test('what is kept, in one list: by the clocks, but each side in its own order, and none later than now', () => {
  const row = (seq: number, sentAt: number, text?: string) => ({ seq, sentAt, text });
  const says = (mine: ReturnType<typeof row>[], theirs: ReturnType<typeof row>[]) =>
    keptLines(mine, theirs, 60_000).map((l) => [l.sender, l.seq, l.at, 'text' in l ? l.text : l.failed]);
  assert.deepEqual(says([], []), []);
  assert.deepEqual(says([row(2, 30, 'c'), row(1, 10, 'a')], [row(1, 20, 'b'), row(2, 40)]), [
    ['me', 1, 10_000, 'a'], ['them', 1, 20_000, 'b'], ['me', 2, 30_000, 'c'], ['them', 2, 40_000, 'cannot-open'],
  ]);
  // Their clock went back, then far ahead.
  assert.deepEqual(says([row(1, 25, 'mine')], [row(1, 20, 'x'), row(2, 5, 'y'), row(3, 9999, 'z')]), [
    ['them', 1, 20_000, 'x'], ['them', 2, 5_000, 'y'], ['me', 1, 25_000, 'mine'], ['them', 3, 60_000, 'z'],
  ]);
});

test('a conversation set aside by its contract id, then by its thread, is opened again by its thread alone', () => {
  const thread = '0xAB';
  let notes = withPaused(withPaused(emptyNotes(), '0xC0'), thread);
  assert.deepEqual([wasSetAside(notes, '0xc0'), isPaused(notes, thread)], [true, true]);
  notes = withResumed(notes, thread);
  assert.equal(isPaused(notes, thread), false);
  // A look that notes it again does not close it.
  assert.equal(isPaused(withPaused(notes, thread), thread), false);
});

test('a view on screen takes in what this browser knows since: what waits, and what went', () => {
  const line = (id: string, text: string, delivery: 'sent' | 'sending' | 'waiting') =>
    ({ kind: 'message' as const, id, mine: true, text, at: 1, delivery });
  const view = { peer: H, thread: 't', canWrite: 'yes' as const, hasEarlier: true, stuck: false };
  const shown = { ...view, lines: [line('me:1', 'a', 'sent'), line('x', 'b', 'sending')] };
  const now = { ...view, hasEarlier: false, lines: [line('me:1', 'a', 'sent'), line('me:2', 'b', 'sent'), line('y', 'c', 'waiting')] };
  const got = withWaiting(shown, now);
  assert.deepEqual(got.lines.map((l) => l.id), ['me:1', 'me:2', 'y']);
  assert.equal(got.hasEarlier, true);
});
