// A result page that catches up after lost events reads no ballot (npm run test:council).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('./mandateNews.ts', import.meta.url), 'utf8');

test('the catch-up asks for the step, the properties and the comments, and never for a ballot', () => {
  const asked = [...source.matchAll(/ask\('([a-z_]+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(asked, ['get_stage', 'get_properties', 'get_comments']);
});

test('the count of people who agree is read again with one request, the same from every reader', () => {
  const body = source.slice(source.indexOf('function readBackingNews'));
  assert.deepEqual([...body.matchAll(/name: '([a-z_]+)', values: (\{[^}]*\})/g)].map((m) => [m[1], m[2]]), [['get_stakes', '{}']]);
  // The page's own re-reads go there, and never to the read that sends the reader's id.
  const hook = readFileSync(new URL('../../hooks/useMandateBacking.ts', import.meta.url), 'utf8');
  const sync = hook.slice(hook.indexOf('useContractSync(isDemoDataMode()'), hook.indexOf('{ catchUp: true }'));
  assert.match(sync, /readNow\(issueId, readBackingNews\)/);
});
