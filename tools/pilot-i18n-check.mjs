#!/usr/bin/env node
// Checks the pilot round's strings (docs/PILOT.md): every `pilot.` key used in
// src has a French and a Swahili entry, in the file of its area, with the same
// {tokens} as its English default.
//
//   node tools/pilot-i18n-check.mjs        (or: npm run check:pilot-i18n)
//
// English is the inline default at the call: t('pilot.vote.send', 'Send both ballots').
// French and Swahili are src/i18n/pilot/fr.<area>.ts and sw.<area>.ts, one
// entry per line: 'pilot.vote.send': 'Envoyer les deux bulletins',
// Exit status 1 on any FAIL line. Unused entries are a warning.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dictDir = join(src, 'i18n', 'pilot');
const AREAS = ['shared', 'home', 'join', 'write', 'vote', 'result', 'reflect', 'organize', 'demo'];
const LANGS = ['fr', 'sw'];

const STRING = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\]|\\\\.)*`';
// A key anywhere in a source file: a call's first argument, a textKey field, a table of keys.
const KEY_RE = /['"`](pilot\.[a-z]+\.[A-Za-z0-9_.-]+)['"`]/g;
// A key directly followed by its English default: t('key', 'English') or { textKey: 'key', text: 'English' }.
const DEFAULT_RE = new RegExp(String.raw`['"\`](pilot\.[a-z]+\.[A-Za-z0-9_.-]+)['"\`]\s*,\s*(?:text:\s*)?(${STRING})`, 'g');
const ENTRY_RE = /'([^']+)':\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
const LOOKS_LIKE_ENTRY_RE = /^\s*'[^']+':/;

const tokens = (value) => new Set([...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (path !== dictDir && name !== 'obsolete') files(path, out);
    } else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL: ${line}`); };

// Keys used in the source, with the English default where the call gives one.
const used = new Map(); // key -> { files: Set, defaults: Set }
for (const file of files(src)) {
  const text = readFileSync(file, 'utf8');
  const where = relative(root, file);
  for (const m of text.matchAll(KEY_RE)) {
    if (!used.has(m[1])) used.set(m[1], { files: new Set(), defaults: new Set() });
    used.get(m[1]).files.add(where);
  }
  for (const m of text.matchAll(DEFAULT_RE)) used.get(m[1])?.defaults.add(m[2].slice(1, -1));
}

// The dictionaries, per language and area.
const dict = { fr: new Map(), sw: new Map() };
for (const lang of LANGS) {
  for (const area of AREAS) {
    const name = `${lang}.${area}.ts`;
    let lines;
    try {
      lines = readFileSync(join(dictDir, name), 'utf8').split('\n');
    } catch {
      fail(`src/i18n/pilot/${name} is missing`);
      continue;
    }
    lines.forEach((line, i) => {
      if (!LOOKS_LIKE_ENTRY_RE.test(line)) return;
      let matched = 0;
      for (const m of line.matchAll(ENTRY_RE)) {
        matched++;
        const key = m[1];
        if (!key.startsWith(`pilot.${area}.`)) fail(`${name}:${i + 1}: ${key} belongs in the file of its own area`);
        if (dict[lang].has(key)) fail(`${name}:${i + 1}: ${key} is there twice`);
        dict[lang].set(key, m[2].slice(1, -1));
      }
      if (matched === 0) fail(`${name}:${i + 1}: this line looks like an entry and could not be read`);
    });
  }
}

for (const [key, use] of [...used].sort(([a], [b]) => a.localeCompare(b))) {
  const area = key.split('.')[1];
  if (!AREAS.includes(area)) {
    fail(`${key}: unknown area "${area}" (${[...use.files][0]})`);
    continue;
  }
  for (const lang of LANGS) {
    if (!dict[lang].has(key)) fail(`${key}: no ${lang} entry (used in ${[...use.files][0]})`);
  }
  const fr = dict.fr.get(key);
  const sw = dict.sw.get(key);
  if (fr !== undefined && sw !== undefined && !same(tokens(fr), tokens(sw))) fail(`${key}: fr and sw have different {tokens}`);
  for (const english of use.defaults) {
    for (const lang of LANGS) {
      const value = dict[lang].get(key);
      if (value !== undefined && !same(tokens(english), tokens(value))) fail(`${key}: ${lang} has other {tokens} than the English "${english.slice(0, 60)}"`);
    }
  }
  if (use.defaults.size === 0) console.log(`WARN: ${key}: no English default found beside the key (${[...use.files][0]})`);
  if (use.defaults.size > 1) console.log(`WARN: ${key}: ${use.defaults.size} different English defaults`);
}

for (const lang of LANGS) {
  for (const key of dict[lang].keys()) {
    if (!used.has(key)) console.log(`WARN: ${key}: in ${lang} and not used in src (a key built at run time is not seen)`);
  }
}

console.log(`${used.size} pilot keys used; fr ${dict.fr.size}, sw ${dict.sw.size}.`);
console.log(failed ? 'RESULT: PILOT I18N FAIL' : 'RESULT: PILOT I18N OK');
process.exit(failed ? 1 : 0);
