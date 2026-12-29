// How dates are written in each language.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTime } from './formatDateTime.ts';

test('English writes the day before the month and a 24-hour clock, as the issue pages do', () => {
  const at = new Date(2026, 11, 26, 18, 5).getTime();
  assert.equal(formatDateTime(at, 'en'), '26 Dec 2026, 18:05');
  assert.match(formatDateTime(at, 'fr'), /^26 déc\. 2026.*18:05$/);
});
