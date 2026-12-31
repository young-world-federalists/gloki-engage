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
/** How long after an issue has left the screen the relay is asked nothing: a random time between the two. */
const QUIET_FROM_MS = 10 * 60 * 1000;
const QUIET_TO_MS = 40 * 60 * 1000;
const FORGET_WITHIN_MS = 3000;
/** A browser whose worker or push service never answers must not leave the switch turning. */
const TURN_ON_WITHIN_MS = 20_000;
const COMMUNITY_WITHIN_MS = 8000;

/** Counted up when the device is wiped, so that work still running writes nothing afterwards. */
let generation = 0;
/** The generation of the latest set-up. While the two are equal, the browser's subscription is in use. */
let setUpIn = -1;
/** The person's communities as the app last named them: a renewal goes by these, not by the list it was asked with. */
let latest: string[] = [];
/** The communities' names as the app last gave them, for a box made later. In memory only. */
let names: Record<string, string> = {};
/** Until when renewals wait because of an issue: Infinity while one is on the screen, 0 if none was since the app opened. */
let quietUntil = 0;
let quietChanged = () => {};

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

/**
 * The subscription for work that began in generation `mine`, or null when the device was wiped
 * while the browser was making it: it is given back then, or notices would come with the switch off.
 */
async function subscribeIn(mine: number): Promise<PushSubscription | null> {
  const subscription = await subscribe();
  if (mine === generation) return subscription;
  // Turned on again meanwhile: the browser gives both the same one.
  if (setUpIn !== generation) await subscription.unsubscribe().catch(() => {});
  return null;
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

/** A new box for a community, or null when it is open to anyone (added to `open`: a community's kind never changes). */
async function newBox(communityId: string, open: string[], mine: number): Promise<Box | null> {
  const { membersOnly, pass } = await communityAccess(communityId);
  if (!membersOnly) {
    if (!open.includes(communityId)) open.push(communityId);
    if (mine === generation) await put('kv', [...open], 'open');
    return null;
  }
  const { mailbox, sealKey } = await deriveKeys(pass, communityId);
  return { mailbox, sealKey, communityId, reg: random(16), secret: random(32), exp: 0, at: 0 };
}

/** One community that never answers must not hold up the others. */
const inTime = <T>(work: Promise<T>): Promise<T> =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the community did not answer')), COMMUNITY_WITHIN_MS)),
  ]);

const keepCurrentWords = (): Promise<void> => {
  const locale = getStoredLocale();
  return keepWords((key, fallback) => translate(locale, key, fallback), locale);
};

/**
 * Unsubscribes, forgets what the device holds and tells the relay. `everything`
 * forgets the person's choices too, not only the switch. Forgetting waits for
 * neither the browser nor the relay: a sign-out gives up after a few seconds.
 */
async function wipe(everything: boolean): Promise<void> {
  generation += 1;
  if (everything) names = {};
  const boxes = await all<Box>('boxes').catch(() => [] as Box[]);
  const told = [currentSubscription().then((s) => s?.unsubscribe()).catch(() => {}), ...boxes.map(unregister)];
  const choices = everything ? [clear('kv')] : ['on', 'agent', 'endpoint', 'stale', 'open'].map((key) => remove('kv', key));
  await Promise.all([clear('boxes'), clear('issues'), ...choices]);
  await Promise.all(told);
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
  if (communityIds.length > 0) latest = [...communityIds];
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
  let mine = generation;
  if (!(await relay('GET', '/v1/info').then((r) => r.ok, () => false))) throw new Error('relay-unreachable');
  if (mine === generation && !sameAgent(await get('kv', 'agent'), me)) {
    const wiped = wipe(true);
    mine = generation;
    await wiped;
  }
  if (mine !== generation) return 'off';
  setUpIn = mine;
  const subscription = await subscribeIn(mine);
  if (!subscription) return 'off';
  const held = await all<Box>('boxes');
  const open = (await get<string[]>('kv', 'open')) ?? [];
  const setUpOne = async (communityId: string): Promise<boolean> => {
    // A community whose node does not answer now is registered at a later open.
    const box = held.find((b) => b.communityId === communityId) ?? (await inTime(newBox(communityId, open, mine)).catch(() => null));
    if (!box || mine !== generation) return false;
    const answer = await register(box, subscription);
    if (mine !== generation) {
      await unregister(box);
      return false;
    }
    if (answer !== 'ok') return false;
    await put('boxes', box);
    return true;
  };
  try {
    // Together: one after another, a slow line and many communities would always run out of time.
    const registered = await Promise.all(communityIds.map(setUpOne));
    if (mine !== generation) return 'off';
    // "On" that hears of nothing would be a lie.
    if (!registered.includes(true)) throw new Error('nothing-registered');
  } catch (err) {
    // Wiped already: what is here now may belong to a later attempt.
    if (mine === generation) await wipe(false);
    throw err;
  }
  await keepCurrentWords().catch((err) => console.warn('[Push] the notices’ words were not kept:', err));
  if (mine !== generation) return 'off';
  // Asked for in one go, so that a wipe comes after all of them or before.
  await Promise.all([put('kv', me, 'agent'), put('kv', subscription.endpoint, 'endpoint'), remove('kv', 'stale'), put('kv', true, 'on')]);
  return 'on';
}

export async function turnOff(): Promise<void> {
  if (!pushOffered() || !('indexedDB' in globalThis)) return;
  await wipe(false);
}

/** Whether an address is an issue's page, or a pilot round's: a round is an issue too, voted on there. */
export const isIssuePage = (pathname: string): boolean => /\/(initiative|round)\//.test(pathname);

/** The page now on the screen (PushKeeper.tsx). Leaving an issue starts the quiet time; opening another ends it. */
export function pageShown(pathname: string): void {
  if (isIssuePage(pathname)) quietUntil = Infinity;
  else if (quietUntil === Infinity) quietUntil = Date.now() + QUIET_FROM_MS + Math.random() * (QUIET_TO_MS - QUIET_FROM_MS);
  else return;
  quietChanged();
}

/** Resolves once no issue is on the screen and the quiet time after the last one is over. */
async function quiet(): Promise<void> {
  while (Date.now() < quietUntil) {
    await new Promise<void>((resolve) => {
      quietChanged = resolve;
      if (quietUntil !== Infinity) setTimeout(resolve, quietUntil - Date.now());
    });
  }
}

/**
 * True while a renewal should wait: the person is reading an issue, where they may be about to vote,
 * or was a short while ago. The relay can share a machine with a ballot box, and its request must not
 * stand beside a ballot. The same whether or not there is a vote, or the person has voted.
 */
function nearAnIssue(held: Box[]): boolean {
  if (isIssuePage(window.location.pathname)) pageShown(window.location.pathname);
  if (Date.now() >= quietUntil) return false;
  return held.every((box) => box.exp - Date.now() / 1000 > RENEW_ANYWHERE_S);
}

/** True when it stopped because of an issue and notices are missing until it is done. */
async function renew(): Promise<boolean> {
  const mine = generation;
  const me = currentAgent();
  if (unavailable() || !me || (await get<boolean>('kv', 'on')) !== true) return false;
  if (!sameAgent(await get('kv', 'agent'), me) || Notification.permission !== 'granted') {
    await wipe(true);
    return false;
  }
  await keepCurrentWords();
  const open = (await get<string[]>('kv', 'open')) ?? [];
  const endpoint = await get('kv', 'endpoint');
  const stale = (await get('kv', 'stale')) === true;
  const held = await all<Box>('boxes');
  // Read after the boxes, so that a box made by turning on is never taken for a community the person left.
  const communityIds = latest;
  if (nearAnIssue(held)) {
    // A registration that is only a week old can wait for another visit. A dead address, or a
    // community that is not registered, cannot. The relay is asked nothing here.
    if (stale || (await currentSubscription())?.endpoint !== endpoint) return true;
    return communityIds.some((id) => !open.includes(id) && !held.some((b) => b.communityId === id));
  }
  const subscription = await subscribeIn(mine);
  if (!subscription) return false;
  const changed = endpoint !== subscription.endpoint || stale;
  let done = true;
  for (const communityId of communityIds) {
    const known = held.find((b) => b.communityId === communityId);
    if (known ? !changed && Date.now() - known.at < RENEW_AFTER_MS : open.includes(communityId)) continue;
    try {
      const box = known ?? (await inTime(newBox(communityId, open, mine)));
      if (mine !== generation) return false;
      if (!box) continue;
      // An issue opened since the look above.
      if (nearAnIssue(held)) return true;
      const answer = await register(box, subscription);
      if (mine !== generation) {
        await unregister(box);
        return false;
      }
      // The app gives the names when they change, which may have been before this box was made.
      if (answer === 'ok') await put('boxes', names[communityId] ? { ...box, name: names[communityId] } : box);
    } catch (err) {
      console.warn('[Push] a registration was not renewed:', err);
      done = false;
    }
  }
  // A community the person has left stops sending here. An empty list may only mean "not loaded yet".
  if (communityIds.length > 0) {
    for (const box of held.filter((b) => !latest.includes(b.communityId))) {
      if (mine !== generation) return false;
      if (nearAnIssue(held)) return true;
      await remove('boxes', box.mailbox);
      await unregister(box);
    }
  }
  if (done && mine === generation) {
    await Promise.all([put('kv', subscription.endpoint, 'endpoint'), remove('kv', 'stale')]);
  }
  return false;
}

async function renewLatest(): Promise<void> {
  for (;;) {
    // Not at the moment of opening: the requests would mark when this person opened the app.
    await new Promise((resolve) => setTimeout(resolve, 5000 + Math.random() * 35000));
    const ids = latest;
    // Held up by an issue: again well after the person has left it, and never while one is on the screen.
    while (await renew()) await quiet();
    // A community joined while it ran: once more, with the new list.
    if (ids === latest) return;
  }
}

let renewing: Promise<void> | null = null;

/**
 * When the app is opened, or the person's communities change: renews what is due, a little later,
 * or much later when an issue holds it up (`pageShown` has to be told of every page). Never rejects.
 */
export function renewOnOpen(communityIds: string[]): Promise<void> {
  if (!pushOffered() || isDemoDataMode()) return Promise.resolve();
  latest = [...communityIds];
  renewing ??= renewLatest()
    .catch((err) => {
      console.warn('[Push] renewing failed:', err);
    })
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
export async function rememberNames(given: { communities?: Record<string, string>; issues?: Record<string, string> }): Promise<void> {
  const mine = generation;
  names = given.communities ?? names;
  if (!pushOffered() || (await get<boolean>('kv', 'on')) !== true) return;
  for (const box of await all<Box>('boxes')) {
    const name = given.communities?.[box.communityId];
    if (name && name !== box.name && mine === generation) await put('boxes', { ...box, name });
  }
  for (const [id, title] of Object.entries(given.issues ?? {})) {
    if (title && mine === generation) await put('issues', title, id.toLowerCase());
  }
}
