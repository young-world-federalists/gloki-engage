/**
 * `work`, or an error once `ms` have passed with nothing heard: a limit on silence, not on the
 * whole. `work` gets `heard`, to call whenever anything arrives (each call starts the `ms` again),
 * and a signal that aborts when the limit is reached, so that a request it started can stop.
 * An answer on a slow line that keeps arriving is never cut off (31 Dec 2026: a list of a few
 * hundred KB took longer than the 30 s that `withTimeLimit` gave all of it).
 *
 * `silent` says what the error is; by default it reads "timed out", which the app takes for a
 * node that cannot be reached (`withTimeLimit`).
 */
export function withIdleLimit<T>(
  work: (heard: () => void, signal: AbortSignal) => Promise<T>,
  ms: number,
  silent: () => Error = () => new Error('The node did not answer: timed out'),
): Promise<T> {
  const stop = new AbortController();
  return new Promise<T>((resolve, reject) => {
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        over = true;
        reject(silent());
        stop.abort();
      }, ms);
    };
    const heard = () => {
      if (!over) wait();
    };
    wait();
    let started: Promise<T>;
    try {
      started = work(heard, stop.signal);
    } catch (err) {
      started = Promise.reject(err);
    }
    started.then(
      (value) => { if (!over) resolve(value); },
      (err) => { if (!over) reject(err); },
    ).finally(() => {
      over = true;
      clearTimeout(timer);
    });
  });
}

/**
 * The text of a response, read part by part: `arrived` hears the size of each part as it comes.
 * Without a body to read in parts (an older browser), the whole text, with no word on the way.
 */
export async function textAsItArrives(res: Response, arrived: (bytes: number) => void): Promise<string> {
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    arrived(value.byteLength);
    text += decoder.decode(value, { stream: true });
  }
}
