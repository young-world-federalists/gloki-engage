// Tests of the dataset builder: node --test "tools/pilot-research/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_RECORD, DEMO_ROUND, record as demoRecord, setDemoPhase, twoBallots } from '../../src/services/demo/pilot/index.ts';
import { PEOPLE } from '../../src/services/demo/pilot/people.ts';
import { parseRecordText, recordAsText, showCode } from '../../src/services/pilot/researchCore.ts';
import { buildDataset, exportProblems } from './dataset.mjs';
import { makeSample } from './sample.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** A strict RFC 4180 reader, written apart from the writer. */
function readCsv(text) {
  assert.ok(text.endsWith('\r\n'));
  const rows = [];
  let row = [], i = 0;
  while (i < text.length) {
    let value = '';
    if (text[i] === '"') {
      for (i++; ; i++) {
        assert.ok(i < text.length, 'a quote is never closed');
        if (text[i] === '"') { if (text[i + 1] !== '"') { i++; break; } i++; }
        value += text[i];
      }
    } else {
      while (text[i] !== ',' && text[i] !== '\r') { assert.ok(!'"\n'.includes(text[i])); value += text[i++]; }
    }
    row.push(value);
    if (text[i] === ',') { i++; continue; }
    assert.equal(text.slice(i, i + 2), '\r\n');
    i += 2;
    rows.push(row);
    row = [];
  }
  const [head, ...body] = rows;
  assert.equal(new Set(head).size, head.length);
  for (const name of head) assert.match(name, /^[a-z][a-z0-9_]*$/); // names R keeps as they are
  for (const r of body) assert.equal(r.length, head.length);
  return body.map((r) => Object.fromEntries(head.map((name, k) => [name, r[k]])));
}

const round = (over = {}) => ({
  format: 'pilot-round-export', v: 1, synthetic: false,
  round: { id: '0x12AB', title: 'Peace, "now"\nor later', decides: 'approval', credits: 25, eligible: 5, closesAt: '2027-05-28T16:00:00Z' },
  drafts: [{ id: 3, title: 'A, B', cosigners: 2 }, { id: 7, title: 'Plain', cosigners: 1, text: 'One.\n\n"Two."' }],
  ballots: { approval: [[0, 1], [1, 1], [1, 0]], quadratic: [[0, 5], [4, 3]] },
  ...over,
});

const record = (code, over = {}) => ({
  v: 1, code, round: '0x12AB', consentVersion: 'approved-1', surveyVersion: 'draft-1', lang: 'fr', device: 'phone', order: 'approval-first', interview: true,
  ballots: { approval: [3, 7], quadratic: { 3: 4, 7: 3 }, time: { approval: 'under-30s', quadratic: '2m-5m' }, changes: { approval: 2, quadratic: 0 }, explainerOpened: false },
  survey: { understood_approval: 5, prefer_method: 'none' },
  ...over,
});
const lines = (...texts) => texts.map((text, i) => ({ where: `r, line ${i + 1}`, text }));
const A = 'CDFGHJKM', B = 'NPQRTVWX', C = '34679CDF';

test('the tables hold the totals, ranks and winner of the rules', () => {
  const { files } = buildDataset(round({ cast: { approval: 4, quadratic: 2 } }), []);
  const [r] = readCsv(files['round.csv']);
  assert.equal(r.title, 'Peace, "now"\nor later');
  assert.equal(r.round_id, 'round:0x12AB'); // bare, R would read a number
  assert.deepEqual([r.synthetic, r.approval_cast, r.approval_counted, r.winner_draft_id, r.tie_broken_by, r.records], ['FALSE', '4', '3', '7', 'comparison', '0']);
  const p = readCsv(files['proposals.csv']);
  assert.deepEqual(p.map((d) => [d.draft_id, d.written_order, d.approval_total, d.approval_rank, d.quadratic_total, d.quadratic_rank, d.won, d.text]),
    [['3', '1', '2', '1', '4', '2', 'FALSE', 'NA'], ['7', '2', '2', '1', '8', '1', 'TRUE', 'One.\n\n"Two."']]);
});

test('ballots are numbered by content, so the order in the export leaves no trace', () => {
  const one = buildDataset(round(), []).files['ballots.csv'];
  const turned = round();
  turned.ballots.approval.reverse();
  turned.ballots.quadratic.reverse();
  assert.equal(buildDataset(turned, []).files['ballots.csv'], one);
  const rows = readCsv(one);
  assert.equal(rows.length, 3 * 2 + 2 * 2);
  assert.deepEqual(rows.filter((b) => b.method === 'quadratic').map((b) => [b.ballot, b.draft_id, b.value]), [['1', '3', '4'], ['1', '7', '3'], ['2', '3', '0'], ['2', '7', '5']]);
});

test('a record becomes one row, and what is not known is NA', () => {
  const { files } = buildDataset(round(), lines(
    recordAsText(record(B, { survey: undefined, ballots: { approval: [], quadratic: null, time: {}, changes: {}, explainerOpened: false } })),
    `my code: ${recordAsText(record(A))}`,
    '',
  ));
  const [a, b] = readCsv(files['paired.csv']);
  assert.deepEqual([a.code, a.approval_draft_3, a.quadratic_draft_7, a.time_quadratic, a.changes_quadratic, a.explainer_opened, a.understood_approval, a.app_easy, a.prefer_method, a.interview],
    ['CDFG-HJKM', '1', '3', '2m-5m', '0', 'FALSE', '5', 'NA', 'none', 'TRUE']);
  assert.deepEqual([b.shared_ballots, b.shared_survey, b.approval_draft_3, b.quadratic_draft_3, b.time_approval, b.explainer_opened, b.understood_approval],
    ['TRUE', 'FALSE', '0', 'NA', 'NA', 'NA', 'NA']);
});

test('records that cannot be used are left out and reported', () => {
  const good = recordAsText(record(A));
  const { report, records } = buildDataset(round(), lines(
    good,
    good, // the same again
    recordAsText(record(B)), recordAsText(record(B, { lang: 'en' })), // one code, two contents
    recordAsText(record(C, { round: '0xother' })),
    recordAsText(record('4679CDFG', { consentVersion: 'draft-1' })),
    recordAsText(record('679CDFGH', { ballots: { ...record(A).ballots, quadratic: { 3: 5, 7: 1 } } })), // 26 credits of 25
    recordAsText(record('79CDFGHJ', { ballots: { ...record(A).ballots, approval: [4] } })), // no such draft
    good.slice(0, -1),
    'hello',
  ));
  assert.equal(records, 1);
  assert.equal(report.length, 9);
  for (const [i, why] of [[2, 'the same record again'], [3, 'different content'], [4, 'different content'], [5, 'another round'], [6, 'draft of the consent'], [7, 'do not fit'], [8, 'do not fit'], [9, 'damaged'], [10, 'no record text']]) {
    assert.ok(report.some((l) => l.startsWith(`r, line ${i}:`) && l.includes(why)), `line ${i}: ${why}`);
  }
});

test('withdrawn codes are honoured as people type them', () => {
  const { records, report, files } = buildDataset(round(), lines(recordAsText(record(A)), recordAsText(record(B)), recordAsText(record(B))),
    [{ where: 'w, line 1', text: ` ${showCode(B).toLowerCase()} ` }, { where: 'w, line 2', text: C }, { where: 'w, line 3', text: 'please' }]);
  assert.equal(records, 1);
  for (const [name, text] of Object.entries(files)) assert.ok(!text.includes(showCode(B)), name);
  assert.equal(report.filter((l) => l.includes('withdrawn') && l.includes('left out')).length, 2);
  assert.ok(report.some((l) => l.startsWith('w, line 2') && l.includes('no record')));
  assert.ok(report.some((l) => l.startsWith('w, line 3') && l.includes('not a code')));
});

test('a method nobody used gives NA, not zero', () => {
  const { files } = buildDataset(round({ ballots: { approval: [[1, 0]], quadratic: [] } }), []);
  assert.deepEqual(readCsv(files['proposals.csv']).map((p) => [p.quadratic_total, p.quadratic_rank]), [['NA', 'NA'], ['NA', 'NA']]);
});

test('a wrong export is refused in words', () => {
  assert.deepEqual(exportProblems(round()), []);
  assert.equal(exportProblems(null).length, 1);
  assert.match(exportProblems(round({ ballots: { approval: [[2, 0]], quadratic: [[5, 1]] } })).join(' '), /other than 0 and 1.*spends more than 25/);
  assert.match(exportProblems(round({ ballots: { approval: [[1]], quadratic: [] } })).join(), /one whole number for each draft/);
  assert.match(exportProblems(round({ synthetic: undefined })).join(), /synthetic/);
  assert.throws(() => buildDataset({}, []), /cannot be used/);
});

test('the codebook describes every column and every survey item', () => {
  const { files } = makeSample();
  const book = files['codebook.md'];
  for (const name of ['round.csv', 'proposals.csv', 'ballots.csv', 'paired.csv']) {
    for (const col of Object.keys(readCsv(files[name])[0])) assert.ok(book.includes(`| \`${col}\` |`), `${name}: ${col}`);
  }
  assert.ok(!book.includes('undefined'));
});

test('the sample is marked synthetic everywhere and has the promised size', () => {
  const { files, data, report } = makeSample();
  assert.deepEqual(report, []);
  assert.deepEqual([data.round.eligible, data.ballots.approval.length, data.ballots.quadratic.length], [21, 19, 18]);
  assert.equal(readCsv(files['paired.csv']).length, 14);
  for (const name of Object.keys(files).filter((n) => n.endsWith('.csv'))) {
    for (const row of readCsv(files[name])) assert.equal(row.synthetic, 'TRUE');
  }
  assert.match(files['codebook.md'].split('\n')[2], /SYNTHETIC DATA/);
});

test('the sample is the round the demo shows: same drafts, same people, same result', async () => {
  const { files, data } = makeSample();
  setDemoPhase('published');
  const shown = await twoBallots.readResult(DEMO_ROUND);
  const { record } = await demoRecord.readPublicResult(DEMO_RECORD);
  const [r] = readCsv(files['round.csv']);
  assert.deepEqual([r.title, r.decides, r.eligible, r.winner_draft_id, r.tie_broken_by],
    [record.title, record.decides, String(shown.eligible), String(shown.winner), shown.tie.brokenBy]);
  assert.deepEqual([r.approval_counted, r.quadratic_counted], [String(shown.deciding.counted), String(shown.comparison.counted)]);
  assert.deepEqual(data.drafts.map(({ id, title, text }) => ({ id, title, body: text })), record.texts);
  for (const p of readCsv(files['proposals.csv'])) {
    assert.deepEqual([p.approval_total, p.approval_rank, p.quadratic_total, p.quadratic_rank],
      [shown.deciding.totals[p.draft_id], shown.deciding.rank[p.draft_id], shown.comparison.totals[p.draft_id], shown.comparison.rank[p.draft_id]].map(String));
  }
});

test('no name and no id of a sample person is in the sample, records included', () => {
  const { files, texts, data } = makeSample();
  const records = texts.map((text) => {
    const parsed = parseRecordText(text);
    assert.ok(parsed.ok);
    // Each record holds two ballots that are in the round.
    const { approval, quadratic } = parsed.record.ballots ?? {};
    const has = (method, row) => data.ballots[method].some((b) => JSON.stringify(b) === JSON.stringify(row));
    if (approval) assert.ok(has('approval', data.drafts.map((d) => Number(approval.includes(d.id)))));
    if (quadratic) assert.ok(has('quadratic', data.drafts.map((d) => quadratic[d.id] ?? 0)));
    return JSON.stringify(parsed.record);
  });
  for (const text of [...Object.values(files), ...records]) {
    assert.doesNotMatch(text, /demo-user|demo-pilot-(viewer|organizer)|0x[0-9a-f]{40}/i);
    for (const p of PEOPLE) assert.ok(!new RegExp(`\\b(${p.firstName}|${p.lastName})\\b`).test(text), `${p.firstName} ${p.lastName}`);
  }
});

test('the committed sample is what the generator makes', () => {
  const { files } = makeSample();
  assert.deepEqual(readdirSync(join(here, 'sample')).sort(), Object.keys(files).sort());
  for (const [name, text] of Object.entries(files)) assert.equal(readFileSync(join(here, 'sample', name), 'utf8'), text, name);
});

test('the command reads a folder of records and a withdrawal list', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pilot-research-'));
  try {
    mkdirSync(join(dir, 'records'));
    writeFileSync(join(dir, 'export.json'), JSON.stringify(round()));
    writeFileSync(join(dir, 'records', 'a.txt'), `${recordAsText(record(A))}\r\n`);
    writeFileSync(join(dir, 'records', 'b.txt'), recordAsText(record(B)));
    writeFileSync(join(dir, 'withdrawn.txt'), `${showCode(A)}\n`);
    const script = join(here, 'build-dataset.mjs');
    const said = execFileSync(process.execPath, [script, join(dir, 'export.json'), join(dir, 'records'), join(dir, 'out'), join(dir, 'withdrawn.txt')], { encoding: 'utf8' });
    assert.match(said, /a\.txt, line 1: left out .*withdrawn/);
    assert.deepEqual(readCsv(readFileSync(join(dir, 'out', 'paired.csv'), 'utf8')).map((r) => r.code), [showCode(B)]);
    writeFileSync(join(dir, 'export.json'), '{}');
    assert.equal(spawnSync(process.execPath, [script, join(dir, 'export.json'), join(dir, 'records'), join(dir, 'out')]).status, 1);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('README and codebook keep to the pilot’s words', () => {
  const texts = [readFileSync(join(here, 'README.md'), 'utf8'), makeSample().files['codebook.md']];
  for (const text of texts) {
    assert.doesNotMatch(text.replace(/(approval|quadratic)-first/g, ''), /\b(mandates?|DAO|blockchain|secure|anonym\w*|verified humans|first|GDPR)\b|[–—]| - (?!`)/i);
  }
});
