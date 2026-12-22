// Where the viewer's ballot paper is, in the demo layer. It is always here,
// unless localStorage `gloki.pilot.demo.paper` says `elsewhere` or `none`: the
// two states a browser can be in that did not join the round itself. Taking a
// paper puts it here again.
import type { PaperPlace, RoundRef } from '../../pilot/types.ts';
import { WRITE_MS, assertRound, load, wait } from './state.ts';

const KEY = 'gloki.pilot.demo.paper';

function stored(): PaperPlace {
  try {
    const place = localStorage.getItem(KEY);
    return place === 'elsewhere' || place === 'none' ? place : 'here';
  } catch {
    return 'here';
  }
}

export async function paperPlace(ref: RoundRef): Promise<PaperPlace> {
  assertRound(ref);
  return stored();
}

export async function takePaperHere(ref: RoundRef): Promise<void> {
  assertRound(ref);
  await wait(WRITE_MS);
  if (load().ballot) throw new Error('pilot/voters-fixed: the list of voters is closed');
  try { localStorage.removeItem(KEY); } catch { /* no storage: the paper was here all along */ }
}
