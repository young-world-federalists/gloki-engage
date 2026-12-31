import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyState, newStoreKey, openState, sealState } from './store.ts';

const AGENT = `0x${'aB'.repeat(20)}`;

test('the stored blob opens for its owner and key only, and never as an empty state', async () => {
  const key = await newStoreKey();
  assert.equal(key.extractable, false);
  const state = { ...emptyState(), root: '0x0102', notesVersion: 3, outbox: [{ id: '1', peer: AGENT, text: 'hi', at: 5 }], rows: 7 };
  const sealed = await sealState(key, AGENT, state);
  assert.deepEqual(await openState(key, AGENT.toLowerCase(), sealed), state);
  assert.ok(!new TextDecoder().decode(sealed.data).includes('0x0102'));
  await assert.rejects(openState(key, `0x${'11'.repeat(20)}`, sealed));
  await assert.rejects(openState(await newStoreKey(), AGENT, sealed));
  const bent = new Uint8Array(sealed.data.slice(0));
  bent[0] ^= 1;
  await assert.rejects(openState(key, AGENT, { iv: sealed.iv, data: bent.buffer }));
});
