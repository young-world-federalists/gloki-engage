#!/usr/bin/env node
// Checks the issue pathway's strings: every `pathway.` key used in src has a
// French and a Swahili entry in the files of its area, the two have the same
// keys and {tokens}, and every counted sentence has `.one` and `.other`.
//
//   node tools/pathway-i18n-check.mjs        (or: npm run check:pathway-i18n)
//
// English is the inline default at the call:
//   t('pathway.vote.send', 'Send my vote')
//   tn('pathway.vote.count', n, { one: '{n} solution', other: '{n} solutions' })
// or in a message object (`Msg`, src/services/pathway/progressMessages.ts):
//   msg('pathway.box.causesHeading', 'What causes this problem?')
//   msgN('pathway.box.voteVoted', v, { one: '…{v} member…', other: '…{v} members…' }, { n, v })
// A key is counted (fr and sw need `.one` and `.other`) when it is the first
// argument of `tn(` or `msgN(`, or the `key` of an object literal that also has
// a `count` field, such as { key: 'pathway.x.y', en: '…', count: n }.
// French and Swahili are src/i18n/pathway/fr.<area>.ts and sw.<area>.ts, one
// entry per line. Exit status 1 on any FAIL line. Unused entries are a warning.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dictDir = join(src, 'i18n', 'pathway');
const AREAS = [
  'shared', 'issue', 'feed', 'moving', 'problem', 'causes', 'solutions', 'vote', 'voteSetup',
  'verify', 'mandate', 'box', 'share', 'live', 'nowNext',
];
const LANGS = ['fr', 'sw'];
const FORMS = ['zero', 'one', 'other', 'many'];

const STRING = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\]|\\\\.)*`';
const KEY = String.raw`pathway\.[A-Za-z]+\.[A-Za-z0-9_.-]+`;
// A key anywhere in a source file: a call's first argument, a branch of one, a table of keys.
const KEY_RE = new RegExp(String.raw`['"\`](${KEY})['"\`]`, 'g');
const TN_RE = new RegExp(String.raw`\b(?:tn|msgN)\(\s*['"\`](${KEY})['"\`]`, 'g');
// A Msg literal with a `count`: `key` and `count` in one object (nested braces one level deep).
const BODY = String.raw`(?:[^{}]|\{[^{}]*\})*?`;
const MSG_COUNT_RES = [
  new RegExp(String.raw`\{${BODY}\bkey\s*:\s*['"\`](${KEY})['"\`]${BODY}\bcount\b\s*[:,}]`, 'g'),
  new RegExp(String.raw`\{${BODY}\bcount\b\s*[:,]${BODY}\bkey\s*:\s*['"\`](${KEY})['"\`]`, 'g'),
];
// t('key', 'English') or msg('key', 'English'), to compare the {tokens}.
const DEFAULT_RE = new RegExp(String.raw`\b(?:t|msg)\(\s*['"\`](${KEY})['"\`]\s*,\s*(${STRING})`, 'g');
const ENTRY_RE = /'([^']+)':\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
const LOOKS_LIKE_ENTRY_RE = /^\s*['"][^'"]+['"]\s*:/;

const tokens = (value) => [...new Set([...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',');

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (path !== dictDir && name !== 'obsolete') files(path, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL: ${line}`); };

// Keys used in the source.
const used = new Map(); // key -> { file, counted, defaults }
for (const file of files(src)) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(KEY_RE)) {
    if (!used.has(m[1])) used.set(m[1], { file: relative(root, file), counted: false, defaults: new Set() });
  }
  for (const m of text.matchAll(TN_RE)) used.get(m[1]).counted = true;
  for (const re of MSG_COUNT_RES) for (const m of text.matchAll(re)) used.get(m[1]).counted = true;
  for (const m of text.matchAll(DEFAULT_RE)) used.get(m[1]).defaults.add(m[2].slice(1, -1));
}

// The dictionaries, per language.
const dict = { fr: new Map(), sw: new Map() };
for (const lang of LANGS) {
  for (const area of AREAS) {
    const name = `${lang}.${area}.ts`;
    let lines;
    try {
      lines = readFileSync(join(dictDir, name), 'utf8').split('\n');
    } catch {
      fail(`src/i18n/pathway/${name} is missing`);
      continue;
    }
    lines.forEach((line, i) => {
      if (!LOOKS_LIKE_ENTRY_RE.test(line)) return;
      let matched = 0;
      for (const m of line.matchAll(ENTRY_RE)) {
        matched++;
        const key = m[1];
        if (!key.startsWith(`pathway.${area}.`)) fail(`${name}:${i + 1}: ${key} belongs in the file of its own area`);
        if (dict[lang].has(key)) fail(`${name}:${i + 1}: ${key} is there twice`);
        dict[lang].set(key, m[2].slice(1, -1));
      }
      if (matched === 0) fail(`${name}:${i + 1}: this line looks like an entry and could not be read`);
    });
  }
}
for (const name of readdirSync(dictDir)) {
  const m = name.match(/^(fr|sw)\.(.+)\.ts$/);
  if (m && !AREAS.includes(m[2])) fail(`src/i18n/pathway/${name}: unknown area "${m[2]}"`);
}

// The two languages match, whether or not a key is used yet.
for (const [lang, other] of [['fr', 'sw'], ['sw', 'fr']]) {
  for (const key of dict[lang].keys()) {
    if (!dict[other].has(key)) fail(`${key}: in ${lang} and not in ${other}`);
  }
}
for (const [key, fr] of dict.fr) {
  const sw = dict.sw.get(key);
  if (sw !== undefined && tokens(fr) !== tokens(sw)) fail(`${key}: fr and sw have different {tokens}`);
}

const known = new Set(); // dictionary keys some use accounts for
for (const [key, use] of [...used].sort(([a], [b]) => a.localeCompare(b))) {
  // A counted key from a table (no `tn(` beside it) is known by its forms.
  const counted = use.counted || LANGS.some((lang) => !dict[lang].has(key) && dict[lang].has(`${key}.other`));
  if (counted) for (const form of FORMS) known.add(`${key}.${form}`);
  else known.add(key);
  for (const lang of LANGS) {
    for (const wanted of counted ? [`${key}.one`, `${key}.other`] : [key]) {
      if (!dict[lang].has(wanted)) fail(`${wanted}: no ${lang} entry (used in ${use.file})`);
    }
    const value = dict[lang].get(key);
    for (const english of use.defaults) {
      if (value !== undefined && tokens(english) !== tokens(value)) {
        fail(`${key}: ${lang} has other {tokens} than the English "${english.slice(0, 60)}"`);
      }
    }
  }
}

for (const key of dict.fr.keys()) {
  if (!known.has(key)) console.log(`WARN: ${key}: not used in src (a key built at run time is not seen)`);
}

console.log(`${used.size} pathway keys used; fr ${dict.fr.size}, sw ${dict.sw.size}.`);
console.log(failed ? 'RESULT: PATHWAY I18N FAIL' : 'RESULT: PATHWAY I18N OK');
process.exit(failed ? 1 : 0);
