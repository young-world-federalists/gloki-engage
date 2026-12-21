/**
 * A country code the flag parts can show, or empty. A profile is written by its
 * owner, and `Intl.DisplayNames` throws on a code of the wrong shape.
 */
export function knownCountry(code: string | null | undefined): string {
  const upper = (code ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(upper) || upper === 'OTHER' ? upper : '';
}
