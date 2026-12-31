import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createDecipheriv, createECDH, createHash, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collapseFor, deriveKeys, newMessage, seal, slotFor, unseal } from '../../src/services/push/seal.ts';
import { init, networkOf, serve } from './relay.mjs';
import { dropOldest } from './webpush.mjs';

const APP = 'https://app.example.org';
const DAY = 24 * 60 * 60;
const ISSUE = ['https://node.example.org', `0x${'1a'.repeat(20)}`, `0x${'2b'.repeat(32)}`];
const RELAY = fileURLToPath(new URL('./relay.mjs', import.meta.url));
const random = (length) => randomBytes(length).toString('base64url');

/** A browser's side of a subscription: its own keys, and the opening of a push message. */
function browser(origin) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  const sub = { endpoint: `${origin}/push/${random(12)}`, p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
  return {
    sub,
    reg: random(16),
    secret: randomBytes(32),
    open(body) {
      const salt = body.subarray(0, 16);
      assert.equal(body.readUInt32BE(16), 4096);
      const sender = body.subarray(21, 21 + body[20]);
      const data = body.subarray(21 + body[20]);
      const info = Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), sender]);
      const ikm = Buffer.from(hkdfSync('sha256', ecdh.computeSecret(sender), auth, info, 32));
      const derive = (use, length) => Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from(`Content-Encoding: ${use}\0`), length));
      const decipher = createDecipheriv('aes-128-gcm', derive('aes128gcm', 16), derive('nonce', 12));
      decipher.setAuthTag(data.subarray(-16));
      const plain = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]);
      assert.equal(plain.at(-1), 2);
      return JSON.parse(plain.subarray(0, -1));
    },
  };
}

/** A push service on this machine. `answers` holds what to say next, per path; otherwise 201. */
async function pushService(t) {
  const got = [];
  const answers = new Map();
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    got.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    const next = answers.get(req.url)?.shift() ?? { status: 201 };
    res.writeHead(next.status, next.headers ?? {});
    res.end('an answer that is never read');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const of = (device) => got.filter((r) => `${origin}${r.path}` === device.sub.endpoint);
  const answer = (device, ...list) => answers.set(new URL(device.sub.endpoint).pathname, list);
  return { origin, got, of, answer };
}

/** A new relay folder; `first` runs before it is removed. */
async function folder(t, testHosts, first = async () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'relay-'));
  t.after(async () => {
    await first();
    await rm(dir, { recursive: true, force: true });
  });
  await init(join(dir, 'r'));
  await writeFile(join(dir, 'r', 'relay.json'), JSON.stringify({ port: 0, origins: [APP], subject: 'https://relay.example.org', testHosts }));
  return join(dir, 'r');
}

/** Requests to a relay, each from an address of its own unless one is given. */
function client(port) {
  let n = 0;
  let fixed;
  const call = async (method, path, value, headers = {}) => {
    n += 1;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { 'x-forwarded-for': fixed ?? `10.0.${n >> 8}.${n & 255}`, ...(value === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: value === undefined ? undefined : typeof value === 'string' ? value : JSON.stringify(value),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };
  const secretHash = (device) => createHash('sha256').update(device.secret).digest('base64url');
  return {
    call,
    /** From here on every request comes from this address. */
    from: (address) => { fixed = address; },
    register: (keys, device, more = {}) => call('PUT', '/v1/reg', { mailbox: keys.mailbox, reg: device.reg, secretHash: secretHash(device), sub: device.sub, ...more }),
    unregister: (keys, device, secret = device.secret) => call('DELETE', '/v1/reg', { mailbox: keys.mailbox, reg: device.reg, secret: secret.toString('base64url') }),
    async send(keys, more = {}) {
      const out = await call('POST', '/v1/send', { mailbox: keys.mailbox, sealed: await seal(keys, newMessage(1, 1000)), collapse: await collapseFor(keys, random(8)), gap: 0, ...more });
      assert.equal(out.status, 200, JSON.stringify(out.body));
      return out;
    },
  };
}

async function setup(t, { limits } = {}) {
  const service = await pushService(t);
  let relay;
  const dir = await folder(t, [service.origin], () => relay?.stop());
  const time = { ahead: 0 };
  const clock = () => Date.now() + time.ahead * 1000;
  t.mock.method(console, 'warn', () => {});
  let api;
  const start = async () => {
    relay = await serve(dir, { clock, limits: { retryMs: 20, ...limits } });
    api = client(relay.port);
  };
  await start();
  return {
    service,
    dir,
    time,
    now: () => Math.floor(clock() / 1000),
    get relay() { return relay; },
    get api() { return api; },
    device: () => browser(service.origin),
    keys: (name = 'pass') => deriveKeys(name, `0x${'ab'.repeat(32)}`),
    async restart() {
      await relay.stop();
      await start();
    },
    /** Lets time pass, does what is due and waits until it is sent. */
    async after(secondsAhead = 0) {
      time.ahead += secondsAhead;
      relay.tick();
      await relay.idle();
    },
  };
}

test('a sealed message reaches every device, signed with the relay\'s key, and opens', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const devices = [run.device(), run.device()];
  for (const device of devices) {
    const { status, body } = await run.api.register(keys, device);
    assert.equal(status, 200);
    assert.equal(body.exp % DAY, 0);
    assert.ok(body.exp >= run.now() + 60 * DAY && body.exp < run.now() + 61 * DAY);
  }
  const { body: info } = await run.api.call('GET', '/v1/info');
  assert.equal(info.v, 1);
  const msg = newMessage(3, run.now(), { i: ISSUE, e: run.now() + DAY });
  const collapse = await collapseFor(keys, `open|${ISSUE[2]}`);
  await run.api.send(keys, { sealed: await seal(keys, msg), collapse, ttl: 5 });
  await run.after();
  assert.equal(run.service.got.length, 2);
  const point = Buffer.from(info.vapid, 'base64url');
  const vapid = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }, format: 'jwk' });
  for (const device of devices) {
    const [request] = run.service.of(device);
    const data = device.open(request.body);
    assert.deepEqual(Object.keys(data), ['m', 's']);
    assert.equal(data.m, keys.mailbox);
    assert.deepEqual(await unseal(keys, data.s), msg);
    assert.equal(request.headers['content-encoding'], 'aes128gcm');
    assert.equal(request.headers.ttl, '60');
    assert.equal(request.headers.urgency, 'normal');
    // Fits the header, and is neither what the sender gave nor what another device's service sees.
    assert.match(request.headers.topic, /^[A-Za-z0-9_-]{32}$/);
    assert.notEqual(request.headers.topic, collapse);
    const [, head, claims, signature, key] = request.headers.authorization.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
    assert.equal(key, info.vapid);
    assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, run.service.origin);
    assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: vapid, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  }
});

test('a device has topics of its own: the same for a replacement, telling nothing across devices or mailboxes', async (t) => {
  const run = await setup(t);
  const [a, b] = [await run.keys('a'), await run.keys('b')];
  const [one, two] = [run.device(), run.device()];
  for (const device of [one, two]) await run.api.register(a, device);
  await run.api.register(b, one);
  const send = async (keys, scope) => {
    await run.api.send(keys, { collapse: await collapseFor(keys, scope) });
    await run.after();
  };
  await send(a, 'new');
  await send(a, 'new');
  await send(a, 'open|1');
  await send(b, 'new');
  const topics = (device) => run.service.of(device).map((r) => r.headers.topic);
  const [first, again, other, elsewhere] = topics(one);
  assert.equal(first, again);
  assert.equal(new Set([first, other, elsewhere]).size, 3);
  assert.equal(topics(two)[0], topics(two)[1]);
  assert.ok(topics(two).every((topic) => !topics(one).includes(topic)));
});

test('the sender\'s own registration is left out', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const [me, other] = [run.device(), run.device()];
  await run.api.register(keys, me);
  await run.api.register(keys, other);
  await run.api.send(keys, { except: me.reg });
  await run.after();
  assert.equal(run.service.of(me).length, 0);
  assert.equal(run.service.of(other).length, 1);
});

test('the same collapse id within its gap is sent once', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const device = run.device();
  await run.api.register(keys, device);
  const collapse = await collapseFor(keys, 'new');
  const send = async () => {
    await run.api.send(keys, { collapse, gap: undefined });
    await run.after();
    return run.service.got.length;
  };
  assert.equal(await send(), 1);
  assert.equal(await send(), 1);
  run.time.ahead += 1801;
  assert.equal(await send(), 2);
});

test('a mailbox sends twelve messages a day', async (t) => {
  const run = await setup(t, { limits: { perDevice: 8, sendsPerDay: 3 } });
  const keys = await run.keys();
  await run.api.register(keys, run.device());
  for (let i = 0; i < 5; i += 1) await run.api.send(keys);
  await run.after();
  assert.equal(run.service.got.length, 3);
  await run.after(DAY);
  await run.api.send(keys);
  await run.after();
  assert.equal(run.service.got.length, 4);
});

test('a device gets eight notices a day over all mailboxes, two of them kept for scheduled ones', async (t) => {
  const run = await setup(t);
  const [a, b] = [await run.keys('a'), await run.keys('b')];
  const device = run.device();
  await run.api.register(a, device);
  await run.api.register(b, device);
  for (let i = 0; i < 6; i += 1) await run.api.send(i % 2 ? a : b);
  await run.api.send(a);
  await run.after();
  assert.equal(run.service.got.length, 6);
  for (let code = 1; code <= 3; code += 1) await run.api.send(a, { at: run.now() + 100, slot: await slotFor(a, ISSUE[2], code) });
  await run.after(101);
  assert.equal(run.service.got.length, 8);
  await run.after(DAY);
  await run.api.send(a);
  await run.after();
  assert.equal(run.service.got.length, 9);
});

test('a scheduled message waits, is replaced by the same slot and can be cancelled', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const device = run.device();
  await run.api.register(keys, device);
  const slot = await slotFor(keys, ISSUE[2], 4);
  const other = await slotFor(keys, ISSUE[2], 5);
  const first = newMessage(4, run.now() + 1000);
  const second = newMessage(4, run.now() + 2000);
  await run.api.send(keys, { slot, at: first.t, sealed: await seal(keys, first) });
  await run.api.send(keys, { slot, at: second.t, sealed: await seal(keys, second) });
  await run.api.send(keys, { slot: other, at: second.t });
  assert.equal((await run.api.call('DELETE', '/v1/slot', { mailbox: keys.mailbox, slot: other })).status, 204);
  await run.after(1500);
  assert.equal(run.service.got.length, 0);
  await run.after(600);
  assert.equal(run.service.got.length, 1);
  assert.deepEqual(await unseal(keys, device.open(run.service.got[0].body).s), second);
});

test('a replacement for a time the relay does not take still removes the message it replaces', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  await run.api.register(keys, run.device());
  for (const at of [run.now() + 40 * DAY, run.now() - 120]) {
    await run.api.send(keys, { slot: 'closed', at: run.now() + 1000 });
    await run.api.send(keys, { slot: 'closed', at });
  }
  await run.after(1001);
  assert.equal(run.service.got.length, 0);
});

test('scheduling for now does not get round the daily limit', async (t) => {
  const run = await setup(t, { limits: { scheduledPerDay: 3 } });
  const keys = await run.keys();
  await run.api.register(keys, run.device());
  for (let i = 0; i < 6; i += 1) await run.api.send(keys, { slot: `s${i}`, at: run.now() + 10 });
  await run.after(11);
  assert.equal(run.service.got.length, 3);
});

test('one address can add only so many registrations and scheduled messages a day', async (t) => {
  const run = await setup(t, { limits: { newRegsPerAddress: 2, newSlotsPerAddress: 2 } });
  run.api.from('10.9.9.9');
  const [a, b] = [await run.keys('a'), await run.keys('b')];
  await run.api.register(a, run.device());
  await run.api.register(b, run.device());
  assert.equal((await run.api.register(a, run.device())).status, 409);
  for (const slot of ['one', 'two', 'three']) await run.api.send(a, { slot, at: run.now() + 10 });
  await run.after(11);
  assert.equal(run.service.got.length, 2);
  await run.after(DAY);
  assert.equal((await run.api.register(a, run.device())).status, 200);
});

test('a time in the past or beyond the horizon is ignored, and a mailbox holds only so many slots', async (t) => {
  const run = await setup(t, { limits: { slotsPerMailbox: 2 } });
  const keys = await run.keys();
  await run.api.register(keys, run.device());
  await run.api.send(keys, { slot: 'past', at: run.now() - 120 });
  await run.api.send(keys, { slot: 'far', at: run.now() + 36 * DAY });
  for (const slot of ['one', 'two', 'three']) await run.api.send(keys, { slot, at: run.now() + 100 });
  await run.after(101);
  assert.equal(run.service.got.length, 2);
  await run.after(40 * DAY);
  assert.equal(run.service.got.length, 2);
});

test('scheduled messages survive a restart; one more than two hours late is dropped', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const device = run.device();
  await run.api.register(keys, device);
  await run.api.send(keys, { slot: 'kept', at: run.now() + 3 * 3600 });
  await run.api.send(keys, { slot: 'late', at: run.now() + 100 });
  await run.restart();
  await run.relay.idle();
  assert.equal(run.service.got.length, 0);
  run.time.ahead += 3 * 3600 + 60; // "late" is now almost three hours late, "kept" a minute
  await run.restart();
  await run.relay.idle();
  assert.equal(run.service.got.length, 1);
  await run.after();
  assert.equal(run.service.got.length, 1);
});

test('a push service that says gone removes the registration', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const [gone, missing, stays] = [run.device(), run.device(), run.device()];
  for (const device of [gone, missing, stays]) await run.api.register(keys, device);
  run.service.answer(gone, { status: 410 });
  run.service.answer(missing, { status: 404 });
  for (let i = 0; i < 2; i += 1) {
    await run.api.send(keys);
    await run.after();
  }
  assert.equal(run.service.of(gone).length, 1);
  assert.equal(run.service.of(missing).length, 1);
  assert.equal(run.service.of(stays).length, 2);
});

test('a busy or failing push service is tried once more, then the message is dropped', async (t) => {
  const run = await setup(t, { limits: { retryMaxMs: 40 } });
  const keys = await run.keys();
  const [busy, failing, refused] = [run.device(), run.device(), run.device()];
  for (const device of [busy, failing, refused]) await run.api.register(keys, device);
  run.service.answer(busy, { status: 429, headers: { 'retry-after': '3600' } });
  run.service.answer(failing, { status: 500 }, { status: 503 });
  run.service.answer(refused, { status: 400 });
  await run.api.send(keys);
  await run.after();
  assert.equal(run.service.of(busy).length, 2);
  assert.equal(run.service.of(failing).length, 2);
  assert.equal(run.service.of(refused).length, 1);
});

test('health says so when the push services refuse the relay\'s key', async (t) => {
  const run = await setup(t);
  const errors = t.mock.method(console, 'error', () => {});
  const keys = await run.keys();
  const devices = [run.device(), run.device(), run.device()];
  for (const device of devices) await run.api.register(keys, device);
  const before = await run.api.call('GET', '/health');
  assert.deepEqual([before.status, before.body.ok, before.body.version], [200, true, '1']);
  assert.deepEqual(Object.keys(before.body), ['ok', 'version', 'started']);
  for (const device of devices) run.service.answer(device, { status: 403 });
  await run.api.send(keys);
  await run.after();
  assert.equal((await run.api.call('GET', '/health')).body.ok, false);
  assert.ok(errors.mock.calls.every((c) => !String(c.arguments[0]).includes('/push/')));
  await run.api.send(keys);
  await run.after();
  assert.equal((await run.api.call('GET', '/health')).body.ok, true);
  // Accepted lately: a refusal is a stranger's device made for another key, not this relay's.
  for (const device of devices) run.service.answer(device, { status: 403 });
  await run.api.send(keys);
  await run.after();
  assert.equal((await run.api.call('GET', '/health')).body.ok, true);
});

test('counts kept in memory stop growing', () => {
  const map = new Map([['a', 1], ['b', 2], ['c', 3]]);
  dropOldest(map, 2);
  assert.deepEqual([...map.keys()], ['b', 'c']);
});

test('a registration runs out after sixty days unless renewed', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const [left, renewed] = [run.device(), run.device()];
  await run.api.register(keys, left);
  await run.api.register(keys, renewed);
  run.time.ahead += 30 * DAY;
  await run.api.register(keys, renewed);
  await run.after(32 * DAY);
  await run.api.send(keys);
  await run.after();
  assert.equal(run.service.of(left).length, 0);
  assert.equal(run.service.of(renewed).length, 1);
  await run.relay.stop();
  assert.ok(!(await readFile(join(run.dir, 'state.json'), 'utf8')).includes(left.reg));
});

test('only the device that made a registration changes or removes it; an endpoint stands once; a mailbox fills up', async (t) => {
  const run = await setup(t, { limits: { perMailbox: 2 } });
  const keys = await run.keys();
  const [mine, second, third] = [run.device(), run.device(), run.device()];
  assert.equal((await run.api.register(keys, mine)).status, 200);
  assert.equal((await run.api.register(keys, { ...mine, secret: randomBytes(32) })).status, 403);
  assert.equal((await run.api.unregister(keys, mine, randomBytes(32))).status, 403);
  // The same browser with a new registration: the older one goes.
  const again = { ...second, sub: mine.sub };
  assert.equal((await run.api.register(keys, again)).status, 200);
  assert.equal((await run.api.register(keys, third)).status, 200);
  assert.equal((await run.api.register(keys, run.device())).status, 409);
  assert.equal((await run.api.register(keys, third)).status, 200);
  await run.api.send(keys);
  await run.after();
  assert.equal(run.service.got.length, 2);
  assert.equal((await run.api.unregister(keys, again)).status, 204);
  assert.equal((await run.api.unregister(keys, again)).status, 204);
  assert.equal((await run.api.unregister(keys, run.device())).status, 204);
  await run.api.send(keys);
  await run.after();
  assert.equal(run.service.got.length, 3);
});

test('refuses other hosts, other shapes, large bodies and other sites', async (t) => {
  const run = await setup(t);
  const keys = await run.keys();
  const device = run.device();
  const port = new URL(run.service.origin).port;
  for (const endpoint of [
    'https://example.org/push', `http://localhost:${port}/push`, `http://user@127.0.0.1:${port}/push`, 'http://127.0.0.1:1/push',
    'https://fcm.googleapis.com:8443/a', 'https://fcm.googleapis.com./a', 'https://evilpush.apple.com/a', 'http://fcm.googleapis.com/a',
  ]) assert.equal((await run.api.register(keys, { ...device, sub: { ...device.sub, endpoint } })).status, 400, endpoint);
  for (const more of [{ mailbox: 'short' }, { reg: 'x' }, { secretHash: 'x' }, { sub: null }]) assert.equal((await run.api.register(keys, device, more)).status, 400);
  const sealed = await seal(keys, newMessage(1, 1000));
  const good = { mailbox: keys.mailbox, sealed, collapse: 'c' };
  for (const bad of [
    { sealed: sealed.slice(4) }, { sealed: 'free text' }, { collapse: 'a'.repeat(33) }, { collapse: undefined }, { except: 'x' },
    { at: run.now() }, { at: 'soon', slot: 's' }, { gap: 'x' }, { mailbox: 5 },
  ]) assert.equal((await run.api.call('POST', '/v1/send', { ...good, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await run.api.call('POST', '/v1/send', 'not json')).status, 400);
  assert.equal((await run.api.call('POST', '/v1/send', good)).status, 200);
  assert.equal((await run.api.call('POST', '/v1/send', { ...good, more: 'a'.repeat(4096) })).status, 413);
  assert.equal((await run.api.call('GET', '/v1/nothing')).status, 404);

  const unlisted = await run.api.call('GET', '/v1/info', undefined, { origin: 'https://other.example.org' });
  assert.equal(unlisted.status, 403);
  assert.equal(unlisted.headers.get('access-control-allow-origin'), null);
  assert.equal(unlisted.headers.get('vary'), 'Origin');
  assert.equal((await run.api.call('POST', '/v1/send', good, { origin: 'null' })).status, 403);
  const preflight = await run.api.call('OPTIONS', '/v1/reg', undefined, { origin: APP });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), APP);
  assert.match(preflight.headers.get('access-control-allow-methods'), /PUT.*DELETE/);
  assert.equal(preflight.headers.get('access-control-allow-headers'), 'content-type');
  const listed = await run.api.call('GET', '/v1/info', undefined, { origin: APP });
  assert.equal(listed.headers.get('access-control-allow-origin'), APP);
});

test('sixty requests a minute from one address, by what the proxy added last', async (t) => {
  const run = await setup(t);
  const from = (address) => run.api.call('GET', '/v1/info', undefined, { 'x-forwarded-for': address });
  // Well inside one minute of the relay's clock.
  run.time.ahead += 61 - (run.now() % 60);
  for (let i = 0; i < 60; i += 1) assert.equal((await from(`198.51.100.${i}, 192.0.2.1`)).status, 200);
  assert.equal((await from('192.0.2.1')).status, 429);
  assert.equal((await from('192.0.2.2')).status, 200);
  run.time.ahead += 60;
  assert.equal((await from('192.0.2.1')).status, 200);
});

test('on a socket file: any program here may connect, and the address is what the proxy added', async (t) => {
  const dir = await folder(t, []);
  const socket = join(dir, 'relay.sock');
  await writeFile(join(dir, 'relay.json'), JSON.stringify({ socket, origins: [APP], subject: 'https://relay.example.org' }));
  // What a crash leaves behind must not stop the next start.
  await writeFile(socket, '');
  const relay = await serve(dir, { limits: { perIpPerMinute: 2 } });
  t.after(() => relay.stop());
  assert.equal(relay.where, socket);
  assert.equal((await stat(socket)).mode & 0o777, 0o666);
  const from = (address) => new Promise((resolve, reject) => {
    request({ socketPath: socket, path: '/v1/info', headers: { 'x-forwarded-for': address } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject).end();
  });
  assert.deepEqual([await from('192.0.2.1'), await from('192.0.2.1'), await from('192.0.2.1'), await from('192.0.2.2')], [200, 200, 429, 200]);
});

test('one IPv6 network counts as one sender', () => {
  const same = ['2001:db8:1:2::1', '2001:0DB8:0001:0002:ffff:1:2:3', '2001:db8:1:2:0:0:0:9'];
  assert.deepEqual(same.map(networkOf), Array(3).fill('2001:db8:1:0'));
  assert.equal(networkOf('2001:db8:1:ff::1'), '2001:db8:1:0');
  assert.equal(networkOf('2001:db8:1:1ff::1'), '2001:db8:1:100');
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(networkOf('::1'), '0:0:0:0');
  assert.equal(networkOf('2001::1:2:3:4:5'), '2001:0:0:0');
  assert.equal(networkOf('::2:3:4:5:6:7'), '0:0:2:0');
  assert.equal(networkOf('::zz:%'), '0:0:0:0');
  assert.equal(networkOf('::ffff:192.0.2.7'), '192.0.2.7');
  assert.equal(networkOf('192.0.2.7'), '192.0.2.7');
});

test('will not start without its settings', async (t) => {
  const dir = await folder(t, []);
  const write = (more) => writeFile(join(dir, 'relay.json'), JSON.stringify({ port: 0, origins: [APP], subject: 'mailto:relay@example.org', ...more }));
  for (const more of [{ origins: [] }, { origins: ['*'] }, { origins: [`${APP}/path`] }, { subject: '' }, { subject: 'relay@example.org' }, { testHosts: ['https://example.org'] }, { socket: 'relay.sock' }, { socket: '/etc/passwd' }]) {
    await write(more);
    await assert.rejects(serve(dir), JSON.stringify(more));
  }
  await assert.rejects(init(dir), /EEXIST/);
  assert.equal((await stat(join(dir, 'vapid.key'))).mode & 0o777, 0o600);
});

test('as a program: writes nothing per request, and keeps no sealed text once sent', async (t) => {
  const service = await pushService(t);
  let child;
  const dir = await folder(t, [service.origin], async () => child?.kill('SIGKILL'));
  const settings = JSON.parse(await readFile(join(dir, 'relay.json'), 'utf8'));
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await writeFile(join(dir, 'relay.json'), JSON.stringify({ ...settings, port }));
  child = spawn(process.execPath, [RELAY, 'serve', dir]);
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (err += d));
  while (!out.includes('\n')) await once(child.stdout, 'data');
  const api = client(port);
  const keys = await deriveKeys('pass', 'community');
  const device = browser(service.origin);
  assert.equal((await api.register(keys, device)).status, 200);
  const now = await seal(keys, newMessage(1, 1000));
  const soon = await seal(keys, newMessage(5, 1000));
  const later = await seal(keys, newMessage(4, 1000));
  await api.send(keys, { sealed: now });
  await api.send(keys, { sealed: soon, slot: 'soon', at: Math.floor(Date.now() / 1000) });
  await api.send(keys, { sealed: later, slot: 'later', at: Math.floor(Date.now() / 1000) + 3600 });
  await api.call('POST', '/v1/send', 'nonsense');
  await api.call('GET', '/v1/info', undefined, { origin: 'https://other.example.org' });
  while (service.got.length < 2) await new Promise((resolve) => setTimeout(resolve, 20));
  child.kill('SIGTERM');
  const [code] = await once(child, 'exit');
  assert.equal(code, 0);
  assert.equal(out, `push relay on 127.0.0.1:${port}\n`);
  assert.match(err, /^this relay also sends to .*take testHosts out of relay\.json\n$/);
  const state = await readFile(join(dir, 'state.json'), 'utf8');
  assert.ok(!state.includes(now) && !state.includes(soon));
  assert.ok(state.includes(later) && state.includes(device.reg));
  assert.ok(!state.includes(device.secret.toString('base64url')));
  assert.equal((await stat(join(dir, 'state.json'))).mode & 0o777, 0o600);
});
