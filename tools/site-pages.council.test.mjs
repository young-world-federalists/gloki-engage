import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageFor } from './site-pages.mjs';

const HTML = `<!doctype html>
<html lang="en">
  <head>
    <title>Gloki</title>
    <meta name="description" content="The site." />
    <meta property="og:title" content="Gloki" />
    <meta property="og:description" content="The card." />
    <meta property="og:url" content="https://site.example/" />
    <meta property="og:image" content="https://site.example/og-main.png" />
    <script>var a = '<meta>';</script>
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
  </head>
  <body></body>
</html>
`;
const PAGE = { title: 'You are invited', description: 'Open the link.', url: 'https://site.example/identity/join' };
const count = (text, part) => text.split(part).length - 1;

test('each tag is replaced, once, and nothing else changes', () => {
  const out = pageFor(HTML, PAGE);
  assert.equal(count(out, '<meta property="og:title" content="You are invited" />'), 1);
  assert.equal(count(out, '<meta property="og:description" content="Open the link." />'), 1);
  assert.equal(count(out, '<meta name="description" content="Open the link." />'), 1);
  assert.equal(count(out, '<meta property="og:url" content="https://site.example/identity/join" />'), 1);
  const rest = (html) => html.split('\n').filter((line) => !/description|og:title|og:url/.test(line));
  assert.deepEqual(rest(out), rest(HTML));
  assert.equal(out.split('\n').length, HTML.split('\n').length);
});

test('the scripts are untouched', () => {
  const scripts = (html) => html.match(/<script[\s\S]*?<\/script>/g);
  assert.deepEqual(scripts(pageFor(HTML, PAGE)), scripts(HTML));
});

test('a missing or doubled tag throws', () => {
  const line = '    <meta property="og:title" content="Gloki" />\n';
  assert.throws(() => pageFor(HTML.replace(line, ''), PAGE), /og:title/);
  assert.throws(() => pageFor(HTML.replace(line, line + line), PAGE), /og:title/);
});

test('without the site address no address is asked for', () => {
  const html = HTML.replace(/ *<meta property="og:url"[^\n]*\n/, '');
  assert.equal(count(pageFor(html, { ...PAGE, url: null }), 'og:url'), 0);
  assert.throws(() => pageFor(html, PAGE), /og:url/);
});

test('words with quotes and signs stay inside their tag', () => {
  const out = pageFor(HTML, { ...PAGE, title: 'A "quoted" <b> & $& title' });
  assert.ok(out.includes('content="A &quot;quoted&quot; &lt;b&gt; &amp; $&amp; title"'));
});
