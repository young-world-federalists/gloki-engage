/**
 * Hands a message over: the phone's share sheet where there is one, else the clipboard. The text
 * holds the link itself; it is not given to the sheet a second time as an address, because some
 * apps then send it twice. A sheet that would not open falls back to the clipboard.
 */
export async function shareOrCopy(text: string): Promise<'shared' | 'closed' | 'copied' | 'failed'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'closed';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
