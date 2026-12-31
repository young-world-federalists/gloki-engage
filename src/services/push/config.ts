// Push notifications: whether this build has them. A build without both settings
// offers nothing and sends nothing. The pilot and the beta never have them.
import { isBeta, isPilot } from '../../appMode.ts';

/** The push relay's address (tools/push-relay), without a closing slash. */
export const RELAY: string = String(import.meta.env.VITE_PUSH_RELAY ?? '').trim().replace(/\/+$/, '');
/** The relay's public VAPID key: what a browser subscribes with. */
export const VAPID: string = String(import.meta.env.VITE_PUSH_RELAY_KEY ?? '').trim();

export function pushOffered(): boolean {
  return RELAY !== '' && VAPID !== '' && !isPilot && !isBeta;
}
