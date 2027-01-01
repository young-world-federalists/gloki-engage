import type { TFunction } from '../../../i18n';

/**
 * Who checked the ballot software, in one sentence, when `VITE_BALLOT_CHECK` names them in
 * plain words. Empty when it is not set: then the pages say nothing about it (Eston, 1 Jan
 * 2027). Callers leave out an empty line.
 */
export function ballotCheckText(t: TFunction): string {
  const check = import.meta.env.VITE_BALLOT_CHECK?.trim();
  return check ? t('pilot.result.about.checked', 'About the ballot software: {check}', { check }) : '';
}
