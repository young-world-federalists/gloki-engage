#!/usr/bin/env node
// Checks the words of the whole app, in every dictionary under src/i18n: the
// other four checks read one part each, and none reads fr.ts and sw.ts.
//
//   node tools/i18n-check.mjs        (or: npm run check:i18n; --all lists every warning)
//
// FAIL (exit status 1):
//   a key that src uses and French or Swahili does not have;
//   a sentence with a count (`tn`, `msgN`) without its forms: `.one`, and `.other` or `.many`;
//   a key that only one of French and Swahili has, or that one language has twice;
//   a {token} that a translation has and the English does not, or that it lost
//   (a `.one` form may spell its number out);
//   a {token} that the call does not fill;
//   an entry that is not a plain text.
// WARN: a plural chosen by hand (English rules, so French shows "0 mandats"), one key
// with two English texts, and an entry nothing in src names (a key built at run time is not seen).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dictDir = join(root, 'src', 'i18n');
const showAll = process.argv.includes('--all');

// Known and left alone; each says why.
const NO_ENTRY = new Set(['app.title']); // the pilot's page title, to be a plain name there
const FILLED_LATER = new Set(['src/services/push/words.ts']); // the service worker fills these
const SPLIT_AT_TOKEN = new Set(['pathway.issue.startedBy']); // the page puts a link at {name}

const CALLS = new Set(['t', 'tn', 'msg', 'msgN', 'translate']);
const FORMS = ['zero', 'one', 'other', 'many'];

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== 'obsolete') files(path, out);
    } else if (/\.tsx?$/.test(name) && !/\.test(Support)?\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}
const parse = (file) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const at = (source, file, node) => `${relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

/** The text of a literal, or of literals joined with +. Null for anything else. */
function text(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const [a, b] = [text(node.left), text(node.right)];
    return a === null || b === null ? null : a + b;
  }
  return null;
}
/** Every text an argument can be: `cond ? 'a' : 'b'` has two. */
function texts(node) {
  if (!node) return [];
  if (ts.isParenthesizedExpression(node)) return texts(node.expression);
  if (ts.isConditionalExpression(node)) return [...texts(node.whenTrue), ...texts(node.whenFalse)];
  const value = text(node);
  return value === null ? [] : [value];
}
const tokens = (value) => [...new Set([...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL: ${line}`); };
const warnings = { 'plurals chosen by hand': [], 'keys with two English texts': [], 'entries not named in src': [] };

// ─── The dictionaries ───────────────────────────────────────────────────────

const dict = { en: new Map(), fr: new Map(), sw: new Map() }; // key -> text
const allFiles = files(join(root, 'src'));
const inDict = (file) => file.startsWith(dictDir + '/') || file.startsWith(dictDir + '\\');
for (const file of allFiles.filter(inDict)) {
  const lang = /^(en|fr|sw)[.-]/.exec(basename(file))?.[1];
  if (!lang) continue;
  const source = parse(file);
  (function walk(node) {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) {
      const key = node.name.text;
      const value = text(node.initializer);
      if (value === null) fail(`${at(source, file, node)}: ${key} is not a plain text`);
      if (dict[lang].has(key)) fail(`${at(source, file, node)}: ${key} is there twice in ${lang}`);
      dict[lang].set(key, value ?? '');
    }
    ts.forEachChild(node, walk);
  })(source);
}

// ─── The uses ───────────────────────────────────────────────────────────────

const uses = new Map(); // key -> [{ where, file, counted, english, vars }]
const named = new Set(); // every text in src, for the entries nothing names
const prefixes = []; // the start of every key built with a template: `stage.${id}`
const addUse = (key, use) => uses.set(key, [...(uses.get(key) ?? []), use]);

for (const file of allFiles.filter((f) => !inDict(f))) {
  const source = parse(file);
  const name = relative(root, file).split('\\').join('/');
  (function walk(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) named.add(node.text);
    if (ts.isTemplateExpression(node) && /^[a-z]\w*\.[\w.]*$/i.test(node.head.text)) prefixes.push(node.head.text);

    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const fn = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
      if (CALLS.has(fn)) {
        const args = fn === 'translate' ? node.arguments.slice(1) : node.arguments;
        const counted = fn === 'tn' || fn === 'msgN';
        const keys = texts(args[0]);
        const [englishArg, varsArg] = counted ? [args[2], args[3]] : [args[1], args[2]];
        let english = null;
        if (keys.length === 1 && englishArg) {
          if (!counted) english = text(englishArg);
          else if (ts.isObjectLiteralExpression(englishArg)) {
            const other = englishArg.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === 'other');
            english = other ? text(other.initializer) : null;
          }
        }
        // Null when the names cannot be read here (a spread, a variable).
        let vars = null;
        if (!varsArg) vars = [];
        else if (ts.isObjectLiteralExpression(varsArg) && !varsArg.properties.some(ts.isSpreadAssignment)) {
          vars = varsArg.properties.map((p) => p.name.getText());
        }
        const where = at(source, file, node);
        for (const key of keys) {
          addUse(key, { where, file: name, counted, english, vars });
          // `n === 1 ? t('a.one') : t('a.many')`, or the same inside one call.
          if (!counted && key.endsWith('.one')) {
            const base = key.slice(0, -4);
            if (['fr', 'sw'].some((l) => dict[l].has(`${base}.many`) || dict[l].has(`${base}.other`))) {
              warnings['plurals chosen by hand'].push(`${where} ${key}`);
            }
          }
        }
      }
    }

    // A key and its English side by side, handed to a function of the page's own or kept in a list:
    // fail('SaveCode', err, 'a.b', 'English {detail}') or ['a.b', 'English'].
    const items = ts.isCallExpression(node) ? node.arguments : ts.isArrayLiteralExpression(node) ? node.elements : [];
    if (!(ts.isCallExpression(node) && CALLS.has(node.expression.name?.text ?? node.expression.text))) {
      for (let i = 0; i + 1 < items.length; i++) {
        const [key, english] = [text(items[i]), text(items[i + 1])];
        if (!key || !english || !/^[a-z]\w*(\.\w+)+$/i.test(key)) continue;
        // Two keys side by side are a list of keys: English has a space in it.
        if (/ /.test(english)) addUse(key, { where: at(source, file, node), file: name, counted: false, english, vars: null });
      }
    }

    // A message in a table: { key: 'a.b', en: 'English' }, counted when it has a `count`.
    if (ts.isObjectLiteralExpression(node)) {
      const get = (wanted) => node.properties.find((p) => p.name?.getText() === wanted);
      const key = get('key') ?? get('labelKey');
      const value = key && ts.isPropertyAssignment(key) ? text(key.initializer) : null;
      const english = get('en');
      if (value?.includes('.') && english) {
        addUse(value, {
          where: at(source, file, node), file: name, counted: !!get('count'), vars: null,
          english: ts.isPropertyAssignment(english) ? text(english.initializer) : null,
        });
      }
    }
    ts.forEachChild(node, walk);
  })(source);
}

// ─── The checks ─────────────────────────────────────────────────────────────

for (const [lang, other] of [['fr', 'sw'], ['sw', 'fr']]) {
  for (const key of dict[lang].keys()) if (!dict[other].has(key)) fail(`${key}: in ${lang} and not in ${other}`);
}

for (const [key, list] of [...uses].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const counted = list.find((u) => u.counted);
  const plain = list.find((u) => !u.counted);
  for (const lang of ['fr', 'sw']) {
    if (plain && !dict[lang].has(key) && !NO_ENTRY.has(key)) fail(`${key}: no ${lang} entry (${plain.where})`);
    if (counted) {
      if (!dict[lang].has(`${key}.one`)) fail(`${key}.one: no ${lang} entry (${counted.where})`);
      if (!dict[lang].has(`${key}.other`) && !dict[lang].has(`${key}.many`)) fail(`${key}.other: no ${lang} entry (${counted.where})`);
    }
  }

  const said = new Set(list.map((u) => u.english).filter((e) => e !== null));
  if (said.size > 1) warnings['keys with two English texts'].push(`${key} ${list.map((u) => u.where).join(' ')}`);

  for (const use of list) {
    // `en.ts` wins over the text at the call, for a sentence without a count.
    const english = (use.counted ? undefined : dict.en.get(key)) ?? use.english;
    if (english === null) continue;
    const wanted = tokens(english);
    const filled = use.vars && !FILLED_LATER.has(use.file) && !SPLIT_AT_TOKEN.has(key) ? [...use.vars, ...(use.counted ? ['n'] : [])] : null;
    const check = (label, value, mayDrop) => {
      const has = tokens(value);
      const extra = has.filter((token) => !wanted.includes(token) && !(use.counted && token === 'n'));
      const lost = mayDrop ? [] : wanted.filter((token) => !has.includes(token));
      if (extra.length) fail(`${label}: has {${extra.join('}, {')}} and the English does not (${use.where})`);
      if (lost.length) fail(`${label}: lost {${lost.join('}, {')}} (${use.where})`);
      const empty = filled ? has.filter((token) => !filled.includes(token)) : [];
      if (empty.length) fail(`${label}: {${empty.join('}, {')}} is not filled (${use.where})`);
    };
    check(`${key} (en)`, english, true);
    for (const lang of ['fr', 'sw']) {
      for (const form of use.counted ? FORMS.map((f) => `${key}.${f}`) : [key]) {
        const value = dict[lang].get(form);
        if (value !== undefined) check(`${form} (${lang})`, value, use.counted && /\.(zero|one)$/.test(form));
      }
    }
  }
}

for (const key of dict.fr.keys()) {
  const base = key.replace(/\.(zero|one|other|many)$/, '');
  if (!named.has(key) && !named.has(base) && !prefixes.some((p) => key.startsWith(p))) warnings['entries not named in src'].push(key);
}

for (const [what, list] of Object.entries(warnings)) {
  if (!list.length) continue;
  console.log(`WARN: ${what}: ${list.length}${showAll ? '' : ' (--all lists them)'}`);
  if (showAll) for (const line of list) console.log(`  ${line}`);
}
console.log(`${uses.size} keys used; fr ${dict.fr.size}, sw ${dict.sw.size}, en.ts ${dict.en.size}.`);
console.log(failed ? 'RESULT: I18N FAIL' : 'RESULT: I18N OK');
process.exit(failed ? 1 : 0);
