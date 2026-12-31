import { getStoredLocale, translate, type Locale } from '../i18n';
import { currentAgent } from '../services/ibc';
import type { IProfile } from '../services/interfaces';
import { isBlank, withoutTurns } from './plainText';

type Profile = Partial<IProfile> | null | undefined;

export interface NameOptions {
  /** Who is reading. Default: the signed-in agent. */
  readerId?: string | null;
  /** Default: the stored language. Hooks pass the one on screen. */
  locale?: Locale;
  /** The name goes inside a sentence, after its first word: "a member", "you". */
  midSentence?: boolean;
}

/** Longer than any name people go by: one of hundreds of letters would push the buttons off a screen. */
const MOST_LETTERS = 60;

/** A name as it may stand among the app's own words: it turns no text around, shows something and ends. */
function plainName(name: string): string {
  const plain = withoutTurns(name).trim();
  if (isBlank(plain)) return '';
  const letters = [...plain];
  return letters.length > MOST_LETTERS ? `${letters.slice(0, MOST_LETTERS).join('').trim()}…` : plain;
}

/** The name a person chose to show: their public name or pseudonym, else first
 *  and last name, else ''. */
export function publicNameFor(profile: Profile): string {
  return plainName(profile?.displayName ?? '') || plainName(`${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`);
}

/**
 * The single source of truth for a member's byline name. Keep bylines going
 * through this so pseudonymity is honoured everywhere. A person is never shown
 * as an id: with no public name they are "A member", or "You" for the reader.
 * Without a `personId` the answer for them is '', for callers that have their
 * own words.
 */
export function displayNameFor(profile: Profile, personId?: string, options: NameOptions = {}): string {
  const name = publicNameFor(profile);
  if (name || !personId) return name;
  const { readerId = currentAgent(), locale = getStoredLocale(), midSentence = false } = options;
  const own = !!readerId && readerId.toLowerCase() === personId.toLowerCase();
  if (own) {
    return midSentence
      ? translate(locale, 'pathway.shared.youInline', 'you')
      : translate(locale, 'pathway.shared.you', 'You');
  }
  return midSentence
    ? translate(locale, 'pathway.shared.aMemberInline', 'a member')
    : translate(locale, 'pathway.shared.aMember', 'A member');
}
