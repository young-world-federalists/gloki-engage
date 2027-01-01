// When the steward is asked to look at the one verification place (council
// plan, December 2026). While fewer than four people are verified, only one
// person can be verified at a time: the first vouch gives a person the place
// (asking does not, since 31 Dec 2026), and it is theirs until they register.
// If they never do, only the steward can free it: the steward sees a dot and
// decides.
// Pure, so it is tested on its own (stewardWatch.council.test.ts).
import type { RegistryStatus } from './verificationRegistry';

const LONG_HELD_MS = 24 * 60 * 60 * 1000;

/** Whether `me` is the steward and somebody has held the place for more than a day at `now` (ms). */
export function stewardShouldLook(
  status: Pick<RegistryStatus, 'steward' | 'candidate' | 'candidateSince'> | null,
  me: string,
  now: number,
): boolean {
  if (!status || !me || status.steward !== me || !status.candidate) return false;
  return status.candidateSince > 0 && now - status.candidateSince > LONG_HELD_MS;
}
