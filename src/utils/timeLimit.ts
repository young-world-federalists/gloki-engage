/**
 * `work`, or an error once `ms` have passed: a node that takes the connection and never answers
 * keeps a request open for minutes. The message says "timed out", which the app reads as a node
 * that cannot be reached. An answer that comes later is dropped.
 */
export function withTimeLimit<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The node did not answer: timed out')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
