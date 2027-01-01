// After a sign-out, Back finds no invitation opened before it (npm run test:council).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { checkInviteEntry, isInviteAddress, keepInvitePage, noteSignOut, watchInviteEntries } from './inviteHistory.ts';

const KEY = 'ab'.repeat(32);
const JOIN = `/base/identity/join?invite=abc#k=${KEY}`;
/** The form with the invitation after the "#" too. */
const JOIN_HASH = `/base/identity/join#invite=abc&k=${KEY}`;
const ROUND = `/base/invite?i=abc#k=${KEY}`;

type State = Record<string, unknown> | null;
type Heard = { key?: string; oldValue?: string | null; newValue?: string | null; persisted?: boolean };
let kept: Map<string, string>;
/** The browser's history: what stands behind and ahead of the page is only reached by `go`. */
let entries: { url: URL; state: State }[];
let at: number;
let reloads: number;
let typed: boolean;
let hears: Record<string, ((e: Heard) => void)[]>;

const here = () => `${entries[at].url.pathname}${entries[at].url.search}${entries[at].url.hash}`;
function push(path: string, state: State = null): void {
  entries = [...entries.slice(0, at + 1), { url: new URL(path, 'https://site.test'), state }];
  at = entries.length - 1;
}
function tell(what: string, e: Heard = {}): void {
  for (const hear of hears[what] ?? []) hear(e);
}
/** Back or Forward inside one page load. */
function go(by: number): void {
  at += by;
  tell('popstate');
}
/** Another tab signs out, and this one hears of it. */
function signOutElsewhere(): void {
  const oldValue = kept.get('gloki.lastSignOut') ?? null;
  noteSignOut();
  tell('storage', { key: 'gloki.lastSignOut', oldValue, newValue: kept.get('gloki.lastSignOut') ?? null });
}
/** The page loads: only the entry on screen is read. */
function load(): void {
  hears = {};
  watchInviteEntries('/base/', () => typed);
}

beforeEach(() => {
  kept = new Map();
  entries = [];
  at = -1;
  reloads = 0;
  typed = false;
  hears = {};
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) },
    window: {
      location: {
        get pathname() { return entries[at].url.pathname; },
        get search() { return entries[at].url.search; },
        get hash() { return entries[at].url.hash; },
        reload: () => { reloads += 1; },
      },
      history: {
        get state() { return entries[at].state; },
        replaceState: (state: State, _t: string, path?: string) => { entries[at] = { url: path === undefined ? entries[at].url : new URL(path, 'https://site.test'), state }; },
      },
      addEventListener: (what: string, hear: (e: Heard) => void) => { (hears[what] ??= []).push(hear); },
    },
  });
});

test('Back after a sign-out finds no invitation and no key, whether the page is loaded again or not', () => {
  for (const [link, loadedAgain] of [[JOIN, false], [JOIN, true], [JOIN_HASH, false], [JOIN_HASH, true], [ROUND, false], [ROUND, true]] as const) {
    entries = [];
    at = -1;
    push(link);
    load();
    assert.equal(here(), link);
    push('/base/', { idx: 1 });
    noteSignOut();
    load();
    if (loadedAgain) { at -= 1; load(); } else go(-1);
    assert.equal(here(), '/base/');
    assert.equal(entries.some((e) => e.url.href.includes(KEY) || JSON.stringify(e.state ?? '').includes(KEY)), false);
  }
});

test('until someone signs out the invitation stays: after a reload, signing in, and Back', () => {
  for (const link of [JOIN, JOIN_HASH]) {
    push(link);
    load();
    load();
    assert.equal(here(), link);
    push('/base/identity/keeps', { idx: 1 });
    go(-1);
    assert.equal(here(), link);
  }
});

test('the join page moving the invitation behind the "#" leaves the entry marked', () => {
  for (const signedOut of [false, true]) {
    push(JOIN);
    load();
    // As the router replaces an address: a state of its own, the mark not in it. Then App.tsx, InviteEntryMark.
    window.history.replaceState({ usr: null, key: 'k', idx: 0 }, '', JOIN_HASH);
    assert.equal(checkInviteEntry('/base/'), false);
    assert.equal(entries[at].state?.signOut, kept.get('gloki.lastSignOut'));
    push('/base/', { idx: 1 });
    if (signedOut) noteSignOut();
    go(-1);
    assert.equal(here(), signedOut ? '/base/' : JOIN_HASH);
    load();
    assert.equal(here(), signedOut ? '/base/' : JOIN_HASH);
  }
});

test('an invitation put into the address by hand, on a join page already open, is put away too', () => {
  push('/base/identity/join');
  load();
  push(JOIN_HASH); // no load: only what stands after the "#" changed, and the browser says "popstate"
  tell('popstate');
  noteSignOut();
  load();
  assert.equal(here(), '/base/');
});

test('the same link opened again after the sign-out works, and is put away by the next one', () => {
  push(JOIN);
  load();
  noteSignOut();
  load();
  assert.equal(here(), '/base/');
  push(JOIN);
  load();
  assert.equal(here(), JOIN);
  noteSignOut();
  load();
  assert.equal(here(), '/base/');
});

test('an invitation the app opened itself is put away too, and the router keeps its place', () => {
  push('/base/welcome', { idx: 0 });
  load();
  push(JOIN, { idx: 1, key: 'k', usr: null });
  assert.equal(checkInviteEntry('/base/'), false); // App.tsx, InviteEntryMark
  assert.deepEqual({ ...entries[at].state, signOut: undefined }, { idx: 1, key: 'k', usr: null, signOut: undefined });
  push('/base/', { idx: 2 });
  noteSignOut();
  load();
  go(-1);
  assert.equal(here(), '/base/');
  assert.deepEqual(entries[at].state, { idx: 1 });
});

test('another tab signed out: a sign-in page open on an invitation starts afresh, other pages are left alone', () => {
  push(JOIN);
  load();
  tell('storage', { key: 'something' });
  assert.equal(reloads, 0);
  signOutElsewhere();
  assert.equal(here(), '/base/');
  assert.equal(reloads, 1);
  push('/base/identity/keeps');
  load();
  signOutElsewhere();
  assert.equal(reloads, 1);
});

test('a page the browser kept whole is loaded again after a sign-out, and only then', () => {
  push(JOIN);
  load();
  tell('pageshow', { persisted: true });
  assert.equal(reloads, 0);
  noteSignOut();
  tell('pageshow', { persisted: true });
  assert.equal(here(), '/base/');
  assert.equal(reloads, 1);
});

test('only the two invitation pages count', () => {
  for (const [path, search, hash] of [
    ['/identity/join', '?invite=x', ''], ['/base/identity/join/', '?demo=false&invite=', ''], ['/invite', '?i=x', ''],
    ['/identity/join', '', '#invite=x'], ['/base/identity/join/', '?demo=false', `#invite=x&k=${KEY}`], ['/identity/join', '', `#k=${KEY}&invite=x`],
  ]) assert.equal(isInviteAddress(path, search, hash), true, path + search + hash);
  for (const [path, search, hash] of [
    ['/identity/join', '', ''], ['/invite', '', ''], ['/community/0x1', '?invite=x', ''], ['/', '?i=x', ''],
    ['/identity/join', '', '#content'], ['/community/0x1', '', '#invite=x'], ['/', '', '#invite=x'],
  ]) assert.equal(isInviteAddress(path, search, hash), false, path + search + hash);
});

test('a sign-out in another tab does not reload the page under a running sign-in or over typed text', () => {
  const letGo = keepInvitePage();
  push(JOIN);
  load();
  signOutElsewhere();
  assert.deepEqual([here(), reloads], ['/base/', 0]);
  letGo();
  typed = true;
  push(JOIN);
  load();
  signOutElsewhere();
  assert.deepEqual([here(), reloads], ['/base/', 0]);
  typed = false;
  push(JOIN);
  load();
  signOutElsewhere();
  assert.deepEqual([here(), reloads], ['/base/', 1]);
});

test('with the browser\'s data cleared an invitation from before is put away, whether someone signed out or not', () => {
  for (const signedOutBefore of [false, true]) for (const signedOutAfter of [false, true]) {
    kept.clear();
    if (signedOutBefore) noteSignOut();
    push(JOIN);
    load();
    if (signedOutAfter) noteSignOut();
    kept.clear();
    load();
    assert.equal(here(), '/base/');
    // The link opened again works, and stays.
    push(JOIN);
    load();
    load();
    assert.equal(here(), JOIN);
  }
});

test('the first page another tab opens after the data was cleared is no sign-out', () => {
  push(JOIN);
  load();
  tell('storage', { key: 'gloki.lastSignOut', oldValue: null, newValue: '1' });
  assert.deepEqual([here(), reloads], [JOIN, 0]);
});

test('with the storage full a sign-out still puts the invitation away', () => {
  push(JOIN);
  load();
  Object.assign(localStorage, { setItem: () => { throw new Error('full'); } });
  noteSignOut();
  load();
  assert.equal(here(), '/base/');
});

test('what is kept is a random number: no time, no address, no key', () => {
  push(JOIN);
  load();
  const first = kept.get('gloki.lastSignOut') ?? '';
  noteSignOut();
  assert.match(first, /^\d+$/);
  assert.notEqual(kept.get('gloki.lastSignOut'), first);
  assert.equal([...kept.keys()].join(), 'gloki.lastSignOut');
});

/** The one inline script of a page that holds `words`. */
function scriptOf(file: string, words: string): string {
  const html = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  const found = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((code) => code.includes(words));
  assert.equal(found.length, 1);
  return found[0];
}

test('an address with no file of its own goes through 404.html and keeps its mark', () => {
  const redirect = scriptOf('public/404.html', 'l.replace(');
  const restore = scriptOf('index.html', 'replaceState');
  const tab = new Map<string, string>();
  const sessionStorage = { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => tab.set(k, v), removeItem: (k: string) => tab.delete(k) };
  const served = (): void => {
    const { url } = entries[at];
    const location = {
      protocol: url.protocol, hostname: url.hostname, port: url.port, pathname: url.pathname, search: url.search, hash: url.hash,
      replace: (to: string) => { entries[at] = { url: new URL(to), state: null }; },
    };
    runInNewContext(redirect, { window: { location }, history: { state: entries[at].state }, sessionStorage });
    assert.equal([...tab.values()].some((v) => v.includes(KEY) || v.includes('abc')), false);
    const to = entries[at].url;
    const history = { replaceState: (state: State, _t: null, path: string) => { entries[at] = { url: new URL(path, to), state: state && { ...state } }; } };
    runInNewContext(restore, { window: { location: { pathname: to.pathname, search: to.search, hash: to.hash }, history }, sessionStorage });
    assert.equal(tab.size, 0);
    load();
  };
  for (const link of [`/invite?i=abc#k=${KEY}`, `/identity/join?invite=abc#k=${KEY}`, `/identity/join/?invite=abc&x=1#k=${KEY}`, `/identity/join#invite=abc&k=${KEY}`, `/identity/join/?x=1#invite=abc&k=${KEY}`]) {
    push(link);
    served();
    assert.equal(here(), link);
    served();
    assert.equal(here(), link);
    noteSignOut();
    served();
    assert.equal(here(), '/base/');
    push(link);
    served();
    assert.equal(here(), link);
  }
});

test('with storage blocked nothing is thrown and the invitation still opens', () => {
  Object.assign(globalThis, { localStorage: { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } });
  push(JOIN);
  load();
  noteSignOut();
  load();
  assert.equal(here(), JOIN);
});
