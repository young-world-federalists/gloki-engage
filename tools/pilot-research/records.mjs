// Finds the handed-over record texts in whatever the researchers' survey tool
// exports: one text a line, a column of a CSV, quoted or not, or a text that a
// program wrapped over several lines. Pure: takes the files' whole texts.
import { parseRecordText, readCode } from '../../src/services/pilot/researchCore.ts';

/** Where a program broke a line: with a mail's soft break before it, quoting marks after it. */
const BREAK = String.raw`(?:=?[ \t"']*\r?\n[ \t>|"']*)`;
/** With its full stop: a question that only mentions the name is not a record. */
const START = new RegExp([...'GLOKI-RECORD', String.raw`\.`].join(`${BREAK}?`), 'g');
/** The record's own alphabet and nothing else: it ends at a comma, a semicolon, a tab or a quote. */
const WHOLE = /^GLOKI-RECORD\.\d+\.[A-Za-z0-9_-]+\.[0-9a-f]{8}/;

/** `text` without the parts `gap` matches, and where each kept character stood. */
function without(text, gap) {
  const at = [];
  let kept = '';
  for (let i = 0; i < text.length;) {
    gap.lastIndex = i;
    const skipped = gap.exec(text)?.[0].length ?? 0;
    if (skipped) { i += skipped; continue; }
    at.push(i);
    kept += text[i++];
  }
  return { kept, at };
}

const JOINS = [
  () => /(?!)/y, // as it stands
  () => new RegExp(BREAK, 'y'),
  () => /[\s"'>|]+/y, // breaks that became spaces, or a text cut into quoted pieces
];

/** The code of a record whose rest is damaged, when its beginning is whole: it stands near the start. */
function codeOf(text) {
  const content = /^GLOKI-RECORD\.\d+\.([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? '';
  const head = content.slice(0, Math.min(64, content.length - (content.length % 4)));
  let start;
  try {
    start = atob(head.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
  return readCode(/^\{"v":\d+,"code":"([^"]{8})"/.exec(start)?.[1] ?? '');
}

/** One text, from its beginning up to the next one's: the record in it, or why there is none. `end`: where it stops. */
function readOne(segment) {
  let failed = null;
  for (const join of JOINS) {
    const { kept, at } = without(segment, join());
    const text = WHOLE.exec(kept)?.[0];
    if (!text) continue;
    const parsed = parseRecordText(text);
    if (parsed.ok) return { ...parsed, end: at[text.length - 1] + 1 };
    if (!failed || failed.reason === 'damaged') failed = { ...parsed, code: codeOf(text) };
  }
  if (failed) return failed;
  const { kept } = without(segment, JOINS[1]());
  return { ok: false, reason: 'damaged', code: codeOf(kept) };
}

/**
 * Every record text in the sources, in order, good or not, and the lines that
 * hold none.
 * @param {{name: string, text: string}[]} sources
 */
export function findRecords(sources) {
  const found = [];
  const empty = [];
  for (const { name, text } of sources) {
    const starts = [...text.matchAll(START)].map((m) => m.index);
    const lineStarts = [0, ...[...text.matchAll(/\n/g)].map((m) => m.index + 1)];
    const lineOf = (index) => lineStarts.findLastIndex((s) => s <= index);
    const used = new Set();
    starts.forEach((start, k) => {
      const segment = text.slice(start, starts[k + 1] ?? text.length);
      const one = readOne(segment);
      const line = lineOf(start);
      let last = one.ok ? lineOf(start + one.end - 1) : line;
      // The rest of a damaged text, when it went on over whole lines.
      if (!one.ok) while (last + 1 < lineStarts.length && /^[\s>|"']*[A-Za-z0-9_.-]{16,}["',;\s]*$/.test(text.slice(lineStarts[last + 1], lineStarts[last + 2] ?? text.length))) last++;
      for (let i = line; i <= last; i++) used.add(i);
      found.push({ where: `${name}, line ${line + 1}`, ...one });
    });
    const lines = lineStarts.flatMap((s, i) => (!used.has(i) && text.slice(s, lineStarts[i + 1] ?? text.length).trim() ? [i + 1] : []));
    if (lines.length > 0) empty.push({ name, lines, all: starts.length === 0 });
  }
  return { found, empty };
}
