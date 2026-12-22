#!/usr/bin/env node
// Builds the research dataset of a finished round (README.md here).
//   node tools/pilot-research/build-dataset.mjs <round-export.json> <records file or folder> <out folder> [withdrawn codes file]
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { buildDataset } from './dataset.mjs';

const [exportPath, recordsPath, outDir, withdrawnPath] = process.argv.slice(2);
if (!exportPath || !recordsPath || !outDir) {
  console.error('Usage: node tools/pilot-research/build-dataset.mjs <round-export.json> <records file or folder> <out folder> [withdrawn codes file]');
  process.exit(1);
}

/** A file's text; a spreadsheet's "Unicode text" is UTF-16. */
function textOf(path) {
  const bytes = readFileSync(path);
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes); // drops the mark at the start
}
const linesOf = (path) => textOf(path).split(/\r?\n/)
  .map((text, i) => ({ where: `${basename(path)}, line ${i + 1}`, text }));

try {
  const files = statSync(recordsPath).isDirectory()
    ? readdirSync(recordsPath).filter((n) => !n.startsWith('.')).sort().map((n) => join(recordsPath, n)).filter((p) => statSync(p).isFile())
    : [recordsPath];
  const data = JSON.parse(textOf(exportPath));
  const { files: made, report, records } = buildDataset(data, files.map((path) => ({ name: basename(path), text: textOf(path) })), withdrawnPath ? linesOf(withdrawnPath) : []);
  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of Object.entries(made)) writeFileSync(join(outDir, name), text);
  for (const line of report) console.log(line);
  console.log(`${records} records used. Wrote ${Object.keys(made).join(', ')} to ${outDir}${data.synthetic ? ' (SYNTHETIC DATA)' : ''}`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
