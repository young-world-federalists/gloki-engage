import type { TFunction } from '../../../i18n';
import { currentPlace, type HomeScreenPlace } from '../../../utils/homeScreen.ts';

/** A browser on an iPhone or iPad, a chat app's own one too, and not the home screen icon: a link opens here, and the icon's ballot paper does not. */
export const outsideIcon = (place: HomeScreenPlace, userAgent: string): boolean =>
  place.kind === 'iphone' || (place.kind === 'other' && /\((?:iPhone|iPad|iPod)/.test(userAgent));

/** One sentence for a person on an iPhone who may have joined from the home screen icon; null anywhere else, the icon itself included. */
export const fromIcon = (t: TFunction): string | null =>
  outsideIcon(currentPlace(), navigator.userAgent)
    ? t('pilot.join.fromIcon', 'If you joined from the Gloki icon on your iPhone, open Gloki from that icon, not from a link.')
    : null;
