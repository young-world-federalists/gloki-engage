// Sending: who gets a message, how many a device gets a day, and the requests
// to the push services. Everything counted here stays in memory.
import { randomBytes, randomInt } from 'node:crypto';
import { dropOldest, encryptPush, keyedHash } from './webpush.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const OWN_KEY_REFUSALS = 3; // refusals in a row before /health says the key is refused
const ACCEPTED_MS = 60 * 60 * 1000; // unless a push was accepted this recently

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function makeDelivery({ store, limits, authorize, clock }) {
  const countKey = randomBytes(32);
  const devices = new Map(); // keyed hash of the endpoint -> [{ at, scheduled }]
  const queue = [];
  const retries = new Set();
  let active = 0;
  let refused = 0;
  let accepted = -Infinity;
  let saidRefused = false;
  let waiting = [];
  let stopped = false;

  /** Anyone can register a device made for another key, which is refused too: not while others are accepted. */
  const keyRefused = () => refused >= OWN_KEY_REFUSALS && clock() - accepted > ACCEPTED_MS;

  const recent = (list) => list.filter((entry) => clock() - entry.at < DAY_MS);

  /**
   * Whether this device may get one more notice today, and if so counts it.
   * Messages sent at once leave `reserved` of the day's notices free, so that a
   * busy day cannot use up the room a closing reminder needs.
   */
  function take(endpoint, scheduled) {
    const id = keyedHash(countKey, endpoint);
    const list = recent(devices.get(id) ?? []);
    const full = list.length >= limits.perDevice || (!scheduled && list.filter((e) => !e.scheduled).length >= limits.perDevice - limits.reserved);
    if (!full) list.push({ at: clock(), scheduled });
    devices.set(id, list);
    dropOldest(devices, limits.maxCounts);
    return !full;
  }

  function settle() {
    if (active > 0 || queue.length > 0 || retries.size > 0) return;
    for (const done of waiting) done();
    waiting = [];
  }

  /** The registration a job is for, unless it has been turned off, replaced or has run out since. */
  function current(job) {
    const device = store.box(job.mailbox)?.regs.get(job.reg);
    return device && device.endpoint === job.endpoint && device.exp * 1000 > clock() ? device : null;
  }

  async function push(job) {
    const device = current(job);
    if (!device) return;
    let status = 0; // 0: no answer
    let after = 0;
    try {
      const res = await fetch(device.endpoint, {
        method: 'POST',
        headers: {
          authorization: authorize(device.endpoint),
          'content-encoding': 'aes128gcm',
          'content-type': 'application/octet-stream',
          ttl: String(job.ttl),
          urgency: 'normal',
          topic: job.topic,
        },
        body: encryptPush(job.payload, device),
        redirect: 'error',
        signal: AbortSignal.timeout(limits.timeoutMs),
      });
      status = res.status;
      const header = res.headers.get('retry-after') ?? '';
      after = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - clock() || 0;
      // The answer's body is never read: it may repeat the endpoint.
      await res.body?.cancel();
    } catch {
      // no answer: tried once more below
    }
    if (status === 401 || status === 403) {
      refused += 1;
      if (keyRefused() && !saidRefused) console.error(`the push services refuse this relay's key (${status})`);
      saidRefused = keyRefused();
    } else if (status !== 0) refused = 0;
    if (status >= 200 && status < 300) accepted = clock();
    if ((status === 404 || status === 410) && current(job)) {
      store.box(job.mailbox).regs.delete(job.reg);
      store.save();
      return;
    }
    if ((status === 0 || status === 429 || status >= 500) && !job.retried && !stopped) {
      const wait = Math.min(after > 0 ? after : limits.retryMs, limits.retryMaxMs);
      const timer = setTimeout(() => {
        retries.delete(timer);
        queue.push({ ...job, retried: true });
        pump();
      }, wait);
      retries.add(timer);
    }
  }

  function pump() {
    while (active < limits.concurrency && queue.length > 0) {
      const job = queue.shift();
      active += 1;
      push(job)
        .catch((err) => console.error(`a push failed (${err?.code ?? err?.name})`))
        .finally(() => {
          active -= 1;
          pump();
          settle();
        });
    }
  }

  return {
    /** Queues one sealed message for every device of a mailbox that may still get one. */
    deliver(mailbox, { sealed, collapse, ttl }, { except, scheduled = false } = {}) {
      const box = store.box(mailbox);
      if (!box) return;
      const payload = JSON.stringify({ m: mailbox, s: sealed });
      for (const [reg, device] of shuffled(box.regs)) {
        if (reg === except || device.exp * 1000 <= clock() || queue.length >= limits.maxQueue) continue;
        // A topic of the device's own, made with a key its push service never gets. The same one for every
        // device would show the push services which devices share a mailbox.
        const topic = keyedHash(device.auth, collapse).slice(0, 32);
        if (take(device.endpoint, scheduled)) queue.push({ mailbox, reg, endpoint: device.endpoint, payload, ttl, topic });
      }
      pump();
    },
    /** Drops counters that are a day old. */
    prune() {
      for (const [id, list] of devices) {
        const left = recent(list);
        if (left.length === 0) devices.delete(id);
        else devices.set(id, left);
      }
    },
    keyRefused,
    /** Resolves when nothing is queued, being sent or waiting for its second try (for tests). */
    idle: () => new Promise((resolve) => {
      waiting.push(resolve);
      settle();
    }),
    /** Gives up on second tries and waits for what is queued and on its way. */
    async stop() {
      stopped = true;
      for (const timer of retries) clearTimeout(timer);
      retries.clear();
      await this.idle();
    },
  };
}
