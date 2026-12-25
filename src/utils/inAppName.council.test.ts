// Run: npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appName } from './inAppName.ts';
import { inAppBrowser } from '../services/pilot/inAppBrowser.ts';

test('each app the hint can name has its own name', () => {
  assert.deepEqual(
    (['whatsapp', 'instagram', 'facebook', 'messenger', 'telegram', 'tiktok', 'line'] as const).map(appName),
    ['WhatsApp', 'Instagram', 'Facebook', 'Messenger', 'Telegram', 'TikTok', 'LINE'],
  );
});

test('an app without a name, and an ordinary browser, have none', () => {
  assert.equal(appName('other-webview'), null);
  assert.equal(appName(null), null);
});

test('from a user agent to a name', () => {
  const whatsapp = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.23.20.0';
  assert.equal(appName(inAppBrowser(whatsapp)), 'WhatsApp');
  assert.equal(appName(inAppBrowser(whatsapp.replace(' WhatsApp/2.23.20.0', ''))), null);
});
