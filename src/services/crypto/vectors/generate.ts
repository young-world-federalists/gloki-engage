// Writes vectors/gk1.json: known-answer vectors for suite GK1, with every
// random input and intermediate value spelled out, so another implementation
// (in any language) can check itself against this one.
//
//   node src/services/crypto/vectors/generate.ts
//
// The "random" inputs come from a fixed counter hash, so the file is the same
// on every run. vectors.test.ts recomputes everything from the inputs in the
// file and fails if a byte differs: any change to the format shows up there.
import { writeFileSync } from 'node:fs';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { concat, u32, utf8, type Rng } from '../bytes.ts';
import { CONTENT_LABEL, encodeContext, encryptContent, type ContentContext } from '../content.ts';
import { deviceKeyId, generateDeviceKey } from '../deviceKey.ts';
import { DEFAULT_SUITE, HEADER_LENGTH, Kind, encodeHeader } from '../envelope.ts';
import { EPOCH_LINK_LABEL, epochKeyCheck, sealEpochLink, wrapEpochSecret, wrapInfo } from '../epoch.ts';
import { pad, type Padding } from '../padding.ts';
import { derive, infoFor } from '../sealed.ts';

const hex = bytesToHex;

/** Deterministic bytes for a named purpose. Not a random source: for vectors only. */
function fixed(name: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let offset = 0, counter = 0; offset < length; offset += 32, counter++) {
    out.set(sha256(concat(utf8(`gloki test vector: ${name}`), u32(counter))).subarray(0, Math.min(32, length - offset)), offset);
  }
  return out;
}

/** A random source that hands out the given values in order and refuses to be asked for anything else. */
function scripted(...values: Uint8Array[]): Rng {
  const queue = [...values];
  return (length) => {
    const next = queue.shift();
    if (!next || next.length !== length) throw new Error(`unexpected request for ${length} random bytes`);
    return next.slice();
  };
}

const ring = fixed('ring id', 32);
const contract = fixed('issue contract id', 32);
const authors = [fixed('author 1', 20), fixed('author 2', 20)];

const devices = [];
for (const name of ['device 1', 'device 2']) {
  const seed = fixed(`${name} seed`, 32);
  const pair = await generateDeviceKey(scripted(seed));
  devices.push({ seed, ...pair, id: deviceKeyId(pair.publicKey) });
}

const epochs = [1, 2].map((epoch) => {
  const secret = fixed(`epoch ${epoch} secret`, 32);
  return { epoch, secret, keyCheck: epochKeyCheck({ ring, epoch, secret }) };
});

const wraps = [];
for (const [epochIndex, deviceIndex] of [[0, 0], [1, 0], [1, 1]]) {
  const { epoch, secret } = epochs[epochIndex];
  const randomness = fixed(`wrap epoch ${epoch} device ${deviceIndex + 1}`, 64);
  const wrap = await wrapEpochSecret({ ring, epoch, secret, recipient: devices[deviceIndex].publicKey }, scripted(randomness));
  wraps.push({
    epoch,
    device: deviceIndex,
    encapsulation_randomness: hex(randomness),
    hpke_info: hex(wrapInfo(ring, epoch)),
    hpke_aad: hex(wrap.subarray(0, HEADER_LENGTH + 4)),
    wrap: hex(wrap),
  });
}

const linkSalt = fixed('link epoch 2 salt', 32);
const link = sealEpochLink({ ring, epoch: 2, secret: epochs[1].secret, previousSecret: epochs[0].secret }, scripted(linkSalt));
const linkInfo = infoFor(EPOCH_LINK_LABEL, encodeHeader(Kind.EpochLink, DEFAULT_SUITE), 2, ring, new Uint8Array(0));
const linkDerived = derive(epochs[1].secret, linkSalt, linkInfo);

interface ContentCase {
  name: string;
  epoch: number;
  author: number;
  scope: string;
  ref?: Uint8Array;
  plaintext: Uint8Array;
  padding?: Padding;
}

const cases: ContentCase[] = [
  { name: 'empty content', epoch: 1, author: 0, scope: 'post', plaintext: new Uint8Array(0) },
  { name: 'short text', epoch: 1, author: 0, scope: 'post', plaintext: utf8('Clean water first.') },
  { name: 'text with a reference, epoch 2', epoch: 2, author: 1, scope: 'comment', ref: utf8('proposal:7'), plaintext: utf8('Je suis d’accord. Tuko pamoja. 🌍') },
  { name: 'one kilobyte', epoch: 2, author: 0, scope: 'proposal', plaintext: fixed('one kilobyte of content', 1000) },
  { name: 'no padding', epoch: 2, author: 1, scope: 'profile', plaintext: utf8('Amina, Nairobi'), padding: 'none' },
];

const content = cases.map((c, index) => {
  const { secret } = epochs[c.epoch - 1];
  const context: ContentContext = { contract, scope: c.scope, author: authors[c.author], ref: c.ref ?? new Uint8Array(0) };
  const salt = fixed(`content ${index} salt`, 32);
  const envelope = encryptContent({ ring, epoch: c.epoch, secret, context, plaintext: c.plaintext, padding: c.padding }, scripted(salt));
  const info = infoFor(CONTENT_LABEL, encodeHeader(Kind.Content, DEFAULT_SUITE), c.epoch, ring, encodeContext(context));
  const derived = derive(secret, salt, info);
  return {
    name: c.name,
    epoch: c.epoch,
    context: { contract: hex(contract), scope: c.scope, author: hex(authors[c.author]), ref: hex(c.ref ?? new Uint8Array(0)) },
    plaintext: hex(c.plaintext),
    padding: c.padding ?? 'padme',
    salt: hex(salt),
    padded_plaintext: hex(pad(c.plaintext, c.padding)),
    info: hex(info),
    key: hex(derived.key),
    nonce: hex(derived.nonce),
    commitment: hex(derived.commitment),
    envelope: hex(envelope),
  };
});

const vectors = {
  description:
    'Known-answer vectors for Gloki content encryption, suite 0x0001 (GK1): X-Wing, HKDF-SHA256, ChaCha20-Poly1305. All values are hex. The byte layouts are in the README next to this folder. Generated by vectors/generate.ts; the inputs are fixed test values, never real keys.',
  suite: DEFAULT_SUITE,
  ring: hex(ring),
  devices: devices.map((d) => ({ seed: hex(d.seed), secret_key: hex(d.secretKey), public_key: hex(d.publicKey), device_key_id: hex(d.id) })),
  epochs: epochs.map((e) => ({ epoch: e.epoch, secret: hex(e.secret), key_check: hex(e.keyCheck) })),
  wraps,
  links: [
    {
      epoch: 2,
      salt: hex(linkSalt),
      info: hex(linkInfo),
      key: hex(linkDerived.key),
      nonce: hex(linkDerived.nonce),
      commitment: hex(linkDerived.commitment),
      link: hex(link),
    },
  ],
  content,
};

writeFileSync(new URL('./gk1.json', import.meta.url), `${JSON.stringify(vectors, null, 2)}\n`);
console.log(`wrote gk1.json: ${devices.length} devices, ${wraps.length} wraps, ${content.length} content envelopes`);
