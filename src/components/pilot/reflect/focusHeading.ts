/** Moves the focus to the heading of the section around `inside`: for when the button that was pressed goes away. */
export function focusHeading(inside: Element | null): void {
  const heading = inside?.closest('section')?.querySelector<HTMLElement>('h2, h3');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}
