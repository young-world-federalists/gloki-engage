// This device's switch for push notifications: turning on and off, keeping the
// registrations alive, and forgetting everything at sign-out.
//
// A device registers its browser's push subscription in the mailbox of each
// members-only community of its person, for 60 days, renewed when the app is
// opened a week or more later. Open communities are never registered.
import { pushOffered, VAPID } from './config.ts';
import { relay } from './send.ts';
import { deriveKeys } from './seal.ts';
import { all, clear, get, put, remove, type Box } from './store.ts';
import { keepWords } from './words.ts';
import { communityAccess } from '../contracts/glokiEngageCommunity.ts';
import { currentAgent } from '../ibc.ts';
import { isDemoDataMode } from '../dataMode.ts';
import { getStoredLocale, translate } from '../../i18n/index.ts';
import { currentPlace } from '../../utils/homeScreen.ts';

export type PushState = 'absent' | 'needsHomeScreen' | 'unsupported' | 'blocked' | 'off' | 'on';

const RENEW_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
/** From here on a registration is renewed on any page. */
const RENEW_ANYWHERE_S = 14 * 24 * 60 * 60;
const FORGET_WITHIN_MS = 3000;
/** A browser whose worker or push service never answers must not leave the switch turning. */
const TURN_ON_WITHIN_MS = 20_000;

/** Counted up when the device is wiped, so that work still running writes nothing afterwards. */
let generation = 0;

/** Why this page cannot have a switch at all, or null. Asks nothing and waits for nothing. */
function unavailable(): 'absent' | 'needsHomeScreen' | 'unsupported' | null {
  if (!pushOffered() || isDemoDataMode()) return 'absent';
  // An iPhone gives push to the home screen icon only.
  if (currentPlace().kind === 'iphone') return 'needsHomeScreen';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && 'indexedDB' in window;
  return supported ? null : 'unsupported';
}

const base64Url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = (length: number): string => base64Url(crypto.getRandomValues(new Uint8Array(length)));
const sameAgent = (a: unknown, b: string): boolean => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

async function worker(): Promise<ServiceWorkerRegistration> {
  const base = import.meta.env.BASE_URL;
  await navigator.serviceWorker.register(`${base}push-sw.js`, { scope: base, updateViaCache: 'none' });
  return navigator.serviceWorker.ready;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** The browser's subscription with the relay's key, made now if there is none. */
async function subscribe(): Promise<PushSubscription> {
  const { pushManager } = await worker();
  const key = bytesOf(VAPID);
  const existing = await pushManager.getSubscription();
  if (existing) {
    const held = existing.options.applicationServerKey;
    if (held && base64Url(new Uint8Array(held)) === base64Url(key)) return existing;
    await existing.unsubscribe();
  }
  try {
    return await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  } catch (err) {
    console.warn('[Push] this browser has no push service:', err);
    // Brave with Google services off, a phone without them: the screen words this.
    throw new Error('no-push-service', { cause: err });
  }
}

/** Registers one box at the relay. `full` is that mailbox's own trouble; anything else is thrown. */
async function register(box: Box, subscription: PushSubscription): Promise<'ok' | 'full'> {
  const keys = subscription.toJSON().keys ?? {};
  const secretHash = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', bytesOf(box.secret))));
  const answer = await relay('PUT', '/v1/reg', {
    mailbox: box.mailbox,
    reg: box.reg,
    secretHash,
    sub: { endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth },
  }).catch(() => null);
  if (answer?.status === 409) return 'full';
  // The relay takes only the push services it knows.
  if (answer?.status === 400) throw new Error('no-push-service');
  if (!answer?.ok) throw new Error('relay-unreachable');
  const { exp } = (await answer.json()) as { exp: number };
  box.exp = exp;
  box.at = Date.now();
  return 'ok';
}

async function unregister(box: Box): Promise<void> {
  // Best effort: an unsubscribed device's registration is deleted by the relay at its next send.
  await relay('DELETE', '/v1/reg', { mailbox: box.mailbox, reg: box.reg, secret: box.secret }).catch(() => {});
}

/** A new box for a community, or null when it is open to anyone (remembered: a community's kind never changes). */
async function newBox(communityId: string): Promise<Box | null> {
  const { membersOnly, pass } = await communityAccess(communityId);
  if (!membersOnly) {
    const open = (await get<string[]>('kv', 'open')) ?? [];
    await put('kv', [...new Set([...open, communityId])], 'open');
    return null;
  }
  const { mailbox, sealKey } = await deriveKeys(pass, communityId);
  return { mailbox, sealKey, communityId, reg: random(16), secret: random(32), exp: 0, at: 0 };
}

const keepCurrentWords = (): Promise<void> => {
  const locale = getStoredLocale();
  return keepWords((key, fallback) => translate(locale, key, fallback), locale);
};

/**
 * Unsubscribes, forgets what the device holds, then tells the relay. `all`
 * forgets the person's choices too, not only the switch.
 */
async function wipe(everything: boolean): Promise<void> {
  generation += 1;
  const boxes = await all<Box>('boxes').catch(() => [] as Box[]);
  await currentSubscription().then((s) => s?.unsubscribe()).catch(() => {});
  await Promise.all([clear('boxes'), clear('issues'), ...['on', 'agent', 'endpoint', 'stale', 'open'].map((key) => remove('kv', key))]);
  if (everything) await Promise.all([clear('kv')]);
  await Promise.all(boxes.map(unregister));
}

export async function pushState(): Promise<PushState> {
  const not = unavailable();
  if (not) return not;
  const me = currentAgent();
  let on = (await get<boolean>('kv', 'on')) === true;
  // Permission taken back, or another person signed in here: the switch was not theirs.
  if (on && (Notification.permission !== 'granted' || (me && !sameAgent(await get('kv', 'agent'), me)))) {
    await wipe(true);
    on = false;
  }
  if (Notification.permission === 'denied') return 'blocked';
  return on && (await currentSubscription()) ? 'on' : 'off';
}

/** Call inside the tap: the browser asks for permission only there. */
export async function turnOn(communityIds: string[]): Promise<PushState> {
  const not = unavailable();
  if (not) return not;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const me = currentAgent();
  if (!me) return 'off';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void wipe(false).catch(() => {});
      reject(new Error('timed-out'));
    }, TURN_ON_WITHIN_MS);
  });
  return Promise.race([setUp(communityIds, me), tooLong]).finally(() => clearTimeout(timer));
}

async function setUp(communityIds: string[], me: string): Promise<PushState> {
  if (!(await relay('GET', '/v1/info').then((r) => r.ok, () => false))) throw new Error('relay-unreachable');
  if (!sameAgent(await get('kv', 'agent'), me)) await wipe(true);
  const mine = generation;
  const subscription = await subscribe();
  const held = await all<Box>('boxes');
  let registered = 0;
  try {
    for (const communityId of communityIds) {
      // A community whose node does not answer now is registered at a later open.
      const box = held.find((b) => b.communityId === communityId) ?? (await newBox(communityId).catch(() => null));
      if (!box) continue;
      const answer = await register(box, subscription);
      if (mine !== generation) return 'off';
      if (answer !== 'ok') continue;
      await put('boxes', box);
      registered += 1;
    }
    // "On" that hears of nothing would be a lie.
    if (registered === 0) throw new Error('nothing-registered');
  } catch (err) {
    await wipe(false);
    throw err;
  }
  await keepCurrentWords().catch((err) => console.warn('[Push] the notices’ words were not kept:', err));
  if (mine !== generation) return 'off';
  await put('kv', me, 'agent');
  await put('kv', subscription.endpoint, 'endpoint');
  await remove('kv', 'stale');
  await put('kv', true, 'on');
  return 'on';
}

export async function turnOff(): Promise<void> {
  if (!pushOffered() || !('indexedDB' in globalThis)) return;
  await wipe(false);
}

/**
 * True while a renewal should wait for another visit: the person is reading an issue, where they may
 * be about to vote. The relay can share a machine with a ballot box, and its request must not stand
 * beside a ballot. The same whether or not there is a vote, or the person has voted.
 */
function readingAnIssue(held: Box[]): boolean {
  if (!/\/initiative\//.test(window.location.pathname)) return false;
  return held.every((box) => box.exp - Date.now() / 1000 > RENEW_ANYWHERE_S);
}

async function renew(communityIds: string[]): Promise<void> {
  // Not at the moment of opening: the requests would mark when this person opened the app.
  await new Promise((resolve) => setTimeout(resolve, 5000 + Math.random() * 35000));
  const me = currentAgent();
  if (unavailable() || !me || (await get<boolean>('kv', 'on')) !== true) return;
  if (!sameAgent(await get('kv', 'agent'), me) || Notification.permission !== 'granted') {
    await wipe(true);
    return;
  }
  const mine = generation;
  await keepCurrentWords();
  const held = await all<Box>('boxes');
  if (readingAnIssue(held)) return;
  const subscription = await subscribe();
  const changed = (await get('kv', 'endpoint')) !== subscription.endpoint || (await get('kv', 'stale')) === true;
  const open = (await get<string[]>('kv', 'open')) ?? [];
  let done = true;
  for (const communityId of communityIds) {
    const known = held.find((b) => b.communityId === communityId);
    if (known ? !changed && Date.now() - known.at < RENEW_AFTER_MS : open.includes(communityId)) continue;
    try {
      const box = known ?? (await newBox(communityId));
      if (!box) continue;
      const answer = await register(box, subscription);
      if (mine !== generation) return;
      if (answer === 'ok') await put('boxes', box);
    } catch (err) {
      console.warn('[Push] a registration was not renewed:', err);
      done = false;
    }
  }
  // A community the person has left stops sending here. An empty list may only mean "not loaded yet".
  if (communityIds.length > 0) {
    for (const box of held.filter((b) => !communityIds.includes(b.communityId))) {
      if (mine !== generation) return;
      await remove('boxes', box.mailbox);
      await unregister(box);
    }
  }
  if (done && mine === generation) {
    await put('kv', subscription.endpoint, 'endpoint');
    await remove('kv', 'stale');
  }
}

let renewing: Promise<void> | null = null;

/** When the app is opened: renews what is due, a little later. Never rejects. */
export function renewOnOpen(communityIds: string[]): Promise<void> {
  if (!pushOffered() || isDemoDataMode()) return Promise.resolve();
  renewing ??= renew([...communityIds])
    .catch((err) => console.warn('[Push] renewing failed:', err))
    .finally(() => {
      renewing = null;
    });
  return renewing;
}

export async function forgetOnSignOut(): Promise<void> {
  if (!pushOffered() || !('indexedDB' in globalThis)) return;
  await Promise.race([
    wipe(true).catch((err) => console.warn('[Push] not everything was forgotten:', err)),
    new Promise<void>((resolve) => setTimeout(resolve, FORGET_WITHIN_MS)),
  ]);
}

export async function getShowNames(): Promise<boolean> {
  return (await get<boolean>('kv', 'showNames')) === true;
}

export async function setShowNames(on: boolean): Promise<void> {
  await put('kv', on, 'showNames');
}

/** Names the worker may show, kept on this device only. Nothing is kept while notifications are off. */
export async function rememberNames(names: { communities?: Record<string, string>; issues?: Record<string, string> }): Promise<void> {
  if (!pushOffered() || (await get<boolean>('kv', 'on')) !== true) return;
  for (const box of await all<Box>('boxes')) {
    const name = names.communities?.[box.communityId];
    if (name && name !== box.name) await put('boxes', { ...box, name });
  }
  for (const [id, title] of Object.entries(names.issues ?? {})) {
    if (title) await put('issues', title, id.toLowerCase());
  }
}
