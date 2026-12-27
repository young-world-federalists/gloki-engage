// Waiting on several ballot boxes at once, without waiting on the slowest
// for nothing. Asks nobody itself: the caller passes the answers to wait on.

/**
 * Resolves with each answer as it stands: true for a yes, false for a no or
 * for an answer still out. It resolves when every answer is in, or once
 * `enough` of them are yes and `graceMs` more have passed, whichever comes
 * first. An answer still out then counts as false here, though the box may
 * still say yes later (a box keeps joining after the asker stops waiting).
 * A rejected answer counts as false.
 */
export function settleWithGrace(answers: readonly Promise<boolean>[], enough: number, graceMs: number): Promise<boolean[]> {
  const result: boolean[] = answers.map(() => false);
  if (answers.length === 0) return Promise.resolve(result);
  return new Promise((resolve) => {
    let left = answers.length;
    let yes = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve([...result]);
    };
    answers.forEach((answer, i) => {
      answer.then((ok) => ok === true, () => false).then((ok) => {
        if (done) return;
        result[i] = ok;
        left -= 1;
        if (ok) yes += 1;
        if (left === 0) finish();
        else if (yes >= enough && !timer) timer = setTimeout(finish, graceMs);
      });
    });
  });
}
