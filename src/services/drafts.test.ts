import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearAllDrafts, clearDraft, draftForms, draftKey, hasText, readDraft, writeDraft, type DraftStorage } from './drafts.ts';

function memory(): DraftStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

test('the key names the issue and the form', () => {
  assert.equal(draftKey('0xabc', 'cause'), 'gloki.draft.0xabc.cause');
});

test('a draft is kept and read back, words and all', () => {
  const s = memory();
  writeDraft('i1', 'solution', { text: 'Fix the pump', who: '', causeId: '3' }, s);
  assert.deepEqual(readDraft('i1', 'solution', s), { text: 'Fix the pump', who: '', causeId: '3' });
  assert.equal(s.items.has('gloki.draft.i1.solution'), true);
});

test('drafts of other forms and issues are apart', () => {
  const s = memory();
  writeDraft('i1', 'cause', 'one', s);
  writeDraft('i2', 'cause', 'two', s);
  writeDraft('i1', 'solution', 'three', s);
  assert.equal(readDraft('i1', 'cause', s), 'one');
  assert.equal(readDraft('i2', 'cause', s), 'two');
  assert.equal(readDraft('i1', 'solution', s), 'three');
});

test('a draft with no words is forgotten, not kept', () => {
  const s = memory();
  writeDraft('i1', 'cause', 'words', s);
  writeDraft('i1', 'cause', '   ', s);
  assert.equal(readDraft('i1', 'cause', s), null);
  assert.equal(s.items.size, 0);
  writeDraft('i1', 'solution', { text: '', who: ' ', steps: ['', ''] }, s);
  assert.equal(s.items.size, 0);
});

test('clearing after success forgets it', () => {
  const s = memory();
  writeDraft('i1', 'cause', 'words', s);
  clearDraft('i1', 'cause', s);
  assert.equal(readDraft('i1', 'cause', s), null);
});

test('no storage, or storage that throws: the form still works', () => {
  assert.equal(readDraft('i1', 'cause', null), null);
  writeDraft('i1', 'cause', 'words', null);
  clearDraft('i1', 'cause', null);
  const broken: DraftStorage = {
    getItem: () => {
      throw new Error('refused');
    },
    setItem: () => {
      throw new Error('full');
    },
    removeItem: () => {
      throw new Error('refused');
    },
  };
  assert.equal(readDraft('i1', 'cause', broken), null);
  writeDraft('i1', 'cause', 'words', broken);
  clearDraft('i1', 'cause', broken);
});

test('a kept value that is not JSON reads as no draft', () => {
  const s = memory();
  s.items.set(draftKey('i1', 'cause'), '{not json');
  assert.equal(readDraft('i1', 'cause', s), null);
});

test('hasText looks for words anywhere in the draft', () => {
  assert.equal(hasText(''), false);
  assert.equal(hasText(' \n '), false);
  assert.equal(hasText('a'), true);
  assert.equal(hasText({ a: '', b: { c: [' ', 'x'] } }), true);
  assert.equal(hasText({ a: '', n: 3, ok: true }), false);
  assert.equal(hasText(null), false);
});

test('the replies being written are found, whatever they answer, and nothing else', () => {
  const s = memory();
  writeDraft('i1', 'cause', 'a cause', s);
  writeDraft('i1', 'reply.7', { text: 'one' }, s);
  writeDraft('i1', 'reply.9', { text: 'two' }, s);
  writeDraft('i2', 'reply.7', { text: 'another issue' }, s);
  s.setItem(draftKey('i1', 'reply.8'), JSON.stringify({ text: ' ' }));
  const storage = { ...s, get length() { return s.items.size; }, key: (i: number) => [...s.items.keys()][i] ?? null };
  assert.deepEqual(draftForms('i1', 'reply.', storage), ['reply.7', 'reply.9']);
  assert.deepEqual(draftForms('i3', 'reply.', storage), []);
  assert.deepEqual(draftForms('i1', 'reply.', null), []);
});

test('sign-out forgets every draft in the tab, and nothing else', () => {
  const s = memory();
  writeDraft('dm.0xaa', '0xbb', 'unsent', s);
  writeDraft('i1', 'cause', 'words', s);
  s.setItem('gloki.other', '1');
  clearAllDrafts({ ...s, get length() { return s.items.size; }, key: (i: number) => [...s.items.keys()][i] ?? null });
  assert.deepEqual([...s.items.keys()], ['gloki.other']);
});
