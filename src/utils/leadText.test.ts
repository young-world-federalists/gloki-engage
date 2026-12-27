import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitLead } from './leadText.ts';

test('a short label before a colon is the lead', () => {
  assert.deepEqual(splitLead('Who voted: 16.'), ['Who voted:', ' 16.']);
  assert.deepEqual(splitLead('Qui a voté\u202F: 16.'), ['Qui a voté\u202F:', ' 16.']);
  assert.deepEqual(splitLead('Waliopiga kura: 16.'), ['Waliopiga kura:', ' 16.']);
});

test('no lead in a sentence, a time or a bare label', () => {
  assert.equal(splitLead('You cannot change your vote after you send it.'), null);
  assert.equal(splitLead('Voting closes Fri 9 Jan, 18:00 EAT.'), null);
  assert.equal(splitLead('Who voted:'), null);
  assert.equal(splitLead('This sentence runs on for quite a while before it reaches: a colon.'), null);
});
