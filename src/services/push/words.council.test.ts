// The words the app leaves for the service worker.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWords, type NoticeWords } from './words.ts';

test('every message has its words, and no neutral form names a community or an issue', () => {
  const keys: string[] = [];
  const words = buildWords((key, fallback) => (keys.push(key), fallback));
  for (const code of [1, 2, 3, 4, 5]) {
    const said = words[code] as NoticeWords;
    for (const part of [said.title, said.body, said.namedTitle, said.namedBody]) assert.ok(part, `${code}`);
    for (const neutral of [said.title, said.body, said.bodyNoTime ?? '']) assert.doesNotMatch(neutral, /\{(community|title)\}/);
  }
  assert.doesNotMatch((words[3] as NoticeWords).bodyNoTime!, /\{time\}/);
  const soon = words[4] as NoticeWords;
  assert.equal(soon.todayTitle, 'Voting closes today');
  assert.match(soon.todayNamedTitle!, /^\{community\}: /);
  assert.equal(words.fallback.body, 'Something may be waiting for you.');
  assert.equal(new Set(keys).size, 25);
  assert.ok(keys.every((key) => key.startsWith('council.j.notice.')));
  assert.doesNotMatch(JSON.stringify(words), /result|decided|mandate/i);
});
