// What a secret vote's screen and the sign-up list may say about the ballot boxes
// (22 Dec 2026). The rules live in services/contracts/secretBallot.ts: a ballot goes
// sealed to one box through another only when the build names two boxes or more with
// a hand-in key. This file only reads the same setting, so that the sentence shown
// matches the build. It changes nothing about how a ballot is made or sent.
import type { TFunction } from '../i18n';

const SETTING: string = import.meta.env.VITE_BALLOT_NETWORK ?? '';

/** Whether this build names any ballot box. Without one the app offers no secret vote. */
export const ballotBoxesNamed = (): boolean => SETTING.trim() !== '';

/** How many of the build's boxes have a hand-in key, the ones a sealed ballot can pass through. */
export function sealedBoxCount(): number {
  if (!ballotBoxesNamed()) return 0;
  try {
    const boxes = (JSON.parse(SETTING) as { boxes?: unknown }).boxes;
    if (!Array.isArray(boxes)) return 0;
    return boxes.filter((b) => !!b && typeof b === 'object' && typeof (b as { key?: unknown }).key === 'string').length;
  } catch {
    return 0;
  }
}

/** The line under a secret vote: with a pair of boxes, or with boxes that take ballots directly. */
export function secretDisclosure(t: TFunction): string {
  return sealedBoxCount() >= 2
    ? t('pathway.vote.secretDisclosure', 'This vote is secret. No name is attached to your ballot, and it stays sealed until voting closes. Who is on the voter list can be seen. Ballot boxes carry the ballots. Normally two boxes share the work, and neither alone can tell which ballot is whose. If a box is away, or in the last minutes of the vote, one box may be able to tell. The two together always could. This has not been audited.')
    : t('pathway.vote.secretDisclosureDirect', 'This vote is secret. No name is attached to your ballot, and it stays sealed until voting closes. Who is on the voter list can be seen. Ballot boxes carry the ballots. In this version a box may be able to tell which ballot is whose. This has not been audited.');
}
