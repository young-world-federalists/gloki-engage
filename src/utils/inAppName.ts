// The name people know a chat or social app by, for the hint on the sign-in
// page when it opened inside that app's own browser. Names are not translated. Pure.
import type { inAppBrowser } from '../services/pilot';

type InAppKind = ReturnType<typeof inAppBrowser>;

const NAMES: Partial<Record<NonNullable<InAppKind>, string>> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  messenger: 'Messenger',
  telegram: 'Telegram',
  tiktok: 'TikTok',
  line: 'LINE',
};

/** The app's name, or null when there is none to give: an ordinary browser, or an app we cannot name. */
export function appName(kind: InAppKind): string | null {
  return kind === null ? null : NAMES[kind] ?? null;
}
