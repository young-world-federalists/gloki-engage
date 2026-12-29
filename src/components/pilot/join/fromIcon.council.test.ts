// Who is told to open Gloki from the home screen icon.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeScreenPlace } from '../../../utils/homeScreen.ts';
import { outsideIcon } from './fromIcon.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IPHONE} Version/26.2 Mobile/15E148 Safari/604.1`;
const WHATSAPP_IOS = `${IPHONE} Mobile/15E148 WhatsApp/2.25.1`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';
const told = (userAgent: string, standalone = false) => outsideIcon(homeScreenPlace(userAgent, standalone), userAgent);

test('an iPhone browser is told, a chat app’s own browser too', () => {
  assert.equal(told(SAFARI), true);
  assert.equal(told(WHATSAPP_IOS), true);
});

test('the icon itself, Android and a computer are not', () => {
  assert.equal(told(SAFARI, true), false);
  assert.equal(told(ANDROID), false);
  assert.equal(told(WINDOWS), false);
});
