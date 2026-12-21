// A stub's answer until its package is built. Remove with the last stub.
export function notBuilt(name: string, ...unused: unknown[]): never {
  void unused;
  throw new Error(`pilot: not built yet: ${name}`);
}
