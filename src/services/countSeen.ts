// The issues whose secret vote this device has seen counted: a page of the issue read its count as out
// (hooks/useMandate.ts). The lists read no count, so without this a reload would bring back their line
// that the ballots may still be being opened. It records that a result was read here, never that anyone
// voted: a voter and a non-voter who open the same result keep the same note. Never sent anywhere.
// Pure apart from the storage, which tests pass in (countSeen.council.test.ts).
import { deviceStorage, type SeenStorage } from './lastSeen.ts';

const KEY = 'gloki.countSeen';
/** The most issues kept; the oldest go first. The line lasts about a day, so old ones do not matter. */
const MAX_ISSUES = 300;

/** The ids of the issues whose count was seen out on this device, oldest first. */
export function countsSeen(storage: SeenStorage | null = deviceStorage()): string[] {
  if (!storage) return [];
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && id !== '') : [];
  } catch {
    return [];
  }
}

/** Notes that the count of this issue's vote is out. A full storage keeps nothing, quietly. */
export function noteCountSeen(issueId: string, storage: SeenStorage | null = deviceStorage()): void {
  if (!storage || !issueId) return;
  const seen = countsSeen(storage);
  if (seen.includes(issueId)) return;
  try {
    storage.setItem(KEY, JSON.stringify([...seen, issueId].slice(-MAX_ISSUES)));
  } catch {
    // Storage full or refused: the line shows again until its time is over.
  }
}
