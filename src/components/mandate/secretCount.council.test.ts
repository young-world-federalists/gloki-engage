import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { countOffer, showsTotals, verdictOf } from './secretCountFacts.ts';

const poll = { cast: 5, counted: 0, spoiled: 0, opensAt: 1000, openingEndsAt: 90_000 };

test('any member can count once the boxes had their two minutes, until opening ends (H8-7)', () => {
  assert.deepEqual(countOffer(poll, 1119), { done: 0, canCount: false });
  assert.deepEqual(countOffer(poll, 1120), { done: 0, canCount: true });
  assert.deepEqual(countOffer({ ...poll, counted: 2, spoiled: 1 }, 5000), { done: 3, canCount: true });
  assert.equal(countOffer({ ...poll, counted: 4, spoiled: 1 }, 5000).canCount, false);
  assert.equal(countOffer(poll, 90_000).canCount, false);
});

test('a check counts for a page only when it is of the totals on it', () => {
  const totals = { labels: ['1', '2', '3'], totals: [6, 3, 0] };
  assert.equal(showsTotals([{ id: '2', hearts: 3 }, { id: '1', hearts: 6 }], totals), true);
  assert.equal(showsTotals([{ id: '1', hearts: 3 }, { id: '2', hearts: 6 }], totals), false);
  assert.equal(showsTotals([{ id: '9', hearts: 1 }], totals), false);
  // The choice with the most hearts left out: the page would name another winner.
  assert.equal(showsTotals([{ id: '2', hearts: 3 }, { id: '3', hearts: 0 }], totals), false);
});

test('only a count that differs is called different', () => {
  assert.equal(verdictOf({ agrees: true, ballots: 5 }), 'agrees');
  assert.equal(verdictOf({ agrees: true, ballots: 5, byHand: 1 }), 'byHand');
  assert.equal(verdictOf({ agrees: false, ballots: 5, left: 2 }), 'left');
  assert.equal(verdictOf({ agrees: false, ballots: 5 }), 'differs');
});

test('the result counts a secret vote again on this device, and lets a member count it (H8-6, H8-7)', () => {
  const source = readFileSync(new URL('./SecretCount.tsx', import.meta.url), 'utf8');
  assert.match(source, /recountPoll\(/);
  assert.match(source, /mechanisms\.secret\.recountDiffers/);
  assert.match(source, /countPoll\(/);
  // A counted sentence has only its forms in the dictionaries: asked for as a plain one, it comes out in English.
  assert.doesNotMatch(source, /[^a-z]t\('mechanisms\.secret\.(countingBody|resultsBody|spoiled|strangersTitle)'/);
  // Every time on the page names its zone, as the rest of the vote's times do (S2-2).
  assert.match(source, /pathwayFormat\(locale\)\.time\(/);
  const rule = readFileSync(new URL('../community/VoteRuleNote.tsx', import.meta.url), 'utf8');
  assert.match(rule, /pathwayFormat\(locale\)\.time\(MEMBERS_VOTE_FROM\)/);
  for (const text of [source, rule]) assert.doesNotMatch(text, /formatDateTime|toLocale/);
  // The reader's own ballot plays no part in it: the reads are the same for every reader.
  assert.doesNotMatch(source, /myBallot|myChoices|receipts/);
});
