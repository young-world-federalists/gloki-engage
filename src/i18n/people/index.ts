// French and Swahili for the public page and messages (keys `people.*`).
// `people.messages.*` lives in the messages files, every other key in the
// profile files. src/i18n/index.ts merges them into the dictionaries.
import type { Dictionary } from '../types';
import frProfile from './fr-profile';
import frMessages from './fr-messages';
import swProfile from './sw-profile';
import swMessages from './sw-messages';

export const peopleFr: Dictionary = { ...frProfile, ...frMessages };
export const peopleSw: Dictionary = { ...swProfile, ...swMessages };
