import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceKeyId, devicePublicKeyOf, generateDeviceKey, parseDevicePublicKey, parseDeviceSecretKey } from './deviceKey.ts';
import { Kind, SUITE_GK1, encodeHeader } from './envelope.ts';
import {
  epochKeyCheck,
  newEpochSecret,
  openEpochLink,
  planRotation,
  sealEpochLink,
  unwrapEpochSecret,
  wrapEpochSecret,
} from './epoch.ts';
import { failsWith, flipped, hex, unhex } from './testSupport.ts';

const ring = unhex('33'.repeat(32));
const otherRing = unhex('34'.repeat(32));

test('a device key pair has tagged records of the documented sizes', async () => {
  const { secretKey, publicKey } = await generateDeviceKey();
  assert.equal(publicKey.length, 1222);
  assert.equal(secretKey.length, 38);
  assert.equal(hex(publicKey.subarray(0, 6)), hex(encodeHeader(Kind.DevicePublicKey, SUITE_GK1)));
  assert.equal(hex(secretKey.subarray(0, 6)), hex(encodeHeader(Kind.DeviceSecretKey, SUITE_GK1)));
  assert.equal(hex(await devicePublicKeyOf(secretKey)), hex(publicKey));
  assert.equal(deviceKeyId(publicKey).length, 32);
  assert.equal(parseDevicePublicKey(publicKey).suite, SUITE_GK1);
  assert.equal(parseDeviceSecretKey(secretKey).key.length, 32);
});

test('two devices never share a key', async () => {
  const a = await generateDeviceKey();
  const b = await generateDeviceKey();
  assert.notEqual(hex(a.publicKey), hex(b.publicKey));
  assert.notEqual(hex(deviceKeyId(a.publicKey)), hex(deviceKeyId(b.publicKey)));
});

test('a secret key is refused where a public key is expected, and the reverse', async () => {
  const { secretKey, publicKey } = await generateDeviceKey();
  const secret = newEpochSecret();
  await assert.rejects(wrapEpochSecret({ ring, epoch: 1, secret, recipient: secretKey }), failsWith('wrong-kind'));
  const wrap = await wrapEpochSecret({ ring, epoch: 1, secret, recipient: publicKey });
  const keyCheck = epochKeyCheck({ ring, epoch: 1, secret });
  await assert.rejects(unwrapEpochSecret({ ring, wrap, deviceSecretKey: publicKey, keyCheck }), failsWith('wrong-kind'));
  assert.throws(() => parseDevicePublicKey(publicKey.subarray(0, 1221)), failsWith('malformed'));
  assert.throws(() => deviceKeyId(secretKey), failsWith('wrong-kind'));
});

test('a wrap opens on the device it was made for, and only there', async () => {
  const device = await generateDeviceKey();
  const stranger = await generateDeviceKey();
  const secret = newEpochSecret();
  const keyCheck = epochKeyCheck({ ring, epoch: 4, secret });
  const wrap = await wrapEpochSecret({ ring, epoch: 4, secret, recipient: device.publicKey });
  assert.equal(wrap.length, 1178);
  const opened = await unwrapEpochSecret({ ring, wrap, deviceSecretKey: device.secretKey, keyCheck });
  assert.deepEqual({ epoch: opened.epoch, secret: hex(opened.secret) }, { epoch: 4, secret: hex(secret) });
  await assert.rejects(unwrapEpochSecret({ ring, wrap, deviceSecretKey: stranger.secretKey, keyCheck }), failsWith('decrypt-failed'));
});

test('a wrap is bound to its key ring and its epoch', async () => {
  const device = await generateDeviceKey();
  const secret = newEpochSecret();
  const wrap = await wrapEpochSecret({ ring, epoch: 4, secret, recipient: device.publicKey });
  const keyCheck = epochKeyCheck({ ring, epoch: 4, secret });
  await assert.rejects(unwrapEpochSecret({ ring: otherRing, wrap, deviceSecretKey: device.secretKey, keyCheck }), failsWith('decrypt-failed'));
  const relabelled = wrap.slice();
  relabelled[9] = 5;
  await assert.rejects(unwrapEpochSecret({ ring, wrap: relabelled, deviceSecretKey: device.secretKey, keyCheck }), failsWith('decrypt-failed'));
});

test('a changed or cut wrap is refused', async () => {
  const device = await generateDeviceKey();
  const secret = newEpochSecret();
  const keyCheck = epochKeyCheck({ ring, epoch: 1, secret });
  const wrap = await wrapEpochSecret({ ring, epoch: 1, secret, recipient: device.publicKey });
  for (const index of [6, 10, 500, 1129, 1130, 1177]) {
    await assert.rejects(unwrapEpochSecret({ ring, wrap: flipped(wrap, index), deviceSecretKey: device.secretKey, keyCheck }), failsWith('decrypt-failed'), `byte ${index}`);
  }
  await assert.rejects(unwrapEpochSecret({ ring, wrap: wrap.subarray(0, 1177), deviceSecretKey: device.secretKey, keyCheck }), failsWith('malformed'));
});

test('a wrap anyone could have forged is caught by the key check', async () => {
  // HPKE base mode has no sender: anyone can seal any 32 bytes to a public key.
  const device = await generateDeviceKey();
  const real = newEpochSecret();
  const forged = await wrapEpochSecret({ ring, epoch: 7, secret: newEpochSecret(), recipient: device.publicKey });
  await assert.rejects(
    unwrapEpochSecret({ ring, wrap: forged, deviceSecretKey: device.secretKey, keyCheck: epochKeyCheck({ ring, epoch: 7, secret: real }) }),
    failsWith('key-check-failed'),
  );
  // The key check is not optional, even for a caller who bypasses the types.
  await assert.rejects(
    unwrapEpochSecret({ ring, wrap: forged, deviceSecretKey: device.secretKey } as unknown as Parameters<typeof unwrapEpochSecret>[0]),
    failsWith('invalid-argument'),
  );
});

test('the key check catches a wrap that holds the wrong secret', async () => {
  const device = await generateDeviceKey();
  const real = newEpochSecret();
  const keyCheck = epochKeyCheck({ ring, epoch: 2, secret: real });
  const badWrap = await wrapEpochSecret({ ring, epoch: 2, secret: newEpochSecret(), recipient: device.publicKey });
  await assert.rejects(unwrapEpochSecret({ ring, wrap: badWrap, deviceSecretKey: device.secretKey, keyCheck }), failsWith('key-check-failed'));
});

test('the key check depends on the secret, the ring and the epoch, and reveals none of them', () => {
  const secret = newEpochSecret();
  const check = hex(epochKeyCheck({ ring, epoch: 1, secret }));
  assert.equal(check.length, 64);
  assert.equal(check, hex(epochKeyCheck({ ring, epoch: 1, secret })), 'deterministic');
  assert.notEqual(check, hex(epochKeyCheck({ ring, epoch: 2, secret })));
  assert.notEqual(check, hex(epochKeyCheck({ ring: otherRing, epoch: 1, secret })));
  assert.notEqual(check, hex(epochKeyCheck({ ring, epoch: 1, secret: newEpochSecret() })));
  assert.notEqual(check, hex(secret));
});

test('an epoch link gives the previous secret to a holder of the next one', () => {
  const first = newEpochSecret();
  const second = newEpochSecret();
  const link = sealEpochLink({ ring, epoch: 2, secret: second, previousSecret: first });
  assert.equal(link.length, 122);
  const opened = openEpochLink({ ring, link, secret: second, keyCheck: epochKeyCheck({ ring, epoch: 1, secret: first }) });
  assert.deepEqual({ epoch: opened.epoch, secret: hex(opened.secret) }, { epoch: 1, secret: hex(first) });
  const keyCheck = epochKeyCheck({ ring, epoch: 1, secret: first });
  assert.throws(() => openEpochLink({ ring, link, secret: first, keyCheck }), failsWith('decrypt-failed'), 'the older secret cannot open it');
  assert.throws(() => openEpochLink({ ring: otherRing, link, secret: second, keyCheck }), failsWith('decrypt-failed'), 'another ring');
  assert.throws(
    () => openEpochLink({ ring, link, secret: second, keyCheck: epochKeyCheck({ ring, epoch: 1, secret: second }) }),
    failsWith('key-check-failed'),
  );
  assert.throws(() => sealEpochLink({ ring, epoch: 1, secret: second, previousSecret: first }), failsWith('invalid-argument'));
});

test('planRotation starts a ring and moves it on', async () => {
  const devices = await Promise.all([generateDeviceKey(), generateDeviceKey(), generateDeviceKey()]);
  const recipients = devices.map((d) => d.publicKey);

  const start = await planRotation({ ring, recipients });
  assert.equal(start.epoch, 1);
  assert.equal(start.link, undefined);
  assert.equal(start.wraps.length, 3);
  assert.equal(hex(start.keyCheck), hex(epochKeyCheck({ ring, epoch: 1, secret: start.secret })));
  for (const [i, { deviceKeyId: id, wrap }] of start.wraps.entries()) {
    assert.equal(hex(id), hex(deviceKeyId(recipients[i])));
    const opened = await unwrapEpochSecret({ ring, wrap, deviceSecretKey: devices[i].secretKey, keyCheck: start.keyCheck });
    assert.equal(hex(opened.secret), hex(start.secret));
  }

  // The third device is removed: rotate to the other two.
  const next = await planRotation({ ring, previous: start, recipients: recipients.slice(0, 2) });
  assert.equal(next.epoch, 2);
  assert.notEqual(hex(next.secret), hex(start.secret));
  assert.equal(next.wraps.length, 2);
  assert.equal(hex(openEpochLink({ ring, link: next.link!, secret: next.secret, keyCheck: start.keyCheck }).secret), hex(start.secret));
  for (const { wrap } of next.wraps) {
    await assert.rejects(unwrapEpochSecret({ ring, wrap, deviceSecretKey: devices[2].secretKey, keyCheck: next.keyCheck }), failsWith('decrypt-failed'), 'the removed device');
  }
});

test('planRotation refuses an empty or duplicated recipient list', async () => {
  const device = await generateDeviceKey();
  await assert.rejects(planRotation({ ring, recipients: [] }), failsWith('invalid-argument'));
  await assert.rejects(planRotation({ ring, recipients: [device.publicKey, device.publicKey] }), failsWith('invalid-argument'));
});
