// How what is read again under a result joins what the page already shows (hooks/useMandate.ts,
// hooks/useMandateBacking.ts). Pure, so Node's test runner reads it (npm run test:council).
import type { Backing, MandateSources } from '../contracts/mandateReads';
import { keptCount } from './secretCount.ts';

/** `stakes`: a real issue's `get_stakes`, one entry per person. */
export function backingOf(stakes: unknown, me: string): Backing {
  if (!stakes || typeof stakes !== 'object' || Array.isArray(stakes)) throw new Error('The people who agree could not be read');
  const list = Object.values(stakes).filter((s): s is Record<string, unknown> => !!s && typeof s === 'object');
  const byCountry: Record<string, number> = {};
  for (const s of list) {
    const country = typeof s.country === 'string' && s.country ? s.country : 'OTHER';
    byCountry[country] = (byCountry[country] ?? 0) + 1;
  }
  return { mine: list.some((s) => typeof s.voter === 'string' && s.voter.toLowerCase() === me.toLowerCase()), count: list.length, byCountry };
}

/** A full read that lands after a catch-up which started later: what the catch-up read stays, the rest is the full read's. */
export function underLater(was: MandateSources | null, next: MandateSources): MandateSources {
  return was ? { ...keepRead(was, next), properties: was.properties, comments: was.comments ?? next.comments } : next;
}

/**
 * A later read over an earlier one: a part that was read once is not lost because it could not be read again.
 * A secret ballot that did not answer keeps its count, with the numbers that belong to it.
 */
export function keepRead(was: MandateSources | null, next: MandateSources): MandateSources {
  if (!was) return next;
  const kept = keptCount(was.secretCount, next.secretCount) !== next.secretCount;
  return {
    ...next,
    comments: next.comments ?? was.comments,
    seconders: next.seconders ?? was.seconders,
    ...(kept ? { secretCount: was.secretCount, results: was.results, allocations: was.allocations, credits: was.credits } : {}),
  };
}
