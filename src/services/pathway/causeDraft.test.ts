import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPostedCause } from './causeDraft.ts';

const none = [{ url: '' }];

test('a kept cause that stands in the list is posted, spaces around it aside', () => {
  assert.equal(isPostedCause({ text: ' The pump broke. ', sources: none }, null, { text: 'The pump broke.', parentId: null }), true);
  assert.equal(isPostedCause({ text: 'The pump broke.' }, null, { text: 'The pump broke.', sources: [] }), true);
});

test('other words, or none, are not posted', () => {
  assert.equal(isPostedCause({ text: 'The pump broke. Twice.', sources: none }, null, { text: 'The pump broke.' }), false);
  assert.equal(isPostedCause({ text: ' ', sources: none }, null, { text: '' }), false);
});

test('a reply is posted only under the same cause', () => {
  assert.equal(isPostedCause({ text: 'Yes', sources: none }, '3', { text: 'Yes', parentId: '3' }), true);
  assert.equal(isPostedCause({ text: 'Yes', sources: none }, '3', { text: 'Yes', parentId: '4' }), false);
  assert.equal(isPostedCause({ text: 'Yes', sources: none }, '3', { text: 'Yes', parentId: null }), false);
  assert.equal(isPostedCause({ text: 'Yes', sources: none }, null, { text: 'Yes', parentId: '3' }), false);
});

test('a link or its label that differs keeps the draft', () => {
  const posted = { text: 'A', sources: [{ url: 'https://unicef.org/a', label: 'Report' }] };
  assert.equal(isPostedCause({ text: 'A', sources: [{ url: 'unicef.org/a', label: 'Report' }] }, null, posted), true);
  assert.equal(isPostedCause({ text: 'A', sources: [{ url: 'unicef.org/a' }] }, null, posted), false);
  assert.equal(isPostedCause({ text: 'A', sources: none }, null, posted), false);
  assert.equal(isPostedCause({ text: 'A', sources: [{ url: 'not a link' }] }, null, { text: 'A' }), false);
});
