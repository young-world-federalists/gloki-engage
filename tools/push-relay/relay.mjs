// The push relay. Not audited.
//
// A small program that lets a member's app tell the other members of a
// members-only community that something happened, without the members seeing
// each other's push subscriptions. It does three jobs:
//
//   1. It keeps mailboxes. A device that turns notifications on registers its
//      push subscription in the mailbox of each of its members-only
//      communities, for 60 days.
//   2. It passes messages on. A member's app sends one sealed message for a
//      mailbox; the relay encrypts it for each device (RFC 8291) and hands it
//      to the push service of that device's browser.
//   3. It waits. A message may be scheduled for later, such as the reminder
//      before a vote closes.
//
// It can't read a message: the keys come from the community's reader pass,
// which never reaches it. It keeps no log of requests. README.md in this folder
// says what it can see and how to run it.
//
//   node tools/push-relay/relay.mjs init  <dir>
//   node tools/push-relay/relay.mjs serve <dir>
//   node tools/push-relay/relay.mjs check <dir>
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { makeDelivery } from './delivery.mjs';
import { openStore } from './store.mjs';
import { b64u, bytesOf, checkSubscription, dropOldest, keyedHash, newVapidKey, vapidPublicKey, vapidSigner } from './webpush.mjs';

const VERSION = '1';
const DAY_S = 24 * 60 * 60;
const SEALED_BYTES = 508;

/** The numbers of the design. A test may lower them, never raise them. */
export const LIMITS = {
  regDays: 60,
  perMailbox: 400, // devices in one mailbox
  sendsPerDay: 12, // messages sent at once, per mailbox
  scheduledPerDay: 12, // scheduled messages that go out, per mailbox
  newRegsPerAddress: 200, // a day; many phones can share one address
  newSlotsPerAddress: 100, // a day
  perDevice: 8, // notices per device and day, over all mailboxes
  reserved: 2, // of those, kept for scheduled messages
  gap: 1800,
  gapMax: 86400,
  ttl: 86400,
  ttlMin: 60,
  ttlMax: 86400,
  horizonDays: 35,
  slotsPerMailbox: 40,
  lateMax: 2 * 60 * 60, // a scheduled message later than this is dropped
  // Over all mailboxes: anyone can make up a mailbox and fill it. Full, both have to fit in the
  // memory shared-machine.conf allows while the state is written, or the relay is killed over and over.
  maxRegs: 5_000,
  maxSlots: 2_500,
  maxCounts: 20_000, // of each kind of count kept in memory; past it the oldest go
  maxQueue: 20_000,
  bodyBytes: 4096,
  perIpPerMinute: 60,
  concurrency: 10,
  timeoutMs: 10_000,
  retryMs: 30_000,
  retryMaxMs: 10 * 60_000,
  tickMs: 10_000,
};

// ─── The relay's files ───────────────────────────────────────────────────────
// relay.json: settings, nothing secret. vapid.key: the key the push services
// know this relay by, readable by the owner only and never printed.
// state.json: what store.mjs keeps.

const DEFAULT_PORT = 8095;

export async function init(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const jwk = newVapidKey();
  await writeFile(join(dir, 'vapid.key'), JSON.stringify(jwk) + '\n', { flag: 'wx', mode: 0o600 });
  const settings = { port: DEFAULT_PORT, origins: [], subject: '', testHosts: [] };
  await writeFile(join(dir, 'relay.json'), JSON.stringify(settings, null, 2) + '\n', { flag: 'wx' });
  return vapidPublicKey(jwk);
}

const originOf = (value) => {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && url.origin === String(value).replace(/\/$/, '') ? url.origin : null;
  } catch {
    return null;
  }
};

const isSubject = (value) => {
  if (typeof value !== 'string') return false;
  if (/^mailto:[^\s@]+@[^\s@]+$/.test(value)) return true;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Reads and checks the settings and the key. Throws with what is wrong, in words. */
export async function load(dir) {
  const settings = JSON.parse(await readFile(join(dir, 'relay.json'), 'utf8'));
  const { port = DEFAULT_PORT, socket, origins, subject, testHosts = [] } = settings;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('relay.json: port is not a port number');
  if (socket !== undefined && (typeof socket !== 'string' || !isAbsolute(socket) || !socket.endsWith('.sock'))) throw new Error('relay.json: socket must be a full path that ends in .sock');
  if (!Array.isArray(origins) || origins.length === 0 || !origins.every(originOf)) {
    throw new Error('relay.json: origins must list the addresses of the app, such as "https://app.example.org"');
  }
  if (!isSubject(subject)) throw new Error('relay.json: subject must be an https address or a mailto: role address, so a push service can reach whoever runs this relay');
  if (!Array.isArray(testHosts) || !testHosts.every((h) => /^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(h))) {
    throw new Error('relay.json: testHosts may only hold http://127.0.0.1:<port>');
  }
  const keyFile = join(dir, 'vapid.key');
  if ((await stat(keyFile)).mode & 0o077) throw new Error('vapid.key can be read by others: chmod 600 it');
  const jwk = JSON.parse(await readFile(keyFile, 'utf8'));
  return { port, socket, origins: origins.map(originOf), subject, testHosts, jwk };
}

// ─── Requests ────────────────────────────────────────────────────────────────

const fail = (status, message) => Object.assign(new Error(message), { status });
const bad = () => fail(400, 'not a request this relay understands');

const isMailbox = (value) => bytesOf(value, 32) !== null;
const isReg = (value) => bytesOf(value, 16) !== null;
// Slot and collapse ids: at most 32 base64url characters.
const isId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(value);

const clamp = (value, least, most, otherwise) => {
  if (value === undefined) return otherwise;
  if (!Number.isFinite(value)) throw bad();
  return Math.min(most, Math.max(least, Math.floor(value)));
};

async function body(req, most) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > most) throw fail(413, 'too large');
    chunks.push(chunk);
  }
  let read;
  try {
    read = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw bad();
  }
  if (!read || typeof read !== 'object') throw bad();
  return read;
}

const isLoopback = (address) => address === '::1' || /^(::ffff:)?127\./.test(address ?? '');

/**
 * What one sender is counted by. A home or a server is handed a whole IPv6 network, so its first
 * 56 bits count as one; an IPv4 address counts by itself.
 */
export function networkOf(address) {
  const plain = address.toLowerCase().replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (!plain.includes(':')) return plain;
  const [head, tail] = plain.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(':').length + (tail.includes('.') ? 1 : 0) : 0;
    while (groups.length + rest < 8) groups.push('0');
  }
  const [a, b, c, d] = groups.map((group) => parseInt(group, 16) || 0);
  return [a, b, c, d & 0xff00].map((group) => group.toString(16)).join(':');
}

/**
 * Who a request comes from. Behind the proxy on this machine, the last address the proxy added.
 * A socket file has no address of its own: only programs on this machine can reach it.
 */
function addressOf(req) {
  const socket = req.socket.remoteAddress ?? '';
  const forwarded = socket === '' || isLoopback(socket) ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() : '';
  return forwarded || socket;
}

// ─── Serving ─────────────────────────────────────────────────────────────────

/**
 * Runs a relay. Returns its server and a function that stops it. `limits`
 * lowers the numbers above and `clock` moves time, both for tests.
 */
export async function serve(dir, { port, limits: lowered = {}, clock = Date.now } = {}) {
  const settings = await load(dir);
  const limits = Object.fromEntries(Object.entries(LIMITS).map(([name, most]) => [name, Math.min(most, lowered[name] ?? most)]));
  if (settings.testHosts.length > 0) console.warn(`this relay also sends to ${settings.testHosts.join(', ')}: for tests only, take testHosts out of relay.json`);
  const store = await openStore(dir);
  const delivery = makeDelivery({ store, limits, clock, authorize: vapidSigner(settings.jwk, settings.subject, clock) });
  const vapid = vapidPublicKey(settings.jwk);
  const seconds = () => Math.floor(clock() / 1000);
  const started = seconds();

  const total = (part) => [...store.mailboxes.values()].reduce((sum, box) => sum + box[part].size, 0);

  // ── Counts of sends, in memory ──
  const sends = new Map(); // mailbox -> times of the messages sent at once
  const reminded = new Map(); // mailbox -> times of the scheduled ones
  const quiet = new Map(); // "mailbox collapse" -> until when the same message again is dropped

  // ── Registrations ──
  function register({ mailbox, reg, secretHash, sub }, from) {
    const device = checkSubscription(sub, settings.testHosts);
    if (!isMailbox(mailbox) || !isReg(reg) || !bytesOf(secretHash, 32) || !device) throw bad();
    // The mailbox is made only once the registration is taken: a refused one leaves nothing behind.
    const box = store.box(mailbox) ?? { regs: new Map() };
    for (const [id, known] of box.regs) if (known.exp <= seconds()) box.regs.delete(id);
    const own = box.regs.get(reg);
    if (own && own.secretHash !== secretHash) throw fail(403, 'that registration belongs to another device');
    // One endpoint once per mailbox.
    const older = [...box.regs].filter(([id, known]) => id !== reg && known.endpoint === device.endpoint).map(([id]) => id);
    if (!own && older.length === 0 && total('regs') >= limits.maxRegs) sayFull();
    if (!own && older.length === 0 && (box.regs.size >= limits.perMailbox || total('regs') >= limits.maxRegs || !mayAdd(from, 'reg', limits.newRegsPerAddress))) throw fail(409, 'full');
    for (const id of older) box.regs.delete(id);
    // The end of the day, so the file does not say when somebody registered.
    const exp = Math.ceil((seconds() + limits.regDays * DAY_S) / DAY_S) * DAY_S;
    store.box(mailbox, true).regs.set(reg, { secretHash, ...device, exp });
    store.save();
    return { exp };
  }

  function unregister({ mailbox, reg, secret }) {
    const bytes = bytesOf(secret, 32);
    if (!isMailbox(mailbox) || !isReg(reg) || !bytes) throw bad();
    const box = store.box(mailbox);
    const known = box?.regs.get(reg);
    if (!known) return;
    const hash = b64u(createHash('sha256').update(bytes).digest());
    if (hash.length !== known.secretHash.length || !timingSafeEqual(Buffer.from(hash), Buffer.from(known.secretHash))) throw fail(403, 'wrong secret');
    box.regs.delete(reg);
    store.save();
  }

  /** Said in the log once an hour at most, with nothing about who: whoever runs the relay should know. */
  let saidFull = -Infinity;
  function sayFull() {
    if (clock() - saidFull < 60 * 60 * 1000) return;
    saidFull = clock();
    console.error(`the relay is full (${total('regs')} registrations, ${total('slots')} scheduled messages)`);
  }

  // ── Messages ──
  const recent = (list) => (list ?? []).filter((then) => clock() - then < DAY_S * 1000);

  function send({ mailbox, sealed, except, collapse, gap, ttl, at, slot }, from) {
    if (!isMailbox(mailbox) || !bytesOf(sealed, SEALED_BYTES) || !isId(collapse)) throw bad();
    if (except !== undefined && !isReg(except)) throw bad();
    const message = { sealed, collapse, ttl: clamp(ttl, limits.ttlMin, limits.ttlMax, limits.ttl) };
    const wait = clamp(gap, 0, limits.gapMax, limits.gap);
    if (at !== undefined) return schedule(mailbox, slot, at, message, from);
    const t = clock();
    const key = `${mailbox} ${collapse}`;
    if (t < (quiet.get(key) ?? 0)) return;
    const today = recent(sends.get(mailbox));
    if (today.length >= limits.sendsPerDay) return;
    // A mailbox nobody is in is not counted: made-up ones must not fill the memory.
    if (!store.box(mailbox)) return;
    sends.set(mailbox, [...today, t]);
    if (wait > 0) quiet.set(key, t + wait * 1000);
    dropOldest(sends, limits.maxCounts);
    dropOldest(quiet, limits.maxCounts);
    delivery.deliver(mailbox, message, { except });
  }

  function schedule(mailbox, slot, at, message, from) {
    if (!isId(slot) || !Number.isSafeInteger(at)) throw bad();
    // Too old or too far ahead: not kept, and the sender is not told. The one it was to replace goes
    // too: its time is wrong now.
    if (at < seconds() - 60 || at > seconds() + limits.horizonDays * DAY_S) return cancel({ mailbox, slot });
    const slots = store.box(mailbox)?.slots;
    if (!slots?.has(slot) && total('slots') >= limits.maxSlots) sayFull();
    if (!slots?.has(slot) && ((slots?.size ?? 0) >= limits.slotsPerMailbox || total('slots') >= limits.maxSlots || !mayAdd(from, 'slot', limits.newSlotsPerAddress))) return;
    store.box(mailbox, true).slots.set(slot, { ...message, at });
    store.save();
    if (at <= seconds()) setImmediate(tick);
  }

  function cancel({ mailbox, slot }) {
    if (!isMailbox(mailbox) || !isId(slot)) throw bad();
    if (store.box(mailbox)?.slots.delete(slot)) store.save();
  }

  // ── What happens by itself ──
  // A periodic look, not a timer per message: a timer cannot wait 35 days.
  let stopped = false;
  function tick() {
    if (stopped) return;
    const t = seconds();
    let changed = false;
    for (const [mailbox, box] of store.mailboxes) {
      for (const [reg, device] of box.regs) {
        if (device.exp > t) continue;
        box.regs.delete(reg);
        changed = true;
      }
      for (const [slot, item] of box.slots) {
        if (item.at > t) continue;
        box.slots.delete(slot);
        changed = true;
        // Counted when they go out: a member could else schedule for "now" to get round the daily limit.
        const today = recent(reminded.get(mailbox));
        if (t - item.at >= limits.lateMax || today.length >= limits.scheduledPerDay) continue;
        reminded.set(mailbox, [...today, clock()]);
        dropOldest(reminded, limits.maxCounts);
        delivery.deliver(mailbox, item, { scheduled: true });
      }
    }
    // Also when nothing changed but the last write failed: it is tried again.
    if (changed || !store.writable()) store.save();
    for (const [key, until] of quiet) if (clock() >= until) quiet.delete(key);
    for (const counts of [sends, reminded]) for (const [mailbox, list] of counts) if (recent(list).length === 0) counts.delete(mailbox);
    delivery.prune();
  }

  // ── Requests per address, one minute at a time ──
  const addressKey = randomBytes(32);
  let minute = 0;
  let asked = new Map();
  function tooMany(id) {
    const now = Math.floor(clock() / 60_000);
    if (now !== minute) {
      minute = now;
      asked = new Map();
    }
    const count = (asked.get(id) ?? 0) + 1;
    asked.set(id, count);
    return count > limits.perIpPerMinute;
  }

  // New registrations and new scheduled messages per address, one day at a time: one address must
  // not be able to use up the room for everybody.
  let day = 0;
  let added = new Map();
  function mayAdd(from, what, most) {
    const now = Math.floor(clock() / (DAY_S * 1000));
    if (now !== day) {
      day = now;
      added = new Map();
    }
    const id = `${what} ${from}`;
    const count = added.get(id) ?? 0;
    if (count >= most) return false;
    added.set(id, count + 1);
    return true;
  }

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const listed = settings.origins.includes(origin);
    const cors = { vary: 'Origin', ...(listed ? { 'access-control-allow-origin': origin } : {}) };
    const answer = (status, value, extra = {}) => {
      res.writeHead(status, { ...(value ? { 'content-type': 'application/json' } : {}), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors, ...extra });
      res.end(value ? JSON.stringify(value) : undefined);
    };
    try {
      if (origin !== undefined && !listed) return answer(403, { ok: false, message: 'this relay does not serve that site' });
      if (req.method === 'OPTIONS') {
        return answer(204, null, { 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' });
      }
      const route = `${req.method} ${String(req.url).split('?')[0]}`;
      if (route === 'GET /health') {
        const ok = store.writable() && !delivery.keyRefused();
        return answer(ok ? 200 : 503, { ok, version: VERSION, started });
      }
      const from = keyedHash(addressKey, networkOf(addressOf(req)));
      if (tooMany(from)) return answer(429, { ok: false, message: 'too many requests; try again in a minute' });
      if (route === 'GET /v1/info') return answer(200, { v: 1, vapid });
      const read = () => body(req, limits.bodyBytes);
      if (route === 'PUT /v1/reg') return answer(200, register(await read(), from));
      if (route === 'DELETE /v1/reg') {
        unregister(await read());
        return answer(204);
      }
      if (route === 'POST /v1/send') {
        send(await read(), from);
        return answer(200, { ok: true });
      }
      if (route === 'DELETE /v1/slot') {
        cancel(await read());
        return answer(204);
      }
      return answer(404, { ok: false, message: 'not found' });
    } catch (err) {
      // Only the kind of failure: a message could carry what was sent.
      if (!err.status) console.error(`a request failed (${err.code ?? err.name})`);
      return answer(err.status ?? 500, { ok: false, message: err.status ? err.message : 'the relay failed' }, err.status === 413 ? { connection: 'close' } : {});
    }
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  // A socket file instead of a port lets the system close this machine's own ports to the relay
  // (shared-machine.conf). One left by a crash is in the way, and is not a running relay: systemd runs one.
  if (settings.socket) {
    await rm(settings.socket, { force: true });
    await new Promise((resolve, reject) => server.once('error', reject).listen(settings.socket, resolve));
    await chmod(settings.socket, 0o666); // the proxy runs as another user, as it could use a port
  } else {
    await new Promise((resolve, reject) => server.once('error', reject).listen(port ?? settings.port, '127.0.0.1', resolve));
  }

  const ticker = setInterval(tick, limits.tickMs);
  tick(); // what came due while the relay was down

  return {
    server,
    port: settings.socket ? null : server.address().port,
    where: settings.socket ?? `127.0.0.1:${server.address().port}`,
    vapid,
    tick,
    idle: delivery.idle,
    stop: async () => {
      stopped = true;
      clearInterval(ticker);
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
      // Saved first: sending what is queued may take longer than the system waits.
      await store.flush();
      await delivery.stop();
      await store.flush();
    },
  };
}

// ─── Command line ────────────────────────────────────────────────────────────

if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  const [command, dir] = process.argv.slice(2);
  try {
    if (command === 'init' && dir) {
      const key = await init(dir);
      console.log(`public key, for VITE_PUSH_RELAY_KEY: ${key}`);
      console.log('now set origins and subject in relay.json, then run check');
    } else if (command === 'serve' && dir) {
      const relay = await serve(dir);
      console.log(`push relay on ${relay.where}`);
      const stop = () => void relay.stop().then(() => process.exit(0));
      process.once('SIGTERM', stop);
      process.once('SIGINT', stop);
    } else if (command === 'check' && dir) {
      const settings = await load(dir);
      console.log(`settings are fine; ${settings.socket ? `socket ${settings.socket}` : `port ${settings.port}`}, sites ${settings.origins.join(', ')}, contact ${settings.subject}`);
      console.log(`public key, for VITE_PUSH_RELAY_KEY: ${vapidPublicKey(settings.jwk)}`);
      if (settings.testHosts.length > 0) console.log(`warning: testHosts is set (${settings.testHosts.join(', ')})`);
    } else {
      console.error('usage: relay.mjs init <dir> | serve <dir> | check <dir>');
      process.exit(2);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
