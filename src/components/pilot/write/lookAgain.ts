/** The pauses before each look, in milliseconds. */
const LOOKS_MS = [0, 1000, 2000, 3000];

/**
 * Looks for something whose answer got lost, a few times over some seconds:
 * the node answers a write before it carries it out, so the first look can come too early.
 */
export async function lookAgain(found: () => Promise<boolean>, pauses: readonly number[] = LOOKS_MS): Promise<boolean> {
  for (const ms of pauses) {
    if (ms) await new Promise((resolve) => { setTimeout(resolve, ms); });
    if (await found()) return true;
  }
  return false;
}
