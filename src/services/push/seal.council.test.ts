import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collapseFor, deriveKeys, newMessage, seal, slotFor, unseal } from './seal.ts';
import type { PushMessage } from './seal.ts';

const PASS = 'a reader pass';
const COMMUNITY = `0x${'Ab'.repeat(32)}`;
const ISSUE: [string, string, string] = ['https://node.example.org', `0x${'1a'.repeat(20)}`, `0x${'2b'.repeat(32)}`];
const bytesOf = (text: string) => Buffer.from(text, 'base64url').length;

test('the same pass and community give the same keys, whatever the case of the id', async () => {
  const a = await deriveKeys(PASS, COMMUNITY);
  const b = await deriveKeys(PASS, COMMUNITY.toLowerCase());
  assert.equal(a.mailbox, b.mailbox);
  assert.match(a.mailbox, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(a.sealKey.extractable, false);
  assert.equal(a.slotKey.extractable, false);
  assert.notEqual((await deriveKeys('another pass', COMMUNITY)).mailbox, a.mailbox);
  assert.notEqual((await deriveKeys(PASS, `0x${'cd'.repeat(32)}`)).mailbox, a.mailbox);
});

test('a message comes back whole, and every sealed message has one size', async () => {
  const keys = await deriveKeys(PASS, COMMUNITY);
  for (const msg of [newMessage(1, 1000), newMessage(3, 1000, { i: ISSUE, e: 5000 })]) {
    const sealed = await seal(keys, msg);
    assert.equal(bytesOf(sealed), 508);
    assert.deepEqual(await unseal(keys, sealed), msg);
    assert.notEqual(await seal(keys, msg), sealed);
  }
});

test('an issue address that does not fit is left out', async () => {
  const keys = await deriveKeys(PASS, COMMUNITY);
  const msg = newMessage(2, 1000, { i: [`https://${'a'.repeat(500)}.example.org`, ISSUE[1], ISSUE[2]] });
  const opened = await unseal(keys, await seal(keys, msg));
  assert.equal(opened.i, undefined);
  assert.equal(opened.n, msg.n);
});

test('another community, another mailbox or a changed byte does not open', async () => {
  const keys = await deriveKeys(PASS, COMMUNITY);
  const sealed = await seal(keys, newMessage(1, 1000));
  await assert.rejects(unseal(await deriveKeys('other', COMMUNITY), sealed));
  await assert.rejects(unseal({ ...keys, mailbox: 'x'.repeat(43) }, sealed));
  const bytes = Buffer.from(sealed, 'base64url');
  bytes[100] ^= 1;
  await assert.rejects(unseal(keys, bytes.toString('base64url')));
  await assert.rejects(unseal(keys, sealed.slice(0, -4)));
});

test('a message of the wrong shape is refused', async () => {
  const keys = await deriveKeys(PASS, COMMUNITY);
  const good = newMessage(1, 1000);
  const bad: object[] = [
    { ...good, v: 2 }, { ...good, c: 0 }, { ...good, c: 256 }, { ...good, c: 1.5 }, { ...good, n: 'short' },
    { ...good, t: 1.5 }, { ...good, t: '1' }, { ...good, e: '5' },
    { ...good, i: ['http://node.example.org', ISSUE[1], ISSUE[2]] },
    { ...good, i: ['https://user:word@node.example.org', ISSUE[1], ISSUE[2]] },
    { ...good, i: [ISSUE[0], '0x12', ISSUE[2]] },
    { ...good, i: [ISSUE[0], ISSUE[1], ISSUE[1]] },
    { ...good, i: [ISSUE[0], ISSUE[1]] },
  ];
  for (const msg of bad) await assert.rejects(unseal(keys, await seal(keys, msg as PushMessage)), JSON.stringify(msg));
  const local = { ...good, i: ['http://localhost:2611', ISSUE[1], ISSUE[2]] } as PushMessage;
  assert.deepEqual(await unseal(keys, await seal(keys, local)), local);
});

test('slot and collapse ids are stable, short enough for a Topic header and apart', async () => {
  const keys = await deriveKeys(PASS, COMMUNITY);
  const slot = await slotFor(keys, ISSUE[2], 4);
  assert.match(slot, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(await slotFor(keys, ISSUE[2].toUpperCase(), 4), slot);
  assert.notEqual(await slotFor(keys, ISSUE[2], 5), slot);
  assert.match(await collapseFor(keys, 'new'), /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(await collapseFor(keys, `open|${ISSUE[2]}`), await collapseFor(keys, `solution|${ISSUE[2]}`));
});
