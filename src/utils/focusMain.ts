// What was pressed goes away (a row deleted, a step finished, a sheet closed):
// focus would fall to the top of the page. These hand it to the page's <main>
// instead, without scrolling, as ErrorState does for its own button.

/** If focus fell to the body, puts it on the page's `<main id="main">`. */
export function focusMain(): void {
  const { activeElement, body } = document;
  if (!activeElement || activeElement === body) document.getElementById('main')?.focus({ preventScroll: true });
}

/**
 * A `ref` for something that goes away with the button inside it:
 * `<div ref={focusMainOnLeave}>`. When it leaves the page holding the focus,
 * `<main>` gets it. The button must not be `disabled` meanwhile (use
 * `aria-disabled`): a disabled button has already lost the focus.
 */
export function focusMainOnLeave(element: HTMLElement | null): (() => void) | undefined {
  if (!element) return undefined;
  return () => {
    if (element.contains(document.activeElement)) document.getElementById('main')?.focus({ preventScroll: true });
  };
}
