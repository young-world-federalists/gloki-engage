// Chat apps' built-in browsers. Full strings are put together from the parts
// published at the sources named in inAppBrowser.ts; those marked "built" have
// a published marker but no published full string that we found.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inAppBrowser } from './inAppBrowser.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
const ANDROID_WV = 'Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36';

test('ordinary browsers are not in-app browsers', () => {
  const browsers = {
    'Chrome, Android': `${ANDROID} Chrome/152.0.0.0 Mobile Safari/537.36`,
    'Safari, iPhone': `${IPHONE} Version/18.7.5 Mobile/15E148 Safari/604.1`,
    'Samsung Internet': `${ANDROID} SamsungBrowser/30.0 Chrome/143.0.0.0 Mobile Safari/537.36`,
    'Firefox, Android': 'Mozilla/5.0 (Android 16; Mobile; rv:155.0) Gecko/155.0 Firefox/155.0',
    'Firefox, iPhone': `${IPHONE} FxiOS/155.0 Mobile/15E148 Safari/604.1`,
    'Chrome, iPhone': `${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`,
    'Safari, Mac': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15',
    'Chrome, Windows': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    'Firefox, Linux': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
    nothing: '',
  };
  for (const [name, ua] of Object.entries(browsers)) assert.equal(inAppBrowser(ua), null, name);
});

test('apps that name themselves are named', () => {
  const apps: [ReturnType<typeof inAppBrowser>, string][] = [
    ['instagram', `${IPHONE} Mobile/23F84 Instagram 444.0.0.31.65 (iPhone18,3; iOS 26_5_2; en_US) Safari/604.1`],
    ['instagram', `${ANDROID_WV} Instagram 444.0.0.46.85 Android (35/15; 420dpi)`],
    ['facebook', `${IPHONE} Mobile/23G83 Safari/604.1 [FBAN/FBIOS;FBAV/575.0.0.30.70;FBBV/1]`],
    ['facebook', `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/575.1.0.55.73;IABMV/1;]`], // sends no `wv`
    ['facebook', `${ANDROID_WV} [FBAN/EMA;FBLC/es_ES;FBAV/525.0.0.5.102;]`],
    ['messenger', `${IPHONE} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0.0.30.109;]`], // built
    ['messenger', `${ANDROID_WV} [FB_IAB/Orca-Android;FBAV/480.0.0.30.109;]`], // built
    ['tiktok', `${IPHONE} Mobile/15E148 Safari/604.1 musical_ly_46.4.0 JsSdk/2.0 BytedanceWebview/d8a21c6`],
    ['tiktok', `${ANDROID_WV} musical_ly_2024204030 JsSdk/1.0 AppName/musical_ly BytedanceWebview/d8a21c6`],
    ['line', `${IPHONE} Mobile/16A366 Safari Line/8.14.5`],
    ['line', `${ANDROID_WV} Line/15.12.1/IAB`], // built
    ['whatsapp', `${IPHONE} Mobile/15E148 WAiOS/25.1.1`], // built
    ['whatsapp', `${ANDROID_WV} WA4A/2.25.1.1`], // built
    ['telegram', `${ANDROID_WV} Telegram-Android/12.0.0`], // built
    ['other-webview', `${IPHONE} Mobile/15E148 Safari/604.1 [LinkedInApp]/9.30`], // built
  ];
  for (const [app, ua] of apps) assert.equal(inAppBrowser(ua), app, ua);
});

test('a nameless web view is told by what is there or missing', () => {
  assert.equal(inAppBrowser(ANDROID_WV), 'other-webview');
  assert.equal(inAppBrowser(`${IPHONE} Mobile/15E148`), 'other-webview');
});

test('a page opened from the home screen is not a chat app', () => {
  assert.equal(inAppBrowser(`${IPHONE} Mobile/15E148`, true), null);
  assert.equal(inAppBrowser(`${IPHONE} Mobile/15E148 Instagram 444.0`, true), 'instagram');
});
