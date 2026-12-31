import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterSent } from './unsentText.ts';

test('the box is empty when nothing was typed while the message went', () => {
  assert.equal(afterSent('first message', 'first message'), '');
  assert.equal(afterSent('first message\n', 'first message\n'), '');
});

test('what was typed while the message went stays', () => {
  assert.equal(afterSent('first message and more', 'first message'), 'and more');
  assert.equal(afterSent('first message\nsecond one', 'first message'), 'second one');
});

test('a text changed or cleared meanwhile is left as it is', () => {
  assert.equal(afterSent('First message, better', 'first message'), 'First message, better');
  assert.equal(afterSent('', 'first message'), '');
});
