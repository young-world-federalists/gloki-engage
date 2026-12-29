// A result page that catches up after lost events reads no ballot (npm run test:council).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('./mandateNews.ts', import.meta.url), 'utf8');

test('the catch-up asks for the step, the properties and the comments, and never for a ballot', () => {
  const asked = [...source.matchAll(/ask\('([a-z_]+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(asked, ['get_stage', 'get_properties', 'get_comments']);
});
