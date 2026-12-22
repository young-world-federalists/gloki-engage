import { withDemo } from '../../../hooks/useDemoMode';
import { paths, type RecordRef } from '../../../services/pilot';

/** The public result's full address, to share. The sample round's link keeps its demo flag, or it would lead nowhere. */
export function publicLink(record: RecordRef, demo: boolean): string {
  const path = paths.publicResultPath(record);
  return paths.absoluteLink(demo ? withDemo(path) : path, window.location.origin, import.meta.env.BASE_URL);
}
