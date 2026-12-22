import type { TFunction } from '../../../i18n';

/**
 * Whether anyone outside has checked the ballot software, in one sentence. It
 * stands beside every sentence about the secrecy of a ballot. `VITE_BALLOT_CHECK`
 * says who and when, in plain words; empty until that is true.
 */
export function ballotCheckText(t: TFunction): string {
  const check = import.meta.env.VITE_BALLOT_CHECK?.trim();
  return check
    ? t('pilot.result.about.checked', 'About the ballot software: {check}', { check })
    : t('pilot.result.about.unchecked', 'The ballot software has not yet been checked by an outside party.');
}
