// The pilot's links (docs/PILOT.md, decision 10).
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicResultPath, publisherStanding, recordRefFromParams } from './paths.ts';
import type { RecordRef } from './types.ts';

const agent = `0x${'aB'.repeat(20)}`;
const ref: RecordRef = { server: 'https://node1.example.org', agent, record: '30478507feb8c64f' };

test('a public link reads back as the record it was made for', () => {
  const [host, who, recordId] = publicResultPath(ref).slice('/result/'.length).split('/');
  // As the router hands them over: decoded.
  assert.deepEqual(recordRefFromParams({ host: decodeURIComponent(host), agent: who, recordId }), ref);
  const local = { ...ref, server: 'http://localhost:2611' };
  assert.deepEqual(recordRefFromParams({ host: local.server, agent, recordId: ref.record }), local);
});

test('a link whose address a mail tool changed still names the record', () => {
  const tail = `node1.example.org/${agent}/${ref.record}`;
  for (const splat of [`https://${tail}`, `https:/${tail}`, `https://${tail}/`, `https%3A%2F%2F${tail}`, `https%253A%252F%252F${tail}`, `HTTPS://${tail}`]) {
    assert.deepEqual(recordRefFromParams({ '*': splat }), ref, splat);
  }
  assert.deepEqual(recordRefFromParams({ host: 'https%3A%2F%2Fnode1.example.org', agent, recordId: ref.record }), ref);
});

test('an incomplete link, or one that is no web address, names nothing', () => {
  for (const splat of ['', 'https://node1.example.org', `https://node1.example.org/${agent}`, `javascript:/x/${agent}/r`, `node1.example.org/${agent}/r`, '%E0%A4%A']) {
    assert.equal(recordRefFromParams({ '*': splat }), null, splat);
  }
  assert.equal(recordRefFromParams({ host: ref.server, agent }), null);
  assert.equal(recordRefFromParams({}), null);
});

test('only a publisher on the list is listed, by server and agent together', () => {
  const list = ` https://other.example|0x${'11'.repeat(20)} , https://node1.example.org/|${agent.toLowerCase()}`;
  assert.equal(publisherStanding(list, ref), 'listed');
  for (const other of [
    { ...ref, agent: `0x${'11'.repeat(20)}` },
    { ...ref, server: 'https://other.example' },
    { ...ref, server: 'http://node1.example.org' },
    { ...ref, server: 'https://node1.example.org:444' },
    { ...ref, server: 'https://node1.example.org/elsewhere' },
    { ...ref, server: 'https://node1.example.org@evil.example' },
    { ...ref, server: 'nonsense' },
  ]) assert.equal(publisherStanding(list, other), 'other', other.server);
  // A pair with a part missing lists nobody.
  assert.equal(publisherStanding('https://node1.example.org', ref), 'other');
  for (const empty of [undefined, '', ' , ']) assert.equal(publisherStanding(empty, ref), 'unknown');
});
