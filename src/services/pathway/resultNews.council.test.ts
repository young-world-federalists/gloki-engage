// What is read again under a result (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MandateSources } from '../contracts/mandateReads.ts';
import { readOrder } from './readOrder.ts';
import { backingOf, keepRead, underLater } from './resultNews.ts';

const page = (comments: string[] | null, aim: string, seconders: string[] = []) =>
  ({ comments: comments?.map((id) => ({ id })) ?? null, properties: { aim }, seconders }) as unknown as MandateSources;
const ids = (s: MandateSources | null) => s?.comments?.map((c) => c.id);

test('an older read that lands last takes no new pledge and no new aim off the page', () => {
  // As useMandate does it: one order for both reads.
  const order = readOrder();
  const catchUp = order.start();
  const full = order.start();
  let shown: MandateSources | null = page(['a'], 'old');
  shown = (order.lands(full) ? keepRead : underLater)(shown, page(['a', 'pledge'], 'new'));
  assert.equal(order.lands(catchUp), false);
  assert.deepEqual(ids(shown), ['a', 'pledge']);

  // The other way round: the full read is the older one. It still brings what only it reads.
  const slowFull = order.start();
  const later = order.start();
  assert.equal(order.lands(later), true);
  shown = { ...shown, ...page(['a', 'pledge', 'second'], 'newer') };
  shown = (order.lands(slowFull) ? keepRead : underLater)(shown, page(['a', 'pledge'], 'new', ['ann']));
  assert.deepEqual(ids(shown), ['a', 'pledge', 'second']);
  assert.equal(shown.properties.aim, 'newer');
  assert.deepEqual(shown.seconders, ['ann']);
});

test('whether the reader agrees comes from the list everyone reads', () => {
  const stakes = { '0xAb': { voter: '0xAb', country: 'DE' }, '0xCd': { voter: '0xCd', country: '' } };
  assert.deepEqual(backingOf(stakes, '0xab'), { mine: true, count: 2, byCountry: { DE: 1, OTHER: 1 } });
  assert.equal(backingOf(stakes, '0xEf').mine, false);
  assert.throws(() => backingOf(null, '0xab'));
});
