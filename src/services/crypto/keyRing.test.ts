// The whole story on one page: how the pieces are meant to be used together.
// The "contract" here is a plain object standing in for the key ring child
// contract: it holds only what a server would store.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { utf8 } from './bytes.ts';
import type { ContentContext } from './content.ts';
import { deviceKeyId, generateDeviceKey, type DeviceKeyPair } from './deviceKey.ts';
import { epochKeyCheck, newEpochSecret, planRotation, sealEpochLink, wrapEpochSecret, type Rotation } from './epoch.ts';
import { KeyRing, type Anchor } from './keyRing.ts';
import { failsWith, hex, unhex } from './testSupport.ts';

const community = unhex('c0'.repeat(32));
const issueContract = unhex('1e'.repeat(32));
const address = (byte: string): string => `0x${byte.repeat(20)}`;

/** What the servers hold. No secret is ever put in here. */
class FakeKeyRingContract {
  epoch = 0;
  readonly keyCheck = new Map<number, Uint8Array>();
  readonly link = new Map<number, Uint8Array>();
  readonly wraps = new Map<string, Uint8Array>();
  readonly posts: { author: string; envelope: Uint8Array }[] = [];

  /** Mirrors the proposed `rotate`: only the next epoch is accepted, so the first of two racing rotations wins. */
  rotate(rotation: Rotation): void {
    if (rotation.epoch !== this.epoch + 1) throw new Error('execution reverted: wrong epoch');
    this.epoch = rotation.epoch;
    this.keyCheck.set(rotation.epoch, rotation.keyCheck);
    if (rotation.link) this.link.set(rotation.epoch, rotation.link);
    for (const { deviceKeyId: id, wrap } of rotation.wraps) this.wraps.set(`${rotation.epoch}:${hex(id)}`, wrap);
  }

  addWrap(epoch: number, id: Uint8Array, wrap: Uint8Array): void {
    this.wraps.set(`${epoch}:${hex(id)}`, wrap);
  }

  wrapFor(epoch: number, device: DeviceKeyPair): Uint8Array | undefined {
    return this.wraps.get(`${epoch}:${hex(deviceKeyId(device.publicKey))}`);
  }

  /** The links from `from` down to the epoch after `to`, newest first. */
  linksBetween(from: number, to: number): Uint8Array[] {
    const links: Uint8Array[] = [];
    for (let epoch = from; epoch > to; epoch--) links.push(this.link.get(epoch)!);
    return links;
  }
}

/**
 * What a member's app does on start: unwrap the newest epoch, proving it
 * continues from the saved anchor, then follow the links back for history.
 */
async function openRing(contract: FakeKeyRingContract, device: DeviceKeyPair, saved: Anchor | null = null): Promise<KeyRing> {
  const ring = new KeyRing(community, saved);
  const wrap = contract.wrapFor(contract.epoch, device);
  if (!wrap) return ring;
  const links = saved ? contract.linksBetween(contract.epoch, saved.epoch) : [];
  let epoch = await ring.acceptWrap(wrap, device.secretKey, contract.keyCheck.get(contract.epoch)!, links);
  while (contract.link.has(epoch)) epoch = ring.acceptLink(contract.link.get(epoch)!, contract.keyCheck.get(epoch - 1)!);
  return ring;
}

const post = (author: string): ContentContext => ({ contract: issueContract, scope: 'post', author, ref: utf8('issue:42') });

test('a community from first key to removal', async () => {
  const contract = new FakeKeyRingContract();
  const amina = { address: address('a1'), device: await generateDeviceKey() };
  const baraka = { address: address('b2'), device: await generateDeviceKey() };
  const chidi = { address: address('c3'), device: await generateDeviceKey() };

  // Amina creates the community with Baraka. Epoch 1.
  const first = await planRotation({ ring: community, recipients: [amina.device.publicKey, baraka.device.publicKey] });
  contract.rotate(first);

  const aminaRing = await openRing(contract, amina.device);
  assert.equal(aminaRing.currentEpoch, 1);
  contract.posts.push({ author: amina.address, envelope: aminaRing.encryptText(post(amina.address), 'Our river is drying up.') });

  // Baraka reads it on his own device, and saves his anchor for next time.
  const barakaRing = await openRing(contract, baraka.device);
  assert.equal(barakaRing.decryptText(post(amina.address), contract.posts[0].envelope), 'Our river is drying up.');
  const barakaSaved = barakaRing.anchor!;
  assert.equal(barakaSaved.epoch, 1);

  // Chidi joins and registers a device key. Until a member's app wraps the key for him, he can read nothing.
  const waiting = await openRing(contract, chidi.device);
  assert.equal(waiting.currentEpoch, undefined);
  assert.throws(() => waiting.decryptText(post(amina.address), contract.posts[0].envelope), failsWith('unknown-epoch'));
  assert.throws(() => waiting.encryptText(post(chidi.address), 'hello?'), failsWith('unknown-epoch'));

  // Baraka's app, next time it is online, wraps the current key for Chidi's device.
  contract.addWrap(1, deviceKeyId(chidi.device.publicKey), await barakaRing.wrapFor(chidi.device.publicKey));
  const chidiRing = await openRing(contract, chidi.device);
  assert.equal(chidiRing.decryptText(post(amina.address), contract.posts[0].envelope), 'Our river is drying up.');
  contract.posts.push({ author: chidi.address, envelope: chidiRing.encryptText(post(chidi.address), 'Same in Kaduna.') });

  // Chidi is removed. The next member online rotates to the remaining devices. Epoch 2.
  const second = await planRotation({
    ring: community,
    previous: { epoch: 1, secret: aminaRing.secretOf(1) },
    recipients: [amina.device.publicKey, baraka.device.publicKey],
  });
  contract.rotate(second);
  aminaRing.add(second.epoch, second.secret); // only after the contract accepted it
  contract.posts.push({ author: amina.address, envelope: aminaRing.encryptText(post(amina.address), 'Meeting on Friday.') });

  // A rotation that lost the race is refused by the contract's epoch rule, so its secret is never added.
  const late = await planRotation({ ring: community, previous: { epoch: 1, secret: barakaRing.secretOf(1) }, recipients: [baraka.device.publicKey] });
  assert.throws(() => contract.rotate(late), /wrong epoch/);

  // Baraka restarts his app with his saved anchor: the wrap for epoch 2 plus the link back to epoch 1.
  const barakaAgain = await openRing(contract, baraka.device, barakaSaved);
  assert.deepEqual(barakaAgain.epochs, [1, 2]);
  assert.equal(barakaAgain.anchor!.epoch, 2);
  assert.deepEqual(
    contract.posts.map((p) => barakaAgain.decryptText(post(p.author), p.envelope)),
    ['Our river is drying up.', 'Same in Kaduna.', 'Meeting on Friday.'],
  );

  // Chidi keeps what he could already read, and gets nothing new.
  assert.equal(contract.wrapFor(2, chidi.device), undefined, 'no wrap for him in epoch 2');
  assert.equal(chidiRing.decryptText(post(amina.address), contract.posts[0].envelope), 'Our river is drying up.');
  assert.throws(() => chidiRing.decryptText(post(amina.address), contract.posts[2].envelope), failsWith('unknown-epoch'));

  // A newcomer after the rotation gets one wrap and still reads all history.
  const dalila = { address: address('d4'), device: await generateDeviceKey() };
  contract.addWrap(2, deviceKeyId(dalila.device.publicKey), await aminaRing.wrapFor(dalila.device.publicKey));
  const dalilaRing = await openRing(contract, dalila.device);
  assert.deepEqual(dalilaRing.epochs, [1, 2]);
  assert.equal(dalilaRing.decryptText(post(chidi.address), contract.posts[1].envelope), 'Same in Kaduna.');

  // Nobody can pass one member's post off as another's.
  assert.throws(() => dalilaRing.decryptText(post(amina.address), contract.posts[1].envelope), failsWith('decrypt-failed'));
});

test('what the servers hold contains no secret and no plaintext', async () => {
  const contract = new FakeKeyRingContract();
  const device = await generateDeviceKey();
  const rotation = await planRotation({ ring: community, recipients: [device.publicKey] });
  contract.rotate(rotation);
  const ring = await openRing(contract, device);
  const text = 'a sentence the servers must never see';
  const envelope = ring.encryptText(post(address('a1')), text);
  const anchor = ring.anchor!;
  const stored = Buffer.concat([...contract.keyCheck.values(), ...contract.wraps.values(), envelope, device.publicKey, unhex(anchor.keyCheck.slice(2))]);
  assert.equal(stored.includes(Buffer.from(rotation.secret)), false);
  assert.equal(stored.includes(Buffer.from(device.secretKey.subarray(6))), false);
  assert.equal(stored.includes(Buffer.from(text)), false);
});

// ─── A server that lies ─────────────────────────────────────────────────────
//
// The server knows every public key and every stored byte, and can show a
// device whatever "contract state" it likes. It knows no epoch secret.

async function ringAtEpochOne(): Promise<{ device: DeviceKeyPair; first: Rotation; ring: KeyRing }> {
  const device = await generateDeviceKey();
  const first = await planRotation({ ring: community, recipients: [device.publicKey] });
  const ring = new KeyRing(community, null);
  await ring.acceptWrap(first.wraps[0].wrap, device.secretKey, first.keyCheck);
  return { device, first, ring };
}

/** A wrap, key check and link the server made up itself for some later epoch. */
async function forgedEpoch(device: DeviceKeyPair, epoch: number) {
  const secret = newEpochSecret();
  return {
    secret,
    keyCheck: epochKeyCheck({ ring: community, epoch, secret }),
    wrap: await wrapEpochSecret({ ring: community, epoch, secret, recipient: device.publicKey }),
    // The server does not know the previous secret, so its link can only hold a guess.
    link: epoch > 1 ? sealEpochLink({ ring: community, epoch, secret, previousSecret: newEpochSecret() }) : new Uint8Array(0),
  };
}

test('a server cannot move a device to an epoch it invented', async () => {
  const { device, ring } = await ringAtEpochOne();
  const forged = await forgedEpoch(device, 2);
  const fails = failsWith('not-continuous');
  await assert.rejects(ring.acceptWrap(forged.wrap, device.secretKey, forged.keyCheck), fails, 'no link');
  await assert.rejects(ring.acceptWrap(forged.wrap, device.secretKey, forged.keyCheck, [forged.link]), fails, 'a link that does not lead back');
  assert.equal(ring.currentEpoch, 1);
  assert.equal(ring.has(2), false);
  // What the device writes next is still under the real secret, which the server cannot read.
  const envelope = ring.encryptText(post(address('a1')), 'secret plan');
  assert.throws(
    () => new KeyRingProbe(forged.secret, 1).decryptText(post(address('a1')), envelope),
    failsWith('decrypt-failed'),
  );
});

/** A reader holding one secret, to show what an attacker who chose that secret could read. */
class KeyRingProbe {
  readonly #ring = new KeyRing(community, null);
  constructor(secret: Uint8Array, epoch: number) {
    this.#ring.add(epoch, secret);
  }
  decryptText(context: ContentContext, envelope: Uint8Array): string {
    return this.#ring.decryptText(context, envelope);
  }
}

test('a server cannot jump a device far ahead, hand it another key for its epoch, or roll it back', async () => {
  const { device, first, ring } = await ringAtEpochOne();
  const fails = failsWith('not-continuous');

  const far = await forgedEpoch(device, 0xfffffffe);
  await assert.rejects(ring.acceptWrap(far.wrap, device.secretKey, far.keyCheck), fails, 'far ahead');

  const sameEpoch = await forgedEpoch(device, 1);
  await assert.rejects(ring.acceptWrap(sameEpoch.wrap, device.secretKey, sameEpoch.keyCheck), fails, 'another secret for epoch 1');

  // A real rotation to epoch 2 is accepted with its link...
  const second = await planRotation({ ring: community, previous: first, recipients: [device.publicKey] });
  assert.equal(await ring.acceptWrap(second.wraps[0].wrap, device.secretKey, second.keyCheck, [second.link!]), 2);
  // ...and after that, the genuine epoch 1 wrap is a step back.
  await assert.rejects(ring.acceptWrap(first.wraps[0].wrap, device.secretKey, first.keyCheck), fails, 'rollback');
  assert.equal(ring.currentEpoch, 2);
});

test('the saved anchor protects a fresh session', async () => {
  const { device, first, ring } = await ringAtEpochOne();
  const saved = ring.anchor!;
  const second = await planRotation({ ring: community, previous: first, recipients: [device.publicKey] });
  const third = await planRotation({ ring: community, previous: second, recipients: [device.publicKey] });
  const fails = failsWith('not-continuous');

  // New session, nothing in memory but the anchor (two public values).
  const forged = await forgedEpoch(device, 2);
  await assert.rejects(new KeyRing(community, saved).acceptWrap(forged.wrap, device.secretKey, forged.keyCheck, [forged.link]), fails);

  // The real chain, two epochs on, is accepted and fills in every epoch on the way.
  const fresh = new KeyRing(community, saved);
  assert.equal(await fresh.acceptWrap(third.wraps[0].wrap, device.secretKey, third.keyCheck, [third.link!, second.link!]), 3);
  assert.deepEqual(fresh.epochs, [1, 2, 3]);
  assert.equal(fresh.anchor!.epoch, 3);

  // Links in the wrong order, or too few, are refused.
  await assert.rejects(new KeyRing(community, saved).acceptWrap(third.wraps[0].wrap, device.secretKey, third.keyCheck, [second.link!, third.link!]), fails);
  await assert.rejects(new KeyRing(community, saved).acceptWrap(third.wraps[0].wrap, device.secretKey, third.keyCheck, [third.link!]), fails);

  // With an anchor at epoch 3, the old epoch 1 state is refused.
  await assert.rejects(new KeyRing(community, fresh.anchor!).acceptWrap(first.wraps[0].wrap, device.secretKey, first.keyCheck), fails);

  // The same epoch as the anchor is fine: it is how every session starts when nothing changed.
  const again = new KeyRing(community, fresh.anchor!);
  assert.equal(await again.acceptWrap(third.wraps[0].wrap, device.secretKey, third.keyCheck), 3);
});

test('a removed member who still knows an old secret cannot be told apart by this check alone', async () => {
  // Stated as a test so nobody reads more into the continuity check than it gives:
  // someone who knew epoch 1 can build a valid-looking epoch 2. They can't write
  // it to the contract once removed; that is the contract's job, not this module's.
  const { device, first, ring } = await ringAtEpochOne();
  const byFormerMember = await planRotation({ ring: community, previous: first, recipients: [device.publicKey] });
  assert.equal(await ring.acceptWrap(byFormerMember.wraps[0].wrap, device.secretKey, byFormerMember.keyCheck, [byFormerMember.link!]), 2);
});

test('add takes only the next epoch, and never replaces a secret', async () => {
  const { first, ring } = await ringAtEpochOne();
  assert.throws(() => ring.add(5, newEpochSecret()), failsWith('not-continuous'));
  assert.throws(() => ring.add(1, newEpochSecret()), failsWith('not-continuous'));
  ring.add(1, first.secret); // the same secret again is harmless
  ring.add(2, newEpochSecret());
  assert.equal(ring.currentEpoch, 2);
});

test('clear wipes the secrets and keeps the anchor', async () => {
  const { ring } = await ringAtEpochOne();
  assert.equal(ring.has(1), true);
  ring.clear();
  assert.equal(ring.has(1), false);
  assert.equal(ring.currentEpoch, undefined);
  assert.equal(ring.anchor!.epoch, 1);
  assert.throws(() => ring.encryptText(post(address('a1')), 'x'), failsWith('unknown-epoch'));
});

test('a link cannot be accepted without the secret of its own epoch', async () => {
  const device = await generateDeviceKey();
  const first = await planRotation({ ring: community, recipients: [device.publicKey] });
  const second = await planRotation({ ring: community, previous: first, recipients: [device.publicKey] });
  const ring = new KeyRing(community, null);
  ring.add(1, first.secret);
  assert.throws(() => ring.acceptLink(second.link!, first.keyCheck), failsWith('unknown-epoch'));
});

test('a history link with the wrong key check is refused', async () => {
  const device = await generateDeviceKey();
  const first = await planRotation({ ring: community, recipients: [device.publicKey] });
  const second = await planRotation({ ring: community, previous: first, recipients: [device.publicKey] });
  const ring = new KeyRing(community, null);
  await ring.acceptWrap(second.wraps[0].wrap, device.secretKey, second.keyCheck);
  assert.throws(() => ring.acceptLink(second.link!, second.keyCheck), failsWith('key-check-failed'));
  assert.equal(ring.acceptLink(second.link!, first.keyCheck), 1);
});

test('a held secret is never replaced, even by a link a member made', async () => {
  // A member knows the epoch 2 secret, so they can seal a link under it that
  // holds some other "epoch 1" secret, with a key check to match. A device
  // that already holds the real epoch 1 must keep it.
  const { device, first, ring } = await ringAtEpochOne();
  const second = await planRotation({ ring: community, previous: first, recipients: [device.publicKey] });
  await ring.acceptWrap(second.wraps[0].wrap, device.secretKey, second.keyCheck, [second.link!]);
  const other = newEpochSecret();
  const badLink = sealEpochLink({ ring: community, epoch: 2, secret: second.secret, previousSecret: other });
  const badCheck = epochKeyCheck({ ring: community, epoch: 1, secret: other });
  assert.throws(() => ring.acceptLink(badLink, badCheck), failsWith('not-continuous'));
  assert.equal(hex(ring.secretOf(1)), hex(first.secret));
});

test('a first key taken on trust can be wrong, and starting again is the only way out', async () => {
  // The limit, stated as a test. A server lies to a brand-new device...
  const device = await generateDeviceKey();
  const real = await planRotation({ ring: community, recipients: [device.publicKey] });
  const fake = await forgedEpoch(device, 1);
  const ring = new KeyRing(community, null);
  await ring.acceptWrap(fake.wrap, device.secretKey, fake.keyCheck);
  // ...and from then on the real ring is what gets refused.
  await assert.rejects(ring.acceptWrap(real.wraps[0].wrap, device.secretKey, real.keyCheck), failsWith('not-continuous'));
  // The visible symptom: nothing anyone else wrote can be read.
  const others = new KeyRing(community, null);
  others.add(1, real.secret);
  const envelope = others.encryptText(post(address('b2')), 'hello from a real member');
  assert.throws(() => ring.decryptText(post(address('b2')), envelope), failsWith('decrypt-failed'));
  // Starting again without an anchor accepts the real ring.
  const restarted = new KeyRing(community, null);
  await restarted.acceptWrap(real.wraps[0].wrap, device.secretKey, real.keyCheck);
  assert.equal(restarted.decryptText(post(address('b2')), envelope), 'hello from a real member');
});
