// A copy of the built index.html with its own link preview, for one fixed address of the site
// (vite.config.ts writes them after the build). Pure: text in, text out. Only the preview's words
// change; the app's scripts, the picture and the <title> stay as they are.

const escaped = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Replaces the content of one <meta> tag, which must be there exactly once. */
function withMeta(html, attr, name, content) {
  const tag = new RegExp(`<meta ${attr}="${name}" content="[^"]*" />`, 'g');
  const found = html.match(tag)?.length ?? 0;
  if (found !== 1) throw new Error(`The built index.html has ${found} <meta ${attr}="${name}"> tags, not one.`);
  return html.replace(tag, () => `<meta ${attr}="${name}" content="${escaped(content)}" />`);
}

/**
 * The page for one address. `url` is its full address, or null when the build does not know the
 * site's own (then index.html names none either).
 */
export function pageFor(html, { title, description, url }) {
  let out = withMeta(html, 'name', 'description', description);
  out = withMeta(out, 'property', 'og:title', title);
  out = withMeta(out, 'property', 'og:description', description);
  return url === null ? out : withMeta(out, 'property', 'og:url', url);
}
