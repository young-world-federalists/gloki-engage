import { test } from 'node:test';
import assert from 'node:assert/strict';
import { farCloseDays } from './farClose.ts';
import { pathwayFormat } from './progressMessages.ts';

const NOW = Date.parse('2026-12-29T10:00:00Z');

test('a close a year too late is asked about; one within weeks is not', () => {
  assert.equal(farCloseDays('2027-01-08T10:00:00Z', NOW), null);
  assert.equal(farCloseDays('2028-01-08T10:00:00Z', NOW), 375);
  assert.equal(farCloseDays('2027-03-29T10:00:00Z', NOW), null);
  assert.equal(farCloseDays(null, NOW), null);
});

test('a date names its year when that is not the current one, in the reader\'s time zone', () => {
  const en = pathwayFormat('en', undefined, 'UTC', () => NOW);
  assert.equal(en.time('2028-01-08T10:00:00Z'), 'Sat 8 Jan 2028, 10:00 UTC');
  assert.equal(en.day('2027-01-08T10:00:00Z'), 'Fri 8 Jan 2027');
  assert.equal(en.day('2026-12-31T10:00:00Z'), 'Thu 31 Dec');
  assert.match(pathwayFormat('fr', undefined, 'UTC', () => NOW).day('2028-01-08T10:00:00Z'), /2028/);
  assert.match(pathwayFormat('sw', undefined, 'UTC', () => NOW).day('2028-01-08T10:00:00Z'), /2028/);
  // New Year has come in Auckland already.
  const auckland = pathwayFormat('en', undefined, 'Pacific/Auckland', () => Date.parse('2026-12-31T12:00:00Z'));
  assert.equal(auckland.day('2026-12-31T12:00:00Z'), 'Fri 1 Jan');
});
