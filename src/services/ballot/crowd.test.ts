import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowd, currentPapers, repeats, rollFrom } from './crowd.ts';
import { rollOf } from './roll.ts';

const paper = (agent: string, commitment: bigint) => ({ agent, commitment });
// Ann and Bo each replaced a paper; Cy and Di have one; Eve is listed and may not vote.
const papers = [paper('0xAnn', 1n), paper('0xBo', 2n), paper('0xCy', 3n), paper('0xann', 11n), paper('0xDi', 4n), paper('0xBo', 12n), paper('0xEve', 5n)];
const members = ['0xANN', '0xbo', '0xCy', '0xDi'];

test('a member\'s paper is the last one they registered, whatever the case of their id', () => {
  const last = currentPapers(papers);
  assert.equal(last.get('0xann')?.commitment, 11n);
  assert.equal(last.get('0xbo')?.commitment, 12n);
  assert.equal(last.size, 5);
});

test('a roll is written from each voter\'s current paper, once each, and leaves out voters without one', () => {
  assert.deepEqual(rollFrom(papers, ['0xann', '0xBO', '0xNoPaper', '0xANN', '0xcy']).map((p) => p.commitment), [11n, 12n, 3n]);
  assert.deepEqual(rollFrom([], members), []);
});

test('an honest roll: every member who may vote is a peer, nobody is a stranger or absent', () => {
  assert.deepEqual(crowd([11n, 12n, 3n, 4n], papers, members), { peers: 4, strangers: 0, absent: 0, electorate: 4 });
});

test('a paper its member has replaced is no peer: a roll of one voter and two replaced papers leaves that voter alone', () => {
  assert.deepEqual(crowd([3n, 1n, 2n], papers, members), { peers: 1, strangers: 0, absent: 1, electorate: 4 });
});

test('a member\'s earlier paper beside their current one is a stranger: one person, two ballots', () => {
  assert.deepEqual(crowd([11n, 1n, 12n, 3n], papers, members), { peers: 3, strangers: 1, absent: 1, electorate: 4 });
});

test('papers of people who may not vote, and papers the community does not list, are strangers', () => {
  assert.deepEqual(crowd([11n, 12n, 3n, 5n, 99n], papers, members), { peers: 3, strangers: 2, absent: 1, electorate: 4 });
});

test('members who may vote and are not on the roll are counted as absent; members without a paper are not', () => {
  assert.deepEqual(crowd([11n, 12n, 3n], papers, [...members, '0xNoPaper']), { peers: 3, strangers: 0, absent: 1, electorate: 4 });
  assert.deepEqual(crowd([], papers, members), { peers: 0, strangers: 0, absent: 4, electorate: 4 });
});

test('one voter written three times is one voter, and a stranger for each repeat (H2-3)', () => {
  assert.deepEqual(crowd([11n, 11n, 11n], papers, members), { peers: 1, strangers: 2, absent: 3, electorate: 4 });
  assert.equal(repeats([11n, 12n, 11n]), true);
  assert.equal(repeats([11n, 12n, 3n]), false);
  // Nor does this device build a roll, or prove anything, on such a list.
  assert.throws(() => rollOf([11n, 12n, 11n]), /more than once/);
});
