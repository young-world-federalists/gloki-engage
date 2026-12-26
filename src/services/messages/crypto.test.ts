import assert from 'node:assert/strict';
import { createHash, createPublicKey, hkdfSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decryptContent, encryptContent, fromHex, toHex, utf8 } from '../crypto/index.ts';
import {
  MessageError, createEpoch, decodeEpoch, encodeEpoch, formatRecoveryCode, messageEpoch, newRecoveryRoot, openEpoch,
  openMessage, openNotes, packPointer, packRequest, parseKeyRecord, parseRecoveryCode, personKeys, safetyDigits,
  sealMessage, sealNotes, unpackIntro, type EpochRecord, type MessageErrorCode,
} from './crypto.ts';
import { ALICE, BOB, CARD, ROOT_A, ROOT_B, THREAD, build, seeded } from './vectors/cases.ts';

const fails = (code: MessageErrorCode) => (err: unknown) => err instanceof MessageError && err.code === code;
const anyFailure = (err: unknown) => err instanceof MessageError;

/** One bit of a hex string, turned over at a byte. */
function flip(hex: string, byte: number): string {
  const b = fromHex(hex);
  b[byte] ^= 1;
  return toHex(b);
}

const alice = await personKeys(ROOT_A);
const bob = await personKeys(ROOT_B);
const eve = await personKeys(new Uint8Array(20).fill(9));
const aPub = parseKeyRecord(alice.record);
const bPub = parseKeyRecord(bob.record);
const ePub = parseKeyRecord(eve.record);
const fromAlice = { thread: THREAD, me: ALICE, peer: BOB };
const fromBob = { thread: THREAD, me: BOB, peer: ALICE };
const made = await createEpoch(fromAlice, 1, alice, bPub);
const bobOpen = await openEpoch(fromBob, made.record, bob, bPub, aPub);
const bobReads = (record: EpochRecord, c = fromBob) => openEpoch(c, record, bob, bPub, aPub);
const hello = { seq: 1, sentAt: 1_790_000_000, got: 0, text: 'yes' };
const sealed = sealMessage(fromAlice, made.open, hello);

test('fixed vectors', async () => {
  assert.deepEqual(await build(), JSON.parse(readFileSync(new URL('./vectors/dm1.json', import.meta.url), 'utf8')));
});

test('the written format, rebuilt with node:crypto', () => {
  const sha = (...parts: Uint8Array[]) => createHash('sha256').update(Buffer.concat(parts)).digest();
  const lp = (b: Uint8Array) => Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]);
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const [lo, hi] = [fromHex(ALICE), fromHex(BOB)];
  const id = sha(lp(utf8('gloki/dm/v1/conversation')), lp(fromHex(THREAD)), lo, hi);
  const r = made.record;
  const signed = Buffer.concat([
    lp(utf8('gloki/dm/v1/epoch')), lp(id), u32(1), lo, hi, fromHex(r.creator), fromHex(r.keyIdLo), fromHex(r.keyIdHi),
    fromHex(r.keyCheck), sha(fromHex(r.wrapLo)), sha(fromHex(r.wrapHi)),
  ]);
  const seed = Buffer.from(hkdfSync('sha256', ROOT_A, new Uint8Array(0), 'gloki/dm/v1/sign', 32));
  assert.equal(toHex(alice.signSecret), toHex(seed));
  const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(aPub.signPublic).toString('base64url') }, format: 'jwk' });
  assert.ok(verify(null, signed, key, fromHex(r.signature)));
  const ref = Buffer.concat([hi, u32(1)]);
  const payload = decryptContent({ ring: id, secret: bobOpen.secret, context: { contract: THREAD, scope: 'dm', author: ALICE, ref }, envelope: sealed });
  assert.equal(payload.length, 128);
  assert.deepEqual([...payload.subarray(0, 14)], [1, ...u32(hello.sentAt), ...u32(0), 0, 3, ...utf8('yes')]);
  let digest = sha(utf8('gloki/dm/v1/code'), lo, alice.record);
  for (let i = 1; i < 5000; i++) digest = sha(digest);
  const group = (i: number) => String(digest.readUIntBE(i * 5, 5) % 100000).padStart(5, '0');
  assert.equal(safetyDigits(ALICE, alice.record), [0, 1, 2, 3, 4, 5].map(group).join(''));
});

test('record lengths are the ones the contracts check', () => {
  assert.equal(alice.record.length, 1258);
  assert.equal(fromHex(encodeEpoch(made.record)).length, 2540);
  assert.equal(toHex(fromHex(encodeEpoch(made.record)).subarray(4, 24)), ALICE);
  assert.deepEqual(decodeEpoch(encodeEpoch(made.record)), made.record);
});

test('both people open the epoch and the message', async () => {
  assert.equal(toHex(bobOpen.secret), toHex(made.open.secret));
  assert.equal(bobOpen.keyIds.peer, toHex(alice.keyId));
  const again = await openEpoch(fromAlice, made.record, alice, aPub, bPub);
  assert.equal(toHex(again.secret), toHex(made.open.secret));
  assert.deepEqual(openMessage(fromBob, bobOpen, ALICE, 1, sealed), hello);
  assert.deepEqual(openMessage(fromAlice, made.open, ALICE, 1, toHex(sealed)), hello);
  assert.equal(messageEpoch(sealed), 1);
});

test('checksummed addresses come back from the record', async () => {
  const mixed = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
  const { record } = await createEpoch({ thread: THREAD, me: mixed.toLowerCase(), peer: BOB }, 1, alice, bPub);
  assert.equal(record.creator, mixed);
  assert.equal(decodeEpoch(encodeEpoch(record)).creator, mixed);
});

test('every bound field of an epoch, changed, makes opening fail', async () => {
  const r = made.record;
  const changed: EpochRecord[] = [
    { ...r, epoch: 2 },
    { ...r, creator: BOB },
    { ...r, creator: `0x${'33'.repeat(20)}` },
    ...(['keyCheck', 'keyIdLo', 'keyIdHi', 'wrapLo', 'wrapHi', 'signature'] as const).map((k) => ({ ...r, [k]: flip(r[k], 20) })),
  ];
  for (const record of changed) await assert.rejects(bobReads(record), anyFailure);
  await assert.rejects(bobReads(r, { ...fromBob, thread: flip(THREAD, 0) }), fails('cannot-open'));
  await assert.rejects(bobReads(r, { ...fromBob, me: flip(BOB, 0) }), fails('cannot-open'));
  await assert.rejects(bobReads(r, { ...fromBob, peer: flip(ALICE, 0) }), fails('cannot-open'));
});

test('forged epochs', async () => {
  // Signed by a third key in Alice's name, naming the real key ids.
  const forger = { ...eve, record: alice.record };
  const forged = await createEpoch(fromAlice, 1, forger, bPub);
  await assert.rejects(bobReads(forged.record), fails('cannot-open'));
  // A creator who is neither of the two.
  const outsider = await createEpoch({ thread: THREAD, me: `0x${'33'.repeat(20)}`, peer: BOB }, 1, eve, bPub);
  await assert.rejects(bobReads(outsider.record), fails('cannot-open'));
  // Validly signed by Alice, but not for the key pinned for Alice or for Bob.
  const otherSelf = await createEpoch(fromAlice, 1, { ...alice, record: eve.record }, bPub);
  await assert.rejects(bobReads(otherSelf.record), fails('bad-key'));
  const otherBob = await createEpoch(fromAlice, 1, alice, ePub);
  await assert.rejects(bobReads(otherBob.record), fails('bad-key'));
  // Another pinned key for Alice: her signature does not check.
  await assert.rejects(openEpoch(fromBob, made.record, bob, bPub, ePub), fails('cannot-open'));
  // Swapped key ids and swapped wraps.
  const r = made.record;
  await assert.rejects(bobReads({ ...r, keyIdLo: r.keyIdHi, keyIdHi: r.keyIdLo }), anyFailure);
  await assert.rejects(bobReads({ ...r, wrapLo: r.wrapHi, wrapHi: r.wrapLo }), anyFailure);
});

test('the writer keeps their old epochs after the other key changed', async () => {
  const old = await openEpoch(fromAlice, made.record, alice, aPub, ePub);
  assert.equal(old.keyIds.peer, toHex(bob.keyId));
  assert.notEqual(old.keyIds.peer, toHex(eve.keyId));
});

test('a message is bound to its place', async () => {
  const no = fails('cannot-open');
  assert.throws(() => openMessage(fromBob, bobOpen, ALICE, 2, sealed), no);
  assert.throws(() => openMessage(fromBob, bobOpen, BOB, 1, sealed), no);
  assert.throws(() => openMessage(fromBob, bobOpen, `0x${'33'.repeat(20)}`, 1, sealed), no);
  assert.throws(() => openMessage({ ...fromBob, thread: flip(THREAD, 0) }, bobOpen, ALICE, 1, sealed), no);
  assert.throws(() => openMessage({ ...fromBob, me: flip(BOB, 0) }, bobOpen, ALICE, 1, sealed), no);
  const second = await createEpoch(fromAlice, 2, alice, bPub);
  assert.throws(() => openMessage(fromBob, second.open, ALICE, 1, sealed), no);
  assert.throws(() => openMessage(fromBob, { ...second.open, epoch: 1 }, ALICE, 1, sealed), no);
});

test('every byte of an envelope counts', () => {
  for (let i = 0; i < sealed.length; i++) {
    const bad = sealed.slice();
    bad[i] ^= 1;
    assert.throws(() => openMessage(fromBob, bobOpen, ALICE, 1, bad), anyFailure, `byte ${i}`);
  }
  assert.throws(() => openMessage(fromBob, bobOpen, ALICE, 1, '0x1234'), anyFailure);
  assert.throws(() => messageEpoch('zz'), anyFailure);
});

test('padding sizes', () => {
  const size = (text: string) => sealMessage(fromAlice, made.open, { ...hello, text }).length;
  assert.deepEqual([size(''), size('yes'), size('a'.repeat(20)), size('a'.repeat(117))], [234, 234, 234, 234]);
  assert.equal(size('a'.repeat(200)), 314);
  assert.equal(size('a'.repeat(2000)), 2138);
  assert.equal(size('👋'.repeat(2000)), 8282);
});

test('text limits in code points and bytes', () => {
  const seal = (text: string) => sealMessage(fromAlice, made.open, { ...hello, text });
  for (const text of ['a'.repeat(2000), '👋'.repeat(2000)]) {
    assert.equal(openMessage(fromBob, bobOpen, ALICE, 1, seal(text)).text, text);
  }
  assert.throws(() => seal('a'.repeat(2001)), fails('too-long'));
  assert.throws(() => seal('👋'.repeat(2001)), fails('too-long'));
});

/** Alice's envelope around any payload, as a newer or a broken app might write it. */
const raw = (payload: Uint8Array) =>
  encryptContent({
    ring: conversation(), epoch: 1, secret: made.open.secret, plaintext: payload,
    context: { contract: THREAD, scope: 'dm', author: ALICE, ref: Uint8Array.from([...fromHex(BOB), 0, 0, 0, 1]) },
  });
function conversation() {
  const lp = (b: Uint8Array) => [b.length >> 8, b.length & 255, ...b];
  const bytes = [...lp(utf8('gloki/dm/v1/conversation')), ...lp(fromHex(THREAD)), ...fromHex(ALICE), ...fromHex(BOB)];
  return createHash('sha256').update(Uint8Array.from(bytes)).digest();
}

test('unknown versions ask for a newer app', async () => {
  const newer = fails('newer-app');
  const payload = new Uint8Array(128);
  payload[0] = 2;
  assert.throws(() => openMessage(fromBob, bobOpen, ALICE, 1, raw(payload)), newer);
  const envelope = sealed.slice();
  envelope[2] = 2;
  assert.throws(() => openMessage(fromBob, bobOpen, ALICE, 1, envelope), newer);
  assert.throws(() => messageEpoch(envelope), newer);
  for (const at of [2, 3, 4 + 2]) assert.throws(() => parseKeyRecord(flip(toHex(alice.record), at)), at === 3 || at === 2 ? newer : anyFailure);
  await assert.rejects(bobReads({ ...made.record, wrapLo: made.record.wrapLo, wrapHi: flip(made.record.wrapHi, 2) }), anyFailure);
  const notes = sealNotes(ROOT_A, CARD, 1, '{}');
  assert.throws(() => openNotes(ROOT_A, CARD, 1, flip(notes, 2)), newer);
});

test('broken payloads do not open', () => {
  const base = () => { const p = new Uint8Array(128); p[0] = 1; return p; };
  const long = base();
  long[9] = 0xff;
  const tail = base();
  tail[127] = 1;
  const badText = base();
  badText[10] = 1;
  badText[11] = 0xff;
  for (const p of [new Uint8Array(0), base().subarray(0, 127), long, tail, badText]) {
    assert.throws(() => openMessage(fromBob, bobOpen, ALICE, 1, raw(p)), fails('cannot-open'));
  }
});

test('bad key records', () => {
  assert.throws(() => parseKeyRecord(alice.record.subarray(0, 1257)), fails('bad-key'));
  assert.throws(() => parseKeyRecord('0x'), fails('bad-key'));
  assert.throws(() => parseKeyRecord('nonsense'), fails('bad-key'));
  assert.throws(() => parseKeyRecord(flip(toHex(alice.record), 0)), fails('bad-key'));
});

test('recovery code: round trip and forgiving reading', () => {
  for (let i = 0; i < 200; i++) {
    const root = newRecoveryRoot(seeded(`root ${i}`));
    const code = formatRecoveryCode(root);
    assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4} ){8}[0-9A-HJKMNP-TV-Z]{4}$/);
    assert.deepEqual(parseRecoveryCode(code), root);
    assert.deepEqual(parseRecoveryCode(code.toLowerCase().replaceAll(' ', '')), root);
    assert.deepEqual(parseRecoveryCode(` ${code.replaceAll(' ', '-')}\n`), root);
    assert.deepEqual(parseRecoveryCode(code.replaceAll('0', 'o').replaceAll('1', i % 2 ? 'l' : 'I')), root);
  }
  assert.equal(newRecoveryRoot().length, 20);
  for (const bad of ['', 'ABCD', `${formatRecoveryCode(ROOT_A)}0`, formatRecoveryCode(ROOT_A).replace('0', 'U')]) {
    assert.throws(() => parseRecoveryCode(bad), fails('bad-code'));
  }
});

test('recovery code: any one or two wrong characters are caught', () => {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const code = [...formatRecoveryCode(ROOT_B).replaceAll(' ', '')];
  const accepted = (chars: string[]) => {
    try {
      parseRecoveryCode(chars.join(''));
      return true;
    } catch {
      return false;
    }
  };
  // The check is linear, so one code stands for all of them.
  let passed = 0;
  for (let i = 0; i < 36; i++) {
    for (const x of alphabet) {
      if (x === code[i]) continue;
      const one = code.map((c, k) => (k === i ? x : c));
      if (accepted(one)) passed++;
      for (let j = i + 1; j < 36; j++) {
        for (const y of alphabet) if (y !== code[j] && accepted(one.map((c, k) => (k === j ? y : c)))) passed++;
      }
    }
  }
  assert.equal(passed, 0);
});

test('notes: padded, and bound to card, version and root', () => {
  const json = JSON.stringify({ blocked: [{ agent: BOB, fromSeq: 4 }], declined: [], paused: [] });
  const notes = sealNotes(ROOT_A, CARD, 7, json);
  assert.equal(fromHex(notes).length, 2048);
  assert.equal(openNotes(ROOT_A, CARD, 7, notes), json);
  const no = fails('cannot-open');
  assert.throws(() => openNotes(ROOT_A, CARD, 6, notes), no);
  assert.throws(() => openNotes(ROOT_A, CARD, 8, notes), no);
  assert.throws(() => openNotes(ROOT_A, flip(CARD, 0), 7, notes), no);
  assert.throws(() => openNotes(ROOT_B, CARD, 7, notes), no);
  assert.throws(() => openNotes(ROOT_A, CARD, 7, flip(notes, 500)), no);
  const size = (n: number) => fromHex(sealNotes(ROOT_A, CARD, 1, 'a'.repeat(n))).length;
  assert.deepEqual([size(0), size(1949), size(1950), size(16285)], [2048, 2048, 4096, 16384]);
  assert.throws(() => size(16286), fails('too-long'));
});

test('intros: round trip', () => {
  const request = { thread: THREAD, keyRecord: toHex(alice.record), epoch1: encodeEpoch(made.record), envelope: toHex(sealed) };
  const data = packRequest(request);
  assert.deepEqual(unpackIntro(data), { kind: 'request', ...request });
  const longest = packRequest({ ...request, envelope: toHex(sealMessage(fromAlice, made.open, { ...hello, text: '👋'.repeat(500) })) });
  assert.ok(fromHex(longest).length <= 8192);
  assert.throws(() => packRequest({ ...request, envelope: toHex(new Uint8Array(4362)) }), fails('too-long'));
  const pointer = packPointer({ thread: THREAD, contract: CARD });
  assert.equal(fromHex(pointer).length, 65);
  assert.deepEqual(unpackIntro(pointer), { kind: 'pointer', thread: THREAD, contract: CARD });
});

test('intros: random and cut input gives null and never throws', () => {
  const data = fromHex(packRequest({ thread: THREAD, keyRecord: toHex(alice.record), epoch1: encodeEpoch(made.record), envelope: toHex(sealed) }));
  const smallest = data.length - sealed.length + 90;
  for (let n = 0; n <= data.length; n++) {
    const got = unpackIntro(toHex(data.subarray(0, n)));
    if (n < smallest) assert.equal(got, null, `cut to ${n}`);
  }
  const rng = seeded('noise');
  for (let i = 0; i < 3000; i++) {
    const noise = rng(i % 200);
    if (noise.length && i % 2) noise[0] = (i % 4) - 1;
    const got = unpackIntro(toHex(noise));
    if (got) assert.ok(noise.length === 65 && noise[0] === 2);
  }
  for (const text of ['', '0x', 'zz', '0x1', `0x${'00'.repeat(20000)}`]) assert.equal(unpackIntro(text), null);
  assert.equal(unpackIntro(undefined as unknown as string), null);
  assert.equal(unpackIntro(`0x03${'00'.repeat(64)}`), null);
});
