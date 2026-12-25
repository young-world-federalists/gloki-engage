import type { TnFunction } from '../../../i18n';

/** What saving a new version does to the co-signatures on this one. `n` is at least 1; `time` is when writing closes, in words. */
export const removesCosignatures = (tn: TnFunction, n: number, time: string): string =>
  tn('council.f.revise.removes', n, {
    one: 'This removes the co-signature on this version. That person must co-sign the new version before writing closes on {time}.',
    other: 'This removes the {n} co-signatures on this version. Those people must co-sign the new version before writing closes on {time}.',
  }, { time });
