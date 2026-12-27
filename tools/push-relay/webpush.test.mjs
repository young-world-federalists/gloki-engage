import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { checkEndpoint, checkSubscription, encryptPush, newVapidKey, vapidPublicKey, vapidSigner } from './webpush.mjs';

const bytes = (text) => Buffer.from(text, 'base64url');

// RFC 8291, the example of section 5 with the values of appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  senderPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  senderPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

test('encrypts the example of RFC 8291 to the byte', () => {
  const body = encryptPush(RFC.plaintext, RFC, { salt: bytes(RFC.salt), senderKey: bytes(RFC.senderPrivate) });
  // The header of section 2.1 of RFC 8188: salt, record size 4096, key id length, key id (the sender's public key).
  const header = Buffer.concat([bytes(RFC.salt), Buffer.from([0, 0, 16, 0, 65]), bytes(RFC.senderPublic)]);
  assert.equal(body.toString('base64url'), Buffer.concat([header, bytes(RFC.ciphertext)]).toString('base64url'));
});

test('uses a fresh salt and sender key each time', () => {
  const a = encryptPush('x', RFC);
  const b = encryptPush('x', RFC);
  assert.notDeepEqual(a.subarray(0, 16), b.subarray(0, 16));
  assert.notDeepEqual(a.subarray(21, 86), b.subarray(21, 86));
});

test('signs for one push service, and keeps the token for an hour', () => {
  const jwk = newVapidKey();
  let at = 1_800_000_000_000;
  const authorize = vapidSigner(jwk, 'https://relay.example.org', () => at);
  const header = authorize('https://fcm.googleapis.com/fcm/send/abc');
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, vapidPublicKey(jwk));
  const [head, claims, signature] = token.split('.');
  assert.deepEqual(JSON.parse(bytes(head)), { typ: 'JWT', alg: 'ES256' });
  assert.deepEqual(JSON.parse(bytes(claims)), { aud: 'https://fcm.googleapis.com', exp: at / 1000 + 43200, sub: 'https://relay.example.org' });
  const publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, bytes(signature)));
  at += 59 * 60_000;
  assert.equal(authorize('https://fcm.googleapis.com/other'), header);
  assert.notEqual(authorize('https://web.push.apple.com/x'), header);
  at += 2 * 60_000;
  assert.notEqual(authorize('https://fcm.googleapis.com/other'), header);
});

test('sends to the push services of browsers and nowhere else', () => {
  for (const good of [
    'https://fcm.googleapis.com/fcm/send/a', 'https://jmt17.google.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a',
    'https://eu.push.services.mozilla.com/a', 'https://web.push.apple.com/a', 'https://db5p.notify.windows.com/w/?token=a', 'https://fcm.googleapis.com:443/a',
  ]) assert.ok(checkEndpoint(good), good);
  for (const bad of [
    'http://fcm.googleapis.com/a', 'https://user@fcm.googleapis.com/a', 'https://user:word@web.push.apple.com/a', 'https://fcm.googleapis.com:8443/a',
    'https://fcm.googleapis.com./a', 'https://web.push.apple.com./a', 'https://evilpush.apple.com/a', 'https://push.apple.com/a', 'https://xfcm.googleapis.com/a',
    'https://fcm.googleapis.com.example.org/a', 'https://example.org/https://fcm.googleapis.com/', 'https://fcm.googleapis.com@example.org/a',
    'https://example.org\\@fcm.googleapis.com/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://localhost/a', 'http://127.0.0.1:9/a',
    'ftp://fcm.googleapis.com/a', ' https://fcm.googleapis.com/a', 'https://fcm.googleapis.com/a b', `https://fcm.googleapis.com/${'a'.repeat(1024)}`, '', 7, undefined,
  ]) assert.equal(checkEndpoint(bad), null, String(bad));
  assert.ok(checkEndpoint('http://127.0.0.1:9/a', ['http://127.0.0.1:9']));
  assert.equal(checkEndpoint('http://127.0.0.1:10/a', ['http://127.0.0.1:9']), null);
});

test('takes only a key on the curve and a 16 byte secret', () => {
  const sub = { endpoint: 'https://fcm.googleapis.com/a', p256dh: RFC.p256dh, auth: RFC.auth };
  assert.ok(checkSubscription(sub));
  const off = bytes(RFC.p256dh);
  off[64] ^= 1;
  for (const bad of [{ p256dh: off.toString('base64url') }, { p256dh: RFC.p256dh.slice(0, -2) }, { p256dh: `${RFC.p256dh}=` }, { auth: 'short' }, { auth: undefined }]) {
    assert.equal(checkSubscription({ ...sub, ...bad }), null, JSON.stringify(bad));
  }
  assert.equal(checkSubscription(undefined), null);
});
