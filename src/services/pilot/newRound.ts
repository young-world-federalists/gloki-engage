// The settings a new round starts from. Apart from `defaultSettings` (rules.ts)
// because that one also fills the gaps of a stored round: an existing round must
// never pick up a consent text it was not started with.
import { approvedConsentVersion } from './consentText.ts';
import { defaultSettings } from './rules.ts';
import type { RoundSettings } from './types.ts';

/** The default rules and no dates, with the one approved consent text this build carries (none: research stays off). */
export function newRoundSettings(consentVersion = approvedConsentVersion()): RoundSettings {
  const settings = defaultSettings('', '');
  return { ...settings, research: { ...settings.research, consentVersion } };
}
