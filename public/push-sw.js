/* Gloki's service worker, for push notifications only: no fetch handler and no
   caches, so it never stands between the app and its site.

   A push carries a mailbox address and a sealed message (src/services/push/seal.ts;
   keep the rules of opening the same). Names and words come from what the app
   left on this device (src/services/push/store.ts). Every push shows exactly one
   notice, whatever fails: browsers take away push from a worker that shows none. */
/* global self, indexedDB, crypto */
'use strict';

const DB = 'gloki-push';
const STORES = ['kv', 'boxes', 'issues'];
const STALE_S = 48 * 60 * 60;
const WAIT_MS = 3000;
// How long an open page has to say that it shows the address of a tapped notice.
// A window that was in the background may have been put to sleep: it gets longer to wake.
const ANSWER_MS = 1000;
const WAKE_MS = 3000;
const PLAIN_BYTES = 480;
const SEALED_BYTES = 12 + PLAIN_BYTES + 16;
// Said only when the app left no words here.
const FALLBACK = {
  en: 'Something may be waiting for you.',
  fr: 'Quelque chose vous attend peut-être.',
  sw: 'Huenda kuna kitu kinakusubiri.',
};

function bytesOf(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

const matches = (value, shape) => typeof value === 'string' && shape.test(value);

function isNodeAddress(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch {
    return false;
  }
}

async function unseal(key, mailbox, sealed) {
  const bytes = bytesOf(sealed);
  if (bytes.length !== SEALED_BYTES) throw new Error('not a sealed message');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: new TextEncoder().encode(mailbox) },
    key,
    bytes.subarray(12),
  );
  const { v, c, n, t, i, e } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
  if (v !== 1 || !Number.isInteger(c) || c < 1 || c > 5) throw new Error('unknown message');
  if (!matches(n, /^[A-Za-z0-9_-]{22}$/) || !Number.isSafeInteger(t)) throw new Error('bad message');
  if (e !== undefined && !Number.isSafeInteger(e)) throw new Error('bad closing time');
  if (i !== undefined && !(Array.isArray(i) && i.length === 3 && isNodeAddress(i[0]) && matches(i[1], /^0x[0-9a-fA-F]{40}$/) && matches(i[2], /^0x[0-9a-fA-F]{64}$/))) {
    throw new Error('bad issue address');
  }
  return { c, n, t, i, e };
}

function fallback(words, lang) {
  const said = words && words.fallback;
  return {
    title: (said && said.title) || 'Gloki',
    body: (said && said.body) || FALLBACK[lang] || FALLBACK.en,
    lang,
    tag: 'gloki-fallback',
    path: '/',
  };
}

function timeText(seconds, lang) {
  const options = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  try {
    // The app keeps "en"; the browser knows whether this reader writes 26 Dec or Dec 26.
    const own = String((self.navigator && self.navigator.language) || '');
    const locale = own.slice(0, 2).toLowerCase() === lang ? own : lang;
    return new Intl.DateTimeFormat(locale, options).format(new Date(seconds * 1000));
  } catch {
    return new Intl.DateTimeFormat('en', options).format(new Date(seconds * 1000));
  }
}

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

const fill = (text, values) => text.replace(/\{(community|title|time)\}/g, (all, name) => values[name] || '');

/**
 * The notice for a push. `store` reads this device's memory: `get(name, key)`.
 * A message that comes twice gives the same notice under the same tag, so it takes its own place.
 */
async function noticeFor(data, store, now, defaultLang) {
  let lang = defaultLang;
  let words;
  try {
    lang = (await store.get('kv', 'lang')) || defaultLang;
    words = await store.get('kv', 'words');
    const box = await store.get('boxes', data.m);
    const msg = await unseal(box.sealKey, box.mailbox, data.s);
    if (now / 1000 - msg.t > STALE_S) return fallback(words, lang);

    const path = msg.i
      ? `/initiative/${[msg.i[0], msg.i[1], box.communityId, msg.i[2]].map(encodeURIComponent).join('/')}`
      : '/';
    const said = words && words[msg.c];
    if (!said) return { ...fallback(words, lang), tag: msg.n, path };

    const showNames = (await store.get('kv', 'showNames')) === true;
    const community = showNames ? box.name : undefined;
    const issue = showNames && msg.i ? await store.get('issues', msg.i[2].toLowerCase()) : undefined;
    const values = {
      community,
      title: typeof issue === 'string' && issue.length > 120 ? `${issue.slice(0, 119)}…` : issue,
      time: msg.e === undefined ? undefined : timeText(msg.e, lang),
    };
    const lacks = (text) => ['community', 'title', 'time'].some((name) => text.includes(`{${name}}`) && !values[name]);
    let body = community ? said.namedBody : said.body;
    if (lacks(body)) body = said.body;
    if (lacks(body)) body = said.bodyNoTime || fallback(words, lang).body;
    let title = community ? said.namedTitle : said.title;
    // A phone that was off gets the reminder late: "tomorrow" may be today by now. Words left by an
    // earlier build have no "today".
    if (msg.c === 4 && msg.e !== undefined && sameDay(msg.e * 1000, now)) {
      title = (community ? said.todayNamedTitle : said.todayTitle) || title;
    }
    return {
      title: fill(title, values),
      body: fill(body, values),
      lang,
      tag: msg.n,
      path,
    };
  } catch {
    return fallback(words, lang);
  }
}

// ─── In the worker ──────────────────────────────────────────────────────────

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function openDb() {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => {
    for (const name of STORES) {
      if (!request.result.objectStoreNames.contains(name)) {
        request.result.createObjectStore(name, name === 'boxes' ? { keyPath: 'mailbox' } : undefined);
      }
    }
  };
  const db = await done(request);
  db.onversionchange = () => db.close();
  return db;
}

function deviceStore(db) {
  return {
    get: (name, key) => done(db.transaction(name).objectStore(name).get(key)),
  };
}

async function show(data) {
  const lang = String((self.navigator && self.navigator.language) || 'en').slice(0, 2);
  let timer;
  let notice;
  try {
    notice = await Promise.race([
      openDb().then((db) => noticeFor(data, deviceStore(db), Date.now(), lang)),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), WAIT_MS);
      }),
    ]);
  } catch {
    notice = null;
  }
  clearTimeout(timer);
  notice = notice || fallback(undefined, lang);
  try {
    await self.registration.showNotification(notice.title, {
      body: notice.body,
      lang: notice.lang,
      tag: notice.tag,
      icon: `${self.registration.scope}gloki-icon-192.png`,
      data: { path: notice.path },
    });
  } catch {
    await self.registration.showNotification('Gloki', { body: notice.body });
  }
}

/**
 * Gives an open page the address. True once it answers that it shows it (src/services/push/open.ts).
 * After `until` the page leaves the message alone: the address has been opened another way by then.
 */
function askPage(page, path, wait) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (shown) => {
      clearTimeout(timer);
      port1.close();
      resolve(shown);
    };
    const timer = setTimeout(() => finish(false), wait);
    port1.onmessage = () => finish(true);
    page.postMessage({ type: 'gloki-push-open', path, until: Date.now() + wait }, [port2]);
  });
}

async function openPage(path) {
  const { scope } = self.registration;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = windows.find((w) => w.url.startsWith(scope));
  if (open) {
    // As it was at the tap: focusing it makes any window visible.
    const inUse = open.visibilityState === 'visible';
    try {
      await open.focus();
      if (await askPage(open, path, inUse ? ANSWER_MS : WAKE_MS)) return;
      // Nobody listens there: the sign-in page, a page still loading, one from an earlier build, which
      // went to the address without a word, or a page too busy to answer. One the person was looking at
      // may hold text they typed, so it is left as it is, and the address gets a window of its own.
      // One in the background goes to the address itself; sign-in keeps the address.
      if (!inUse && (await open.navigate(scope + path.slice(1)))) return;
    } catch {
      // A window that cannot be focused or sent anywhere: a new one.
    }
  }
  await self.clients.openWindow(scope + path.slice(1));
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data.json() || {};
  } catch {
    // Not ours: the general notice.
  }
  event.waitUntil(show(data));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  const path = data && typeof data.path === 'string' && data.path.startsWith('/') ? data.path : '/';
  event.waitUntil(openPage(path));
});

// The browser gave the device a new address: the app registers it at its next open.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    openDb().then((db) => done(db.transaction('kv', 'readwrite').objectStore('kv').put(true, 'stale'))),
  );
});

// For the tests.
self.glokiPush = { noticeFor, unseal };
