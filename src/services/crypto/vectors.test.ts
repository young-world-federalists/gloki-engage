// Known-answer tests. Part one recomputes vectors/gk1.json with this module
// from the inputs in the file. Part two decrypts the same vectors with a
// second implementation written here from the README, on OpenSSL
// (node:crypto) only, sharing no code with the module. If the two ever
// disagree, either the code or the written format has drifted.
import assert from 'node:assert/strict';
import { createDecipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { test } from 'node:test';
import { contentEpoch, decryptContent, encryptContent } from './content.ts';
import { deviceKeyId, generateDeviceKey } from './deviceKey.ts';
import { epochKeyCheck, openEpochLink, sealEpochLink, unwrapEpochSecret, wrapEpochSecret } from './epoch.ts';
import { hex, loadVectors, scripted, unhex, type Gk1Vectors } from './testSupport.ts';

const v = loadVectors<Gk1Vectors>('gk1.json');
const ring = unhex(v.ring);
const secretOf = (epoch: number): Uint8Array => unhex(v.epochs.find((e) => e.epoch === epoch)!.secret);

test('vectors: device keys from their seeds', async () => {
  for (const device of v.devices) {
    const pair = await generateDeviceKey(scripted(unhex(device.seed)));
    assert.equal(hex(pair.secretKey), device.secret_key);
    assert.equal(hex(pair.publicKey), device.public_key);
    assert.equal(hex(deviceKeyId(pair.publicKey)), device.device_key_id);
  }
});

test('vectors: key checks', () => {
  for (const { epoch, secret, key_check } of v.epochs) {
    assert.equal(hex(epochKeyCheck({ ring, epoch, secret: unhex(secret) })), key_check);
  }
});

test('vectors: key wraps, sealed with the listed randomness and opened', async () => {
  for (const w of v.wraps) {
    const device = v.devices[w.device];
    const wrap = await wrapEpochSecret(
      { ring, epoch: w.epoch, secret: secretOf(w.epoch), recipient: device.public_key },
      scripted(unhex(w.encapsulation_randomness)),
    );
    assert.equal(hex(wrap), w.wrap);
    const keyCheck = v.epochs.find((e) => e.epoch === w.epoch)!.key_check;
    const opened = await unwrapEpochSecret({ ring, wrap: w.wrap, deviceSecretKey: device.secret_key, keyCheck });
    assert.equal(opened.epoch, w.epoch);
    assert.equal(hex(opened.secret), hex(secretOf(w.epoch)));
  }
});

test('vectors: epoch links', () => {
  for (const l of v.links) {
    const link = sealEpochLink({ ring, epoch: l.epoch, secret: secretOf(l.epoch), previousSecret: secretOf(l.epoch - 1) }, scripted(unhex(l.salt)));
    assert.equal(hex(link), l.link);
    const keyCheck = v.epochs.find((e) => e.epoch === l.epoch - 1)!.key_check;
    assert.equal(hex(openEpochLink({ ring, link: l.link, secret: secretOf(l.epoch), keyCheck }).secret), hex(secretOf(l.epoch - 1)));
  }
});

test('vectors: content envelopes', () => {
  for (const c of v.content) {
    const context = {
      contract: c.context.contract,
      scope: c.context.scope,
      author: c.context.author,
      ref: unhex(c.context.ref),
    };
    const envelope = encryptContent(
      { ring, epoch: c.epoch, secret: secretOf(c.epoch), context, plaintext: unhex(c.plaintext), padding: c.padding },
      scripted(unhex(c.salt)),
    );
    assert.equal(hex(envelope), c.envelope, c.name);
    assert.equal(contentEpoch(c.envelope), c.epoch);
    assert.equal(hex(decryptContent({ ring, secret: secretOf(c.epoch), context, envelope: c.envelope })), c.plaintext, c.name);
  }
});

// ─── The second implementation ──────────────────────────────────────────────

const hmac = (key: Uint8Array, data: Uint8Array): Buffer => createHmac('sha256', key).update(data).digest();

function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Buffer {
  const blocks: Uint8Array[] = [];
  let previous: Uint8Array = new Uint8Array(0);
  for (let counter = 1; blocks.length * 32 < length; counter++) {
    previous = hmac(prk, Buffer.concat([previous, info, Buffer.of(counter)]));
    blocks.push(previous);
  }
  return Buffer.concat(blocks).subarray(0, length);
}

const be16 = (n: number): Buffer => Buffer.of(n >> 8, n & 0xff);
const be32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const lp = (bytes: Uint8Array): Buffer => Buffer.concat([be16(bytes.length), bytes]);

/** README, "Content envelope" and "Epoch link": returns the padded plaintext. */
function referenceOpen(envelope: Buffer, secret: Uint8Array, label: string, ringId: Uint8Array, context: Uint8Array): Buffer {
  const header = envelope.subarray(0, 6);
  const epoch = envelope.readUInt32BE(6);
  const salt = envelope.subarray(10, 42);
  const commitment = envelope.subarray(42, 74);
  const prefix = envelope.subarray(0, 74);
  const info = Buffer.concat([lp(Buffer.from(label)), header, be32(epoch), lp(ringId), context]);
  const prk = hmac(salt, secret);
  const keyAndNonce = hkdfExpand(prk, Buffer.concat([Buffer.of(0x01), info]), 44);
  const expected = hkdfExpand(prk, Buffer.concat([Buffer.of(0x02), info]), 32);
  assert.ok(timingSafeEqual(expected, commitment), 'commitment');
  const decipher = createDecipheriv('chacha20-poly1305', keyAndNonce.subarray(0, 32), keyAndNonce.subarray(32), { authTagLength: 16 });
  decipher.setAAD(prefix, { plaintextLength: envelope.length - 74 - 16 });
  decipher.setAuthTag(envelope.subarray(envelope.length - 16));
  return Buffer.concat([decipher.update(envelope.subarray(74, envelope.length - 16)), decipher.final()]);
}

test('second implementation: content vectors decrypt, with the listed intermediate values', () => {
  for (const c of v.content) {
    const envelope = Buffer.from(c.envelope, 'hex');
    const context = Buffer.concat([
      lp(unhex(c.context.contract)),
      lp(Buffer.from(c.context.scope)),
      lp(unhex(c.context.author)),
      lp(unhex(c.context.ref)),
    ]);
    const padded = referenceOpen(envelope, secretOf(c.epoch), 'gloki/v1/content', ring, context);
    assert.equal(padded.toString('hex'), c.padded_plaintext, c.name);
    const length = padded.readUInt32BE(0);
    assert.equal(padded.subarray(4, 4 + length).toString('hex'), c.plaintext, c.name);
    assert.ok(padded.subarray(4 + length).every((byte) => byte === 0));
    assert.equal(envelope.subarray(42, 74).toString('hex'), c.commitment);
    assert.equal(envelope.subarray(10, 42).toString('hex'), c.salt);
  }
});

test('second implementation: the epoch link vector opens', () => {
  for (const l of v.links) {
    const previous = referenceOpen(Buffer.from(l.link, 'hex'), secretOf(l.epoch), 'gloki/v1/epoch/link', ring, Buffer.alloc(0));
    assert.equal(previous.toString('hex'), hex(secretOf(l.epoch - 1)));
  }
});

test('second implementation: key checks', () => {
  for (const { epoch, secret, key_check } of v.epochs) {
    const info = Buffer.concat([lp(Buffer.from('gloki/v1/epoch/key-check')), be16(v.suite), lp(ring), be32(epoch)]);
    const salt = createHash('sha256').update('gloki/v1/epoch/key-check/salt').digest();
    const prk = hmac(salt, unhex(secret));
    assert.equal(hkdfExpand(prk, info, 32).toString('hex'), key_check);
  }
});

test('second implementation: fresh random envelopes from the module decrypt too', () => {
  for (let i = 0; i < 50; i++) {
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const plaintext = crypto.getRandomValues(new Uint8Array(i * 13));
    const context = { contract: unhex('ab'.repeat(32)), scope: `scope-${i}`, author: unhex('cd'.repeat(20)), ref: plaintext.subarray(0, i) };
    const envelope = encryptContent({ ring, epoch: i + 1, secret, context, plaintext });
    const encoded = Buffer.concat([lp(context.contract), lp(Buffer.from(context.scope)), lp(context.author), lp(context.ref)]);
    const padded = referenceOpen(Buffer.from(envelope), secret, 'gloki/v1/content', ring, encoded);
    assert.equal(padded.subarray(4, 4 + padded.readUInt32BE(0)).toString('hex'), hex(plaintext));
  }
});
