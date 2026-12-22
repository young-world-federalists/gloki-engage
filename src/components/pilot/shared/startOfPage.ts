/**
 * Goes to the start of the page and puts focus there, for when what the person
 * pressed has gone: another page of the round, or another step on this one.
 * `<body>` is what scrolls in this app, so scrolling the window alone does nothing.
 */
export function toStartOfPage(): void {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  document.getElementById('main')?.focus({ preventScroll: true });
}
