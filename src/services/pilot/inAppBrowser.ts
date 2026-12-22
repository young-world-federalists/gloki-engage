// Is this page open inside a chat or social app's own browser? Passkeys and
// the node's approval window (`window.open` and a message back) often fail
// there, so a screen can say "open this in Chrome or Safari". Pure.
//
// A hint, never a gate: show the advice beside the normal button, because a
// marker can be missing, faked or changed by the next release of an app.
//
// Markers, checked 21 December 2026:
// - WhatsApp `WAiOS/`, `WA4A/`; Instagram; Facebook `FB…/`; `musical_ly`, `Bytedance`; `Line/`;
//   Android `wv)`; iPhone without `Safari/`: read in the code of inapp-spy 5.0.10
//   (https://github.com/shalanah/inapp-spy, npm package).
// - Messenger `MessengerForiOS`, `Orca-Android`; `WhatsApp`; `Telegram`; `trill`, `aweme`; `LinkedInApp`,
//   `Snapchat`, `Twitter`, `Pinterest`, `MicroMessenger`, `KAKAOTALK`, `GSA`:
//   https://www.corbado.com/blog/passkeys-in-app-browsers
// - Current strings of Instagram, Facebook and TikTok, `Safari/` now in them on iPhone, and Facebook
//   on Android no longer sending `wv`:
//   https://hackernoon.com/how-to-detect-instagram-facebook-and-tiktok-in-app-browsers
// - LINE: https://dev.classmethod.jp/articles/liff-vs-line-inappbrowser-user-agent/ and
//   https://qiita.com/yoshixj/items/e094ef8c0da0de82130a
// - `; wv)`: https://android-developers.googleblog.com/2024/12/user-agent-reduction-on-android-webview.html
//
// What cannot be told from the user agent (null, or only 'other-webview'):
// - An app that opens links in an in-app Safari view (SFSafariViewController) on iPhone, or a Custom
//   Tab on Android, sends exactly Safari's or Chrome's string. Those share the real browser's engine,
//   but on iPhone not its storage, so a person can sign in there and later find Safari empty.
// - WhatsApp normally hands links to the phone's browser. It opens some business links itself and is
//   testing that for all links on iPhone
//   (https://9to5mac.com/2026/10/19/whatsapp-may-soon-let-iphone-users-open-any-link-in-an-in-app-browser/),
//   so its markers here come from a library, not from a phone we held.
// - Telegram on iPhone names itself in no marker we found a source for; inapp-spy looks for
//   `window.TelegramWebviewProxy` instead of the user agent.
// - An iPad asking for desktop sites calls itself a Mac.
// - An app may set any user agent it likes.

export type InAppBrowser = 'whatsapp' | 'instagram' | 'facebook' | 'messenger' | 'telegram' | 'tiktok' | 'line' | 'other-webview';

/** In order: Messenger's string also carries Facebook's marks. */
const NAMED: [InAppBrowser, RegExp][] = [
  ['messenger', /\b(?:FBAN|FB_IAB)\/(?:Messenger|Orca)/i],
  ['instagram', /\bInstagram\b/i],
  ['facebook', /\b(?:FBAN|FBAV|FB_IAB|FBIOS|FB4A)\b/],
  ['whatsapp', /\b(?:WhatsApp|WAiOS|WA4A)\//i],
  ['telegram', /\bTelegram/i],
  ['tiktok', /musical_ly|BytedanceWebview|\btrill_|\baweme/i],
  ['line', /\bLine\/\d/i],
  ['other-webview', /\b(?:LinkedInApp|Snapchat|Twitter|Pinterest|Barcelona|MicroMessenger|KAKAOTALK|GSA)\b/],
];

/**
 * The app whose built-in browser this is, or null for an ordinary browser (or
 * one that cannot be told apart from it).
 *
 * `installed`: the page runs from the home screen
 * (`matchMedia('(display-mode: standalone)').matches`). An installed page on
 * iPhone leaves `Safari/` out just as an app's web view does, so without this
 * it would be called 'other-webview'.
 */
export function inAppBrowser(userAgent: string, installed = false): null | InAppBrowser {
  const named = NAMED.find(([, marker]) => marker.test(userAgent));
  if (named) return named[0];
  if (installed) return null;
  if (/Android.*;\s*wv\)/.test(userAgent)) return 'other-webview';
  // Every real browser on an iPhone (Safari, Chrome, Firefox, Edge) ends in `Safari/…`; a bare web view does not.
  if (/\((?:iPhone|iPad|iPod)/.test(userAgent) && !/Safari\//.test(userAgent)) return 'other-webview';
  return null;
}
