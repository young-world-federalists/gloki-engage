// "What happened next" notes on a result (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLLOW_UP_MAX, TAKEN_BACK, followUpsOf, newFollowUp } from './followUps.ts';

const ME = '0xAbCdEf0123456789abcdef0123456789ABCDEF01';
const AT = new Date(Date.UTC(2027, 1, 3, 10, 0));

test('a new note is one property, keyed by time and writer, read back as written', () => {
  const made = newFollowUp('  Sent to the WFM Council.  ', ME, AT);
  assert.ok(made.ok);
  assert.equal(made.key, `followup_${AT.getTime()}_abcdef01`);
  const [note] = followUpsOf({ [made.key]: made.value });
  assert.deepEqual(note, { key: made.key, text: 'Sent to the WFM Council.', at: AT.toISOString(), by: ME });
});

test('empty and long notes are refused; a note of the longest length is not', () => {
  assert.deepEqual(newFollowUp('   \n ', ME, AT), { ok: false, why: 'empty' });
  assert.deepEqual(newFollowUp('a'.repeat(FOLLOW_UP_MAX + 1), ME, AT), { ok: false, why: 'long' });
  assert.equal(newFollowUp('é'.repeat(FOLLOW_UP_MAX), ME, AT).ok, true);
});

test('a note with emoji reads back whole; one over the limit is cut between characters', () => {
  for (const text of [`${'🌍'.repeat(10)}${'a'.repeat(260)} in March.`, '🌍'.repeat(FOLLOW_UP_MAX), 'é'.repeat(FOLLOW_UP_MAX)]) {
    const made = newFollowUp(text, ME, AT);
    assert.ok(made.ok);
    assert.equal(followUpsOf({ [made.key]: made.value })[0].text, text);
  }
  const long = JSON.stringify({ v: 1, text: '🌍'.repeat(FOLLOW_UP_MAX + 5), at: AT.toISOString(), by: ME });
  assert.equal(followUpsOf({ followup_x: long })[0].text, '🌍'.repeat(FOLLOW_UP_MAX));
});

test('the same words sent again with the time of the first try are the same note', () => {
  const [first, again] = [newFollowUp('Sent', ME, AT), newFollowUp('Sent ', ME, new Date(AT.getTime()))];
  assert.deepEqual(first, again);
});

test('notes come newest first; taken back, foreign and broken values are left out', () => {
  const a = newFollowUp('First', ME, new Date(Date.UTC(2027, 0, 20)));
  const b = newFollowUp('Second', ME, new Date(Date.UTC(2027, 1, 1)));
  const c = newFollowUp('Gone', ME, new Date(Date.UTC(2027, 1, 2)));
  assert.ok(a.ok && b.ok && c.ok);
  const notes = followUpsOf({
    [a.key]: a.value,
    [b.key]: b.value,
    [c.key]: TAKEN_BACK,
    vote_plan: '{"v":1}',
    followup_x: '{not json',
    followup_y: JSON.stringify({ v: 2, text: 'later shape', at: AT.toISOString(), by: ME }),
    followup_z: JSON.stringify({ v: 1, text: '   ', at: AT.toISOString(), by: ME }),
  });
  assert.deepEqual(notes.map((n) => n.text), ['Second', 'First']);
});

test('blank lines inside a note are kept to one', () => {
  const made = newFollowUp('Line one\n\n\n\nLine two', ME, AT);
  assert.ok(made.ok);
  assert.equal(followUpsOf({ [made.key]: made.value })[0].text, 'Line one\n\nLine two');
});
