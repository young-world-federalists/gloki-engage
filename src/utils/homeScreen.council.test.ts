// Gloki on the home screen: where a page runs, and links pasted into the icon.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeScreenPlace, linkToCarry, onPhone, passkeyKeeper, siteLinkIn } from './homeScreen.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IPHONE} Version/26.2 Mobile/15E148 Safari/604.1`;
const CHROME_IOS = `${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`;
const FIREFOX_IOS = `${IPHONE} FxiOS/155.0 Mobile/15E148 Safari/604.1`;
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Mobile Safari/537.36';
const WHATSAPP_IOS = `${IPHONE} Mobile/15E148 WhatsApp/2.25.1`;
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';

test('an iPhone browser is told apart by name', () => {
  assert.deepEqual(homeScreenPlace(SAFARI, false), { kind: 'iphone', browser: 'safari' });
  assert.deepEqual(homeScreenPlace(CHROME_IOS, false), { kind: 'iphone', browser: 'chrome' });
  assert.deepEqual(homeScreenPlace(FIREFOX_IOS, false), { kind: 'iphone', browser: 'other' });
});

test('an iPad that calls itself a Mac counts, a Mac does not', () => {
  assert.deepEqual(homeScreenPlace(IPAD_AS_MAC, false, 5), { kind: 'iphone', browser: 'safari' });
  assert.deepEqual(homeScreenPlace(IPAD_AS_MAC, false, 0), { kind: 'other' });
});

test('the icon, Android, a chat app and a computer', () => {
  assert.deepEqual(homeScreenPlace(IPHONE, true), { kind: 'installed' });
  assert.deepEqual(homeScreenPlace(ANDROID, false), { kind: 'android' });
  assert.deepEqual(homeScreenPlace(WHATSAPP_IOS, false), { kind: 'other' });
  assert.deepEqual(homeScreenPlace(WINDOWS, false), { kind: 'other' });
});

test('who keeps the passkey, and whether the node opens over Gloki', () => {
  assert.equal(passkeyKeeper(homeScreenPlace(SAFARI, false), SAFARI), 'apple');
  assert.equal(passkeyKeeper({ kind: 'installed' }, IPHONE), 'apple');
  assert.equal(passkeyKeeper(homeScreenPlace(ANDROID, false), ANDROID), 'google');
  assert.equal(passkeyKeeper(homeScreenPlace(WINDOWS, false), WINDOWS), null);
  assert.equal(onPhone({ kind: 'installed' }, IPHONE), true);
  assert.equal(onPhone(homeScreenPlace(WINDOWS, false), WINDOWS), false);
});

test('an iPad icon and a chat app on a phone are not a computer', () => {
  assert.equal(onPhone({ kind: 'installed' }, IPAD_AS_MAC, 5), true);
  assert.equal(passkeyKeeper({ kind: 'installed' }, IPAD_AS_MAC, 5), 'apple');
  assert.equal(onPhone({ kind: 'installed' }, IPAD_AS_MAC, 0), false);
  assert.equal(passkeyKeeper({ kind: 'installed' }, IPAD_AS_MAC, 0), null);
  assert.equal(onPhone(homeScreenPlace(WHATSAPP_IOS, false), WHATSAPP_IOS), true);
  const whatsappAndroid = `${ANDROID} WhatsApp/2.25.1`;
  assert.deepEqual(homeScreenPlace(whatsappAndroid, false), { kind: 'other' });
  assert.equal(onPhone({ kind: 'other' }, whatsappAndroid), true);
  // A computer with a touch screen stays a computer.
  assert.equal(onPhone(homeScreenPlace(WINDOWS, false, 10), WINDOWS, 10), false);
});

const ORIGIN = 'https://young-world-federalists.github.io';
const BASE = '/gloki-engage/';
const KEY = 'ab'.repeat(32);

test('a link to this site, with words around it, opens inside it', () => {
  const link = `${ORIGIN}/gloki-engage/j#AQIDBA`;
  assert.equal(siteLinkIn(link, ORIGIN, BASE), '/gloki-engage/j#AQIDBA');
  assert.equal(siteLinkIn(`Join TEST on Gloki. Open this link and press Join: ${link}.`, ORIGIN, BASE), '/gloki-engage/j#AQIDBA');
  assert.equal(
    siteLinkIn(`${ORIGIN}/gloki-engage/identity/join?invite=abc#k=${KEY}`, ORIGIN, BASE),
    `/gloki-engage/identity/join?invite=abc#k=${KEY}`,
  );
  assert.equal(siteLinkIn('https://pilot2027.example.org/invite?i=abc#k=1', 'https://pilot2027.example.org', '/'), '/invite?i=abc#k=1');
});

test('anything else is refused', () => {
  assert.equal(siteLinkIn('no link here', ORIGIN, BASE), null);
  assert.equal(siteLinkIn('https://evil.example/gloki-engage/j#AQ', ORIGIN, BASE), null);
  assert.equal(siteLinkIn(`${ORIGIN}/other-project/j#AQ`, ORIGIN, BASE), null);
  assert.equal(siteLinkIn(`${ORIGIN}.evil.example/gloki-engage/j#AQ`, ORIGIN, BASE), null);
  assert.equal(siteLinkIn('x'.repeat(5000), ORIGIN, BASE), null);
});

test('a link that brought the person here goes with them to the icon, as it stands', () => {
  const at = `${ORIGIN}/gloki-engage`;
  const vouch = `${at}/identity/verification/request?ask=0x52908400098527886E0F7030069857D2E4169EE7`;
  for (const link of [`${at}/initiative/h/0xa/0xb/0xc`, `${at}/community/0xb#k=${KEY}`, `${at}/mandate/0xb/0xc`, vouch]) {
    assert.equal(linkToCarry(link, BASE), link);
    assert.equal(siteLinkIn(link, ORIGIN, BASE), link.slice(ORIGIN.length), 'and the icon opens it');
  }
  for (const page of [`${at}/`, `${at}/identity/verification/request`, `${at}/identity/verification/request?ask=abc`, `${at}/identity/join?invite=abc`, `${at}/welcome`]) {
    assert.equal(linkToCarry(page, BASE), null, page);
  }
});
