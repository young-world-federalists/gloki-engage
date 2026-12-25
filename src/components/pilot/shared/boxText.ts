import type { TFunction } from '../../../i18n';
import { boxKeepers } from '../../../services/pilot';

/** What a ballot box is and what its keepers could do, with their names when the build gives them. Before voting, wherever the boxes are explained. */
export function boxText(t: TFunction): string {
  const what = t('council.f.boxes.what', 'A ballot box is a computer that takes in sealed ballots. There are two. Neither keeper can open a ballot alone. Working together, the two keepers could open ballots before voting closes.');
  const names = boxKeepers();
  return names ? `${what} ${t('council.f.boxes.named', 'The keepers are {a} and {b}.', { a: names[0], b: names[1] })}` : what;
}
