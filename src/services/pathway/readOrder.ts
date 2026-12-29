// A list that reads again can have two reads on their way at once, and the older one can land last.
// Its answer is from before: showing it would put the old list back until the next change.

export interface ReadOrder {
  /** Call as a read starts; keep the number. */
  start: () => number;
  /** Call as it lands: false when a read that started later has already landed. */
  lands: (turn: number) => boolean;
}

/** One per list: `useState(readOrder)[0]`. An older answer still shows while no later one has landed. */
export function readOrder(): ReadOrder {
  let started = 0;
  let shown = 0;
  return {
    start: () => ++started,
    lands: (turn) => {
      if (turn < shown) return false;
      shown = turn;
      return true;
    },
  };
}
