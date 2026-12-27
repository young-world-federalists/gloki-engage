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

/**
 * What a secret vote's screen says before anyone votes: one fact per line, each led by its
 * label (26 Dec 2026, "walls of text"; shown with FactList). Every sentence of the one
 * paragraph it replaces is still here, with a pair of boxes or with boxes that take ballots
 * directly.
 */
export function secretDisclosureLines(t: TFunction): string[] {
  return [
    t('pathway.vote.factSecret', 'Secret: no name is attached to your ballot. It stays sealed until voting closes.'),
    t('pathway.vote.factList', 'Visible: who is on the voter list.'),
    sealedBoxCount() >= 2
      ? t('pathway.vote.factBoxes', 'Ballot boxes: two boxes carry the ballots, and neither alone can tell which ballot is whose. If a box is away, or in the last minutes of the vote, one box may be able to tell. The two together always could.')
      : t('pathway.vote.factBoxesDirect', 'Ballot boxes: they carry the ballots. In this version a box may be able to tell which ballot is whose.'),
    t('council.a.reachAudit', 'Not audited: nobody outside the project has checked this software.'),
  ];
}
