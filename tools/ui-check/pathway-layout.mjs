#!/usr/bin/env node
/*
 * pathway-layout.mjs: layout and type budgets of the issue pathway pages (PLAN.md section 7, W0-6).
 *
 * README
 * ------
 * Opens each issue page at 360x740, 390x844 and 1280x800, measures it, prints a table, writes a JSON
 * file, and exits 1 when a budget is broken (2 when it could not run).
 *
 *   node tools/ui-check/pathway-layout.mjs --issues tools/ui-check/pathway-layout.example.json
 *
 *   --base <url>           app to open (default http://localhost:5173)
 *   --issues <file>        JSON list of issue pages (required), see below
 *   --out <file>           JSON result (default pathway-layout-result.json in the current folder)
 *   --widths <list>        default 360x740,390x844,1280x800
 *   --lang <list>          default en,fr (also sw)
 *   --theme <light|dark>   default light
 *   --shots <dir>          also save a full-screen picture of each page
 *
 * Sessions. The app shows the sign-in page without a session, in demo mode too.
 *   (nothing)              only if EVERY issue is a demo page: a pretend session. The dev server's
 *                          src/services/ibc.ts is rewritten in the browser so that resuming succeeds,
 *                          and all node calls are blocked. No node is needed. Dev server only.
 *                          The verification list is read from the network even on demo pages, so
 *                          src/services/verificationRegistry.ts is rewritten too: it answers as a
 *                          network with no verification contract yet (nobody verified). Without it
 *                          the box waits for the reader's trust and stays grey where the community's
 *                          Vote rule is "verified" (the Problem and Mandate demo issues).
 *   --storage-state <f>    a Playwright storageState file. It cannot hold the app's signing key (a
 *                          non-extractable key in IndexedDB), so on a real node use one of these:
 *   --profile <dir>        a Chromium user-data folder in which a person has signed in
 *   --setup <file.mjs>     `export default async ({ context, page, base }) => {}`, run once per
 *                          context before the pages (sign in here, for example with a virtual
 *                          authenticator)
 * The script presses nothing: it opens pages and reads them.
 *
 * Issues file
 *   { "issues": [ { "stage": "problem" | "discussion" | "proposals" | "vote" | "mandate",
 *                   "url": "/initiative/…",           // or "demo": "<title of a demo issue>"
 *                   "name": "label in the table",     // optional
 *                   "person": "member" | "author",    // optional; data-person on the box wins
 *                   "absent": ["box-action"] } ] }    // parts this page rightly lacks (tied vote, …)
 *   "demo": "<title>" is looked up among the seeded demo issues (their ids change on every seeding);
 *   "path": "/discussion" may go with it to open a sub-page.
 *
 * Hooks the issue page carries (wave 1 builders: add these)
 *   data-pathway="h1"          the issue title, the page's only h1
 *   data-pathway="steps"       the step row (IssueSteps), its outer element
 *   data-pathway="box"         the now/next box, its outer element; also data-person="author" for
 *                              someone who can move the issue, else data-person="member"
 *   data-pathway="box-action"  the box's one primary button or link ("Second it", "Add a cause", …)
 *   data-pathway="first-item"  the first content item: first cause (Causes), first solution
 *                              (Solutions), the decision of the mandate record (Mandate); on the
 *                              Vote page the first solution of the ballot, if the page shows one.
 *                              Put it on the first one only (the first visible match is taken).
 * Where a hook is missing, today's markup is used (FALLBACKS below); a hook always wins. The "from"
 * column says which was used: "hook", "today" or "-" (not found).
 *
 * What is checked (y is the top of the element with nothing scrolled)
 *   On a demo page every y is measured from the bottom of the demo notice ("Demo: sample data…",
 *   DemoNotice) above the app bar, as if it were not there: a real page has no notice, and the
 *   budgets are a real page's. The fold stays the window's bottom. The "demo" column gives the
 *   height taken off (0 on a real page).
 *   every page     one visible h1; at most 6 family+size+weight combinations of visible text in
 *                  `main`, at most 10 counting colour too
 *   390x844        h1 100, steps 290, box top 340, box action 440, first item: cause 600, solution
 *                  660, mandate decision 600. At Problem the problem text stands in full above the
 *                  steps, so there "Second it" 560 replaces steps, box top and box action.
 *   360x740        box action fully visible and (Causes) the first cause starting, without
 *                  scrolling, above any bar fixed to the bottom; h1 at most 3 lines for a title of
 *                  up to 70 characters
 *   360 and 390    box height at most 240 px (en), 280 (fr, sw); author 330 / 370
 * A part that the stage must have and that is not found fails, unless listed in "absent".
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import path from 'node:path';

const require = createRequire(import.meta.url);

const BUDGET = {
  h1Count: 1,
  styles: 6,
  stylesWithColour: 10,
  top390: { h1: 100, steps: 290, box: 340, 'box-action': 440 },
  problemSecondIt390: 560,
  firstItem390: { discussion: 600, proposals: 660, mandate: 600 },
  boxHeight: { member: { en: 240, fr: 280, sw: 280 }, author: { en: 330, fr: 370, sw: 370 } },
  h1Lines360: 3,
  h1LinesTitleLength: 70,
  foldPeek: 24,
};

const PARTS = ['h1', 'steps', 'box', 'box-action', 'first-item'];
const REQUIRED = {
  problem: ['h1', 'steps', 'box', 'box-action'],
  discussion: ['h1', 'steps', 'box', 'box-action', 'first-item'],
  proposals: ['h1', 'steps', 'box', 'box-action', 'first-item'],
  vote: ['h1', 'steps', 'box', 'box-action'],
  mandate: ['h1', 'steps', 'box', 'first-item'],
};

// Today's markup (before wave 1). CSS module class names in a dev build are `_name_hash_line`.
// `scope` is the opened issue card on the community page, or `main` elsewhere.
const FALLBACKS = {
  h1: { css: ['h1'], anywhere: 'document' }, // today's issue card has no h1
  steps: { css: ['ol[aria-label]', '[class*="_stageNavRow_"]'] },
  box: { css: ['[class*="_engage_"]', '[class*="_activeStage_"]'] },
  'box-action': {
    problem: { text: /^(second it|j[’']appuie|liunge mkono)/i },
    discussion: { text: /^\W*(add a cause|ajouter une cause|ongeza sababu)/i },
    proposals: { text: /^\W*(add a solution|proposer une solution|ongeza suluhisho)/i },
    vote: { text: /^(go to the ballot|send my vote|envoyer mon vote|tuma kura yangu)/i },
    mandate: { text: /^(back this|soutenir ce|unga mkono)/i },
  },
  'first-item': {
    discussion: { css: ['[class*="_commentItem_"]', '[class*="_causeLine_"]'], anywhere: true },
    proposals: { css: ['[class*="_solution_"]'] },
    vote: { css: ['[class*="_sol_"]'] },
    mandate: { css: ['[class*="_mandateTitle_"]'] },
  },
};

function die(message) {
  console.error(message);
  process.exit(2);
}

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:5173' },
    issues: { type: 'string' },
    out: { type: 'string', default: 'pathway-layout-result.json' },
    widths: { type: 'string', default: '360x740,390x844,1280x800' },
    lang: { type: 'string', default: 'en,fr' },
    theme: { type: 'string', default: 'light' },
    shots: { type: 'string' },
    'storage-state': { type: 'string' },
    profile: { type: 'string' },
    setup: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (args.help) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(0);
}
if (!args.issues) die('Give --issues <file> (see --help).');

const base = args.base.replace(/\/$/, '');
let issues;
try {
  issues = JSON.parse(readFileSync(args.issues, 'utf8')).issues;
} catch (error) {
  die(`Cannot read ${args.issues}: ${error.message}`);
}
if (!issues?.length) die('No "issues" in the issues file.');
for (const issue of issues) {
  if (!REQUIRED[issue.stage]) die(`Unknown stage "${issue.stage}".`);
  if (!issue.url && !issue.demo) die(`An issue at ${issue.stage} has neither "url" nor "demo".`);
}
const widths = args.widths.split(',').map((w) => w.split('x').map(Number));
const langs = args.lang.split(',');
const isDemoIssue = (issue) => !!issue.demo || /[?&]demo=true/.test(issue.url);
const fakeSession = !args['storage-state'] && !args.profile && !args.setup;
if (fakeSession && !issues.every(isDemoIssue)) die('Real pages need --storage-state, --profile or --setup.');

const { chromium } = require('playwright');

/** A browser context for one size and language, signed in as the options say. */
async function openContext(browser, width, height, lang) {
  const options = { viewport: { width, height }, colorScheme: args.theme, reducedMotion: 'reduce' };
  if (args['storage-state']) options.storageState = args['storage-state'];
  const context = args.profile
    ? await chromium.launchPersistentContext(args.profile, options)
    : await browser.newContext(options);
  await context.addInitScript(([locale, theme, fake]) => {
    localStorage.setItem('gloki.locale', locale);
    localStorage.setItem('gloki.theme', theme);
    if (fake) {
      localStorage.setItem('user', JSON.stringify({
        publicKey: '0x00000000000000000000000000000000000000aa',
        serverUrl: 'http://node.invalid',
      }));
    }
  }, [lang, args.theme, fakeSession]);
  if (fakeSession) {
    await context.route((url) => url.pathname.startsWith('/ibc/') || url.hostname === 'node.invalid', (route) => route.abort());
    await context.route(/\/src\/services\/ibc\.ts(\?|$)/, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const patched = source
        .replace(/async function resume\([^)]*\)\s*\{/, (m) => `${m} return true;`)
        .replace(/async function myContracts\([^)]*\)\s*\{/, (m) => `${m} return [];`);
      if (patched === source) die('The pretend session no longer fits src/services/ibc.ts.');
      await route.fulfill({ response, body: patched });
    });
    await context.route(/\/src\/services\/verificationRegistry\.ts(\?|$)/, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const patched = source
        .replace(/export function getRegistryStatus\(\)[^{]*\{/, (m) => `${m} return Promise.resolve(EMPTY_STATUS);`);
      if (patched === source || !/const EMPTY_STATUS\b/.test(source)) {
        die('The pretend session no longer fits src/services/verificationRegistry.ts.');
      }
      await route.fulfill({ response, body: patched });
    });
  }
  const page = context.pages()[0] ?? (await context.newPage());
  if (args.setup) {
    const setup = (await import(pathToFileURL(path.resolve(args.setup)).href)).default;
    await setup({ context, page, base });
  }
  return { context, page };
}

/** Waits until the text of the page has stayed the same for a second (20 s at most). */
async function settle(page) {
  await page.waitForLoadState('load');
  let last = null;
  let same = 0;
  for (let i = 0; i < 80 && same < 4; i += 1) {
    await page.waitForTimeout(250);
    const now = await page.evaluate(() => document.body.innerText);
    same = now === last && now.trim().length > 40 ? same + 1 : 0;
    last = now;
  }
}

/** The address of a demo issue by its title, from the demo layer's storage in this browser. */
async function demoUrl(page, title) {
  const find = () => page.evaluate((wanted) => {
    const read = (key) => JSON.parse(localStorage.getItem(key) ?? 'null');
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('gloki_demo_state_'));
    const id = keys.filter((k) => read(k)?.details?.title === wanted).map((k) => k.slice('gloki_demo_state_'.length))[0];
    if (!id) return null;
    const community = keys.find((k) => JSON.stringify(read(k)?.collaborations ?? '').includes(`"${id}"`));
    return community ? `/initiative/local/local/${community.slice('gloki_demo_state_'.length)}/${id}?demo=true` : null;
  }, title);
  let url = page.url().startsWith(base) ? await find() : null;
  if (!url) {
    await page.goto(`${base}/identity/communities?demo=true`);
    await settle(page);
    url = await find();
  }
  if (!url) throw new Error(`No demo issue titled "${title}".`);
  return url;
}

/** Runs in the page. */
function measure({ stage, fallbacks, parts }) {
  // Positions are taken with nothing scrolled (the body, not the window, is the scroll element).
  for (const el of [document.documentElement, document.body, ...document.querySelectorAll('*')]) {
    if (el.scrollTop) el.scrollTop = 0;
  }
  window.scrollTo(0, 0);

  const main = document.querySelector('main') ?? document.body;
  const scope = main.querySelector('[class*="_cardWrap_"][tabindex="-1"]') ?? main;
  // The demo notice above the app bar: positions are taken from its bottom (see the README).
  const notice = [...document.querySelectorAll('aside[role="note"][class*="_demo_"]')]
    .find((el) => !main.contains(el) && el.getBoundingClientRect().top <= 0.5);
  const offset = notice ? Math.round(notice.getBoundingClientRect().bottom) : 0;
  const visible = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1; // 1 px boxes are the screen-reader-only text
  };
  const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  const first = (list) => [...list].filter(visible)
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];

  const found = {};
  const elements = {};
  for (const part of parts) {
    let el = first(document.querySelectorAll(`[data-pathway="${part}"]`));
    let from = el ? 'hook' : '-';
    const fallback = fallbacks[part] && (fallbacks[part][stage] ?? (fallbacks[part].css ? fallbacks[part] : null));
    if (!el && fallback) {
      const root = fallback.anywhere === 'document' ? document : fallback.anywhere ? main : scope;
      for (const css of fallback.css ?? []) {
        el = first(root.querySelectorAll(css));
        if (el) break;
      }
      if (!el && fallback.text) {
        const re = new RegExp(fallback.text.source, fallback.text.flags);
        el = first([...root.querySelectorAll('button, a, [role="button"]')]
          .filter((b) => re.test(clean(b.getAttribute('aria-label') || b.innerText))));
      }
      if (el) from = 'today';
    }
    if (!el) {
      found[part] = { from };
      continue;
    }
    elements[part] = el;
    const r = el.getBoundingClientRect();
    found[part] = {
      from,
      top: Math.round(r.top) - offset,
      bottom: Math.round(r.bottom) - offset,
      height: Math.round(r.height),
      text: clean(el.innerText).slice(0, 60),
    };
  }

  // Text styles in main.
  const plain = new Map();
  const coloured = new Set();
  const add = (el, sample) => {
    const cs = getComputedStyle(el);
    const family = cs.fontFamily.split(',')[0].replace(/["']/g, '');
    const key = `${family} ${cs.fontSize} ${cs.fontWeight}`;
    const entry = plain.get(key) ?? { n: 0, sample: clean(sample).slice(0, 30) };
    entry.n += 1;
    plain.set(key, entry);
    coloured.add(`${key} ${cs.color}`);
  };
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || el.closest('option, script, style') || !visible(el)) continue;
    add(el, node.textContent);
  }
  for (const el of main.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="range"]), textarea, select')) {
    if (visible(el)) add(el, el.value || el.placeholder || el.tagName);
  }

  const h1s = [...document.querySelectorAll('h1')].filter(visible).map((el) => clean(el.innerText));
  let h1Lines = null;
  if (elements.h1) {
    const cs = getComputedStyle(elements.h1);
    const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
    const inner = elements.h1.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    h1Lines = Math.round(inner / line);
  }

  // The first pixel covered by a bar fixed to the bottom of the window.
  let fold = window.innerHeight;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom >= window.innerHeight - 1 && r.width > window.innerWidth / 2 && r.height < window.innerHeight * 0.4) {
      fold = Math.min(fold, Math.round(r.top));
    }
  }

  return {
    parts: found,
    demoOffset: offset,
    person: elements.box?.dataset.person ?? null,
    h1s,
    h1Lines,
    fold,
    hasMain: !!document.querySelector('main'),
    styles: plain.size,
    stylesWithColour: coloured.size,
    styleList: [...plain].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k} x${v.n} "${v.sample}"`),
  };
}

/** The budgets that one measured page breaks. */
function check(issue, width, lang, m) {
  const failures = [];
  const over = (what, value, limit) => {
    if (value > limit) failures.push(`${what} ${value} > ${limit}`);
  };
  if (m.h1s.length !== BUDGET.h1Count) failures.push(`h1 count ${m.h1s.length}, must be ${BUDGET.h1Count}`);
  over('text styles', m.styles, BUDGET.styles);
  over('text styles with colour', m.stylesWithColour, BUDGET.stylesWithColour);
  if (width >= 768) return failures;

  const absent = new Set(issue.absent ?? []);
  for (const part of REQUIRED[issue.stage]) {
    if (!absent.has(part) && m.parts[part].from === '-') failures.push(`${part} not found`);
  }
  const at = (part) => m.parts[part]?.top;
  const person = m.person ?? issue.person ?? 'member';
  if (m.parts.box.height !== undefined) {
    over('box height', m.parts.box.height, (BUDGET.boxHeight[person] ?? BUDGET.boxHeight.member)[lang] ?? BUDGET.boxHeight.member.fr);
  }
  if (width === 390) {
    for (const [part, limit] of Object.entries(BUDGET.top390)) {
      if (issue.stage === 'problem' && part !== 'h1') continue;
      if (at(part) !== undefined) over(`${part} top`, at(part), limit);
    }
    if (issue.stage === 'problem' && at('box-action') !== undefined) {
      over('"Second it" top', at('box-action'), BUDGET.problemSecondIt390);
    }
    const firstLimit = BUDGET.firstItem390[issue.stage];
    if (firstLimit && at('first-item') !== undefined) over('first item top', at('first-item'), firstLimit);
  }
  if (width === 360) {
    const action = m.parts['box-action'];
    if (action.bottom !== undefined) over('box action below the fold: bottom', action.bottom, m.fold);
    if (issue.stage === 'discussion' && at('first-item') !== undefined) {
      over('first cause below the fold: top', at('first-item'), m.fold - BUDGET.foldPeek);
    }
    const length = (m.h1s[0] ?? '').length;
    if (m.h1Lines && length <= BUDGET.h1LinesTitleLength) over('h1 lines', m.h1Lines, BUDGET.h1Lines360);
  }
  return failures;
}

function table(rows) {
  const head = ['page', 'size', 'lang', 'demo', 'h1#', 'h1', 'steps', 'box', 'box end', 'action', 'first', 'styles', '+colour', 'h1 ln', 'from', 'broken'];
  const cell = (v) => (v === undefined || v === null ? '-' : String(v));
  const lines = rows.map((r) => (r.error
    ? [r.name, r.size, r.lang, ...Array(12).fill('-'), `ERROR ${r.error}`]
    : [
      r.name, r.size, r.lang, r.demoOffset, r.h1s.length,
      r.parts.h1.top, r.parts.steps.top, r.parts.box.top, r.parts.box.bottom,
      r.parts['box-action'].top, r.parts['first-item'].top,
      r.styles, r.stylesWithColour, r.h1Lines,
      // one letter per part in PARTS order: h = hook, t = today's markup, - = not found
      PARTS.map((p) => r.parts[p].from[0]).join(''),
      r.failures.length,
    ].map(cell)));
  const widest = head.map((h, i) => Math.max(h.length, ...lines.map((l) => (i === head.length - 1 ? 0 : l[i].length))));
  for (const line of [head, ...lines]) console.log(line.map((v, i) => v.padEnd(widest[i])).join('  ').trimEnd());
}

const rows = [];
if (args.shots) mkdirSync(args.shots, { recursive: true });
const browser = args.profile ? null : await chromium.launch();
try {
  for (const [width, height] of widths) {
    for (const lang of langs) {
      const { context, page } = await openContext(browser, width, height, lang);
      for (const issue of issues) {
        const name = issue.name ?? issue.stage;
        const row = { name, stage: issue.stage, size: `${width}x${height}`, lang };
        try {
          const url = issue.url ?? (await demoUrl(page, issue.demo)).replace('?', `${issue.path ?? ''}?`);
          await page.goto(new URL(url, `${base}/`).href);
          await settle(page);
          Object.assign(row, await page.evaluate(measure, {
            stage: issue.stage,
            parts: PARTS,
            fallbacks: serialisable(FALLBACKS),
          }));
          row.url = page.url();
          if (!(await page.evaluate(() => localStorage.getItem('user')))) throw new Error('no session: the sign-in page is showing');
          row.failures = check(issue, width, lang, row);
          if (args.shots) await page.screenshot({ path: path.join(args.shots, `${name}-${width}-${lang}.png`.replace(/[^\w.-]+/g, '_')) });
        } catch (error) {
          row.error = String(error.message ?? error).split('\n')[0];
        }
        rows.push(row);
      }
      await context.close();
    }
  }
} finally {
  await browser?.close();
}

/** Regular expressions do not cross into the page: send their source and flags. */
function serialisable(value) {
  if (value instanceof RegExp) return { source: value.source, flags: value.flags };
  if (Array.isArray(value)) return value.map(serialisable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialisable(v)]));
  }
  return value;
}

table(rows);
const broken = rows.filter((r) => r.failures?.length);
const errors = rows.filter((r) => r.error);
for (const r of broken) console.log(`\n${r.name} ${r.size} ${r.lang}: ${r.failures.join('; ')}`);
writeFileSync(args.out, `${JSON.stringify({ base, budgets: BUDGET, pages: rows }, null, 1)}\n`);
console.log(`\n${rows.length} pages, ${broken.length} over budget, ${errors.length} not measured. JSON: ${args.out}`);
process.exit(errors.length ? 2 : broken.length ? 1 : 0);
