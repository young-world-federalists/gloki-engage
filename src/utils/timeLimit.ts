/**
 * `work`, or an error once `ms` have passed: a node that takes the connection and never answers
 * keeps a request open for minutes. The message says "timed out", which the app reads as a node
 * that cannot be reached. An answer that comes later is dropped, or given to `late`.
 */
export function withTimeLimit<T>(work: Promise<T>, ms: number, late?: (value: T) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      reject(new Error('The node did not answer: timed out'));
    }, ms);
    work.then((value) => (over ? late?.(value) : resolve(value)), reject).finally(() => clearTimeout(timer));
  });
}
