import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Comment, CommentVote } from '../components/collaboration/flows/discussion/discussionApi';
import { causeCounts, TOP_CAUSES_ALIGN, orderCauses, rankCauses, repliesByCause } from './causes.ts';

const c = (id: string, timestamp: number, parentId: string | null = null, deleted = false): Comment => ({
  id, author: `w-${id}`, text: deleted ? '' : `text ${id}`, parentId, timestamp, deleted, likes: [],
});
const v = (voter: string, commentId: string, direction: 'up' | 'down'): CommentVote => ({ voter, commentId, direction });

test('replies are one level: a reply to a reply goes flat under its cause, oldest first', () => {
  const list = [c('a', 1), c('r1', 5, 'a'), c('r2', 3, 'r1'), c('r3', 4, 'a'), c('b', 2)];
  const replies = repliesByCause(list);
  assert.deepEqual(replies.get('a')?.map((x) => x.id), ['r2', 'r3', 'r1']);
  assert.equal(replies.get('b'), undefined);
});

test('deleted replies and replies whose chain is lost are left out', () => {
  const list = [c('a', 1), c('r1', 2, 'a', true), c('r2', 3, 'r1'), c('lost', 4, 'nowhere')];
  // r2 answers a deleted reply: it still belongs to cause a.
  assert.deepEqual(repliesByCause(list).get('a')?.map((x) => x.id), ['r2']);
  assert.equal([...repliesByCause(list).values()].flat().some((x) => x.id === 'lost'), false);
});

test('a deleted cause stays only while it has replies', () => {
  const list = [c('a', 1, null, true), c('b', 2, null, true), c('rb', 3, 'b'), c('d', 4)];
  assert.deepEqual(orderCauses(list, [], 'newest').map((x) => x.id), ['d', 'b']);
});

test('most agreed: agrees minus disagrees, then older first; newest: newest first', () => {
  const list = [c('a', 1), c('b', 2), c('d', 3)];
  const votes = [v('x', 'd', 'up'), v('y', 'd', 'up'), v('x', 'b', 'up'), v('z', 'a', 'down')];
  assert.deepEqual(orderCauses(list, votes, 'top').map((x) => x.id), ['d', 'b', 'a']);
  assert.deepEqual(orderCauses(list, [], 'top').map((x) => x.id), ['a', 'b', 'd']);
  assert.deepEqual(orderCauses(list, votes, 'newest').map((x) => x.id), ['d', 'b', 'a']);
  assert.deepEqual(rankCauses(list, votes).map((r) => r.comment.id), ['d', 'b', 'a']);
});

test('main causes are at most five, in rank order, deleted ones left out', () => {
  const list = [1, 2, 3, 4, 5, 6, 7].map((n) => c(`c${n}`, n)).concat(c('gone', 0, null, true));
  const votes = [v('x', 'c7', 'up')];
  const main = rankCauses(list, votes).slice(0, TOP_CAUSES_ALIGN);
  assert.equal(main.length, 5);
  assert.equal(main[0].comment.id, 'c7');
  assert.equal(main.some((r) => r.comment.id === 'gone'), false);
});

test('counts: causes and replies on the page', () => {
  const list = [c('a', 1), c('r1', 2, 'a'), c('r2', 3, 'r1'), c('r3', 4, 'a', true), c('b', 5, null, true)];
  assert.deepEqual(causeCounts(list), { causes: 1, replies: 2 });
});

test('pledges on the result, their updates and what answers them change nothing', () => {
  // `category` holds a pledge's on the wire; the discussion's own type does not name it.
  const p = (x: Comment, category: string): Comment => ({ ...x, category: category as Comment['category'] });
  const causes = [c('a', 1), c('r1', 2, 'a'), c('b', 3), c('r2', 4, 'r1'), c('gone', 5, null, true), c('rg', 6, 'gone')];
  const pledges = [
    p(c('p', 7), 'pledge'),
    p(c('u', 8, 'p'), 'pledge-update'),
    p(c('ch', 9, 'p'), 'pledge-change'),
    c('plain', 10, 'p'), // a plain reply to a pledge
    c('deeper', 11, 'plain'),
    p(c('p2', 12, null, true), 'pledge'),
    c('late', 13, 'p2'), // answers a deleted pledge
    p(c('odd', 14, 'a'), 'pledge-update'), // hung on a cause by another tool
    p(c('new', 15), 'pledge-later'), // a kind a later version may add
  ];
  const mixed = [pledges[0], causes[0], pledges[1], ...causes.slice(1), ...pledges.slice(2)];
  const votes = [v('x', 'b', 'up'), v('y', 'p', 'up'), v('z', 'p', 'up')];
  assert.deepEqual(rankCauses(mixed, votes), rankCauses(causes, votes));
  for (const sort of ['top', 'newest'] as const) assert.deepEqual(orderCauses(mixed, votes, sort), orderCauses(causes, votes, sort));
  assert.deepEqual(causeCounts(mixed), causeCounts(causes));
  assert.deepEqual([...repliesByCause(mixed)], [...repliesByCause(causes)]);
  assert.deepEqual(causeCounts(mixed), { causes: 2, replies: 3 });
});
