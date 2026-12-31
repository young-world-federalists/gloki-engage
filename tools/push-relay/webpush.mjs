// Web Push on node:crypto alone: the encryption of a push message (RFC 8291
// with the aes128gcm coding of RFC 8188), the relay's own key and signature
// towards the push services (VAPID, RFC 8292), and the checks on what a
// device hands in as its subscription.
import { createCipheriv, createECDH, createHmac, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';

const RECORD_SIZE = 4096;
const MAX_ENDPOINT = 1024;
// The push services of the browsers people use. Anything else is refused, so
// that nobody can make the relay send requests to an address of their choice.
const HOSTS = ['fcm.googleapis.com', 'jmt17.google.com', 'updates.push.services.mozilla.com'];
const HOST_SUFFIXES = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

export const b64u = (bytes) => Buffer.from(bytes).toString('base64url');

/** The bytes of a base64url string of exactly that many bytes, or null. */
export function bytesOf(text, length) {
  if (typeof text !== 'string' || text.length !== Math.ceil((length * 4) / 3) || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  return Buffer.from(text, 'base64url');
}

/**
 * The endpoint in one spelling, or null when the relay will not send there.
 * `testHosts` are plain http origins on this machine, for tests only.
 */
export function checkEndpoint(endpoint, testHosts = []) {
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT || !/^https?:\/\/[!-~]+$/.test(endpoint)) return null;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.username || url.password || url.href.length > MAX_ENDPOINT) return null;
  if (testHosts.includes(url.origin)) return url.href;
  if (url.protocol !== 'https:' || url.port !== '') return null;
  const host = url.hostname;
  const known = HOSTS.includes(host) || HOST_SUFFIXES.some((suffix) => host.length > suffix.length && host.endsWith(suffix));
  return known ? url.href : null;
}

/** A subscription the relay can encrypt for and send to, or null. */
export function checkSubscription(sub, testHosts) {
  const endpoint = checkEndpoint(sub?.endpoint, testHosts);
  const key = bytesOf(sub?.p256dh, 65);
  if (!endpoint || !key || key[0] !== 4 || !bytesOf(sub.auth, 16)) return null;
  try {
    const probe = createECDH('prime256v1');
    probe.generateKeys();
    probe.computeSecret(key); // throws for a point that is not on the curve
  } catch {
    return null;
  }
  return { endpoint, p256dh: sub.p256dh, auth: sub.auth };
}

/**
 * Encrypts one push message for one subscription. A fresh sender key and salt
 * are made each time; a test may give both, to compare with the RFC's example.
 */
export function encryptPush(plaintext, { p256dh, auth }, { salt = randomBytes(16), senderKey } = {}) {
  const theirs = Buffer.from(p256dh, 'base64url');
  const sender = createECDH('prime256v1');
  if (senderKey) sender.setPrivateKey(senderKey);
  else sender.generateKeys();
  const mine = sender.getPublicKey();
  const secret = sender.computeSecret(theirs);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]);
  const ikm = Buffer.from(hkdfSync('sha256', secret, Buffer.from(auth, 'base64url'), info, 32));
  const derive = (use, length) => Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from(`Content-Encoding: ${use}\0`), length));
  const cipher = createCipheriv('aes-128-gcm', derive('aes128gcm', 16), derive('nonce', 12));
  // One record only: the delimiter 2 marks it as the last.
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(plaintext), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header[20] = mine.length;
  return Buffer.concat([header, mine, body]);
}

// ─── The relay's own key ─────────────────────────────────────────────────────

/** A new VAPID key, as the JWK that goes into the key file. */
export function newVapidKey() {
  return generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
}

/** The public half, as browsers want it: 65 bytes, uncompressed, base64url. */
export const vapidPublicKey = (jwk) => b64u(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]));

const JWT_LIFE_S = 12 * 60 * 60;
const JWT_REUSE_MS = 60 * 60 * 1000;
const MOST_TOKENS = 100;

/** Makes the Authorization header for an endpoint. One token per push service, used for an hour. */
export function vapidSigner(jwk, subject, clock = Date.now) {
  const key = createPrivateKey({ key: jwk, format: 'jwk' });
  const publicKey = vapidPublicKey(jwk);
  const cache = new Map();
  const part = (value) => b64u(JSON.stringify(value));
  return (endpoint) => {
    const aud = new URL(endpoint).origin;
    const at = clock();
    let known = cache.get(aud);
    if (!known || at - known.at >= JWT_REUSE_MS || at < known.at) {
      const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud, exp: Math.floor(at / 1000) + JWT_LIFE_S, sub: subject })}`;
      const signature = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
      known = { at, header: `vapid t=${unsigned}.${b64u(signature)}, k=${publicKey}` };
      // Apple's push service may be named by any host under its own: one of each would add up.
      if (cache.size >= MOST_TOKENS) cache.clear();
      cache.set(aud, known);
    }
    return known.header;
  };
}

/** Keeps a map of counts from growing without end: a Map gives its oldest keys first. */
export function dropOldest(map, most) {
  for (const key of map.keys()) {
    if (map.size <= most) return;
    map.delete(key);
  }
}

/** A keyed hash, for counting without keeping what is counted. */
export const keyedHash = (key, value) => createHmac('sha256', key).update(value).digest('base64url');
