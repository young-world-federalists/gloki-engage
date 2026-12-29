/**
 * Goes to the top of the page at once. `<body>` is what scrolls in this app
 * (index.scss), in some browsers the document: both are set.
 */
export function toPageTop(): void {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}
