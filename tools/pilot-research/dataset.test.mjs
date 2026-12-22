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
import { MISSING, buildDataset, exportProblems } from './dataset.mjs';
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
  v: 2, code, round: '0x12AB', consentVersion: 'approved-1', surveyVersion: 'draft-2', lang: 'fr', order: 'approval-first',
  ballots: { approval: [3, 7], quadratic: { 3: 4, 7: 3 }, time: { approval: 'under-30s', quadratic: '2m-5m' }, returns: { approval: 2, quadratic: 0 }, edited: { approval: true, quadratic: false }, explainerOpened: false },
  survey: { knows_approval: 'one', knows_quadratic: 'six', express_approval: 5, prefer_method: 'none', most_wanted: 7 },
  ...over,
});
const lines = (...texts) => [{ name: 'r', text: texts.join('\n') }];
const codesOf = (files) => readCsv(files['paired.csv']).map((r) => r.code);
const A = 'CDFGHJKM', B = 'NPQRTVWX', C = '34679CDF';

test('the tables hold the totals, ranks and winner of the rules', () => {
  const { files } = buildDataset(round({ cast: { approval: 4, quadratic: 2 } }), []);
  const [r] = readCsv(files['round.csv']);
  assert.equal(r.title, 'Peace, "now"\nor later');
  assert.equal(r.round_id, 'round:0x12AB'); // bare, R would read a number
  assert.deepEqual([r.synthetic, r.approval_cast, r.approval_counted, r.winner_draft_id, r.tie_broken_by, r.records], ['FALSE', '4', '3', '7', 'comparison', '0']);
  const p = readCsv(files['proposals.csv']);
  assert.deepEqual(p.map((d) => [d.draft_id, d.written_order, d.approval_total, d.approval_rank, d.quadratic_total, d.quadratic_rank, d.won, d.text]),
    [['3', '1', '2', '1', '4', '2', 'FALSE', 'not_recorded'], ['7', '2', '2', '1', '8', '1', 'TRUE', 'One.\n\n"Two."']]);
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

test('a record becomes one row, and a missing value says why', () => {
  const { files } = buildDataset(round(), lines(
    recordAsText(record(B, { survey: undefined, ballots: { approval: [], quadratic: null, time: {}, returns: {}, edited: {}, explainerOpened: false } })),
    `my code: ${recordAsText(record(A))}`,
    recordAsText(record(C, { ballots: undefined })),
    '',
  ));
  const [c, a, b] = readCsv(files['paired.csv']);
  assert.deepEqual([a.code, a.approval_draft_3, a.quadratic_draft_7, a.time_quadratic, a.returns_approval, a.edited_approval, a.edited_quadratic, a.explainer_opened, a.express_approval, a.app_easy, a.prefer_method, a.most_wanted],
    ['CDFG-HJKM', '1', '3', '2m-5m', '2', 'TRUE', 'FALSE', 'FALSE', '5', 'not_answered', 'none', '7']);
  assert.deepEqual([a.knows_approval, a.knows_approval_right, a.knows_quadratic, a.knows_quadratic_right, c.accept_outcome], ['one', 'TRUE', 'six', 'FALSE', 'not_answered']);
  assert.deepEqual([b.shared_ballots, b.shared_survey, b.approval_draft_3, b.quadratic_draft_3, b.time_approval, b.edited_approval, b.explainer_opened, b.express_approval, b.knows_approval_right],
    ['TRUE', 'FALSE', '0', 'not_applicable', 'not_recorded', 'not_recorded', 'not_recorded', 'not_shared', 'not_shared']);
  assert.deepEqual([c.shared_ballots, c.approval_draft_3, c.quadratic_draft_3, c.time_approval, c.returns_approval, c.explainer_opened], ['FALSE', ...Array(5).fill('not_shared')]);
  for (const col of ['device', 'interview']) assert.ok(!(col in a), col);
});

const text = (code) => recordAsText(record(code));
const wrap = (value, width) => value.match(new RegExp(`.{1,${width}}`, 'g'));
/** What survey tools, spreadsheets and mail programs make of a text. */
const EXPORTS = {
  'a CSV with other columns, quoted': `"id","submitted","record"\r\n"1","2027-05-30 10:00","${text(A)}"\r\n"2","2027-05-30, late","${text(B)}"\r\n`,
  'a CSV with other columns, unquoted': `id,record,submitted\n1,${text(A)},2027-05-30\n2,${text(B)},2027-05-31\n`,
  'a CSV with semicolons': `id;record;submitted\r\n1;${text(A)};x\r\n2;"${text(B)}";y\r\n`,
  'tabs': `id\trecord\tsubmitted\n1\t${text(A)}\tx\n2\t${text(B)}\ty\n`,
  'two records on one line': `${text(A)},${text(B)}`,
  'texts wrapped over lines': `${wrap(text(A), 76).join('\n')}\n\n${wrap(text(B), 60).join('\r\n')}\n`,
  'a wrapped text in a quoted cell': `id,record\n1,"${wrap(text(A), 70).join('\n')}"\n2,"${wrap(text(B), 70).join('\n')}"\n`,
  'a mail, quoted and wrapped': `> ${wrap(text(A), 70).join('\n> ')}\n>\n${wrap(text(B), 74).join('=\r\n')}`,
  'texts cut into quoted pieces': `"${wrap(text(A), 100).join('"\n"')}"\n"${wrap(text(B), 100).join('" "')}"`,
  'spaces where the breaks were': `${wrap(text(A), 72).join(' ')}\n${wrap(text(B), 72).join('  ')}`,
};
for (const [name, source] of Object.entries(EXPORTS)) {
  test(`records are read from ${name}`, () => {
    const { files, report } = buildDataset(round(), [{ name: 'export', text: source }]);
    assert.deepEqual(codesOf(files), [showCode(A), showCode(B)]);
    assert.ok(report.every((l) => l.includes('no record text')), report.join('\n'));
  });
}

test('a cut or changed record is reported with its code, and never lost in silence', () => {
  const whole = text(A);
  const cuts = {
    'the end is missing': whole.slice(0, -20),
    'a cell of 255 characters': whole.slice(0, 255),
    'one letter changed': whole.replace(/.(?=\.[0-9a-f]{8}$)/, (c) => (c === 'A' ? 'B' : 'A')),
  };
  for (const [name, cut] of Object.entries(cuts)) {
    const { records, report } = buildDataset(round(), [{ name: 'e.csv', text: `id,record\n1,"${cut}"\n2,"${text(B)}"\n` }]);
    assert.equal(records, 1, name);
    const line = report.find((l) => l.startsWith('e.csv, line 2:'));
    assert.ok(line?.includes('damaged') && line.includes(showCode(A)), `${name}: ${report.join('\n')}`);
  }
  // Nothing readable but the name of the format: still a line in the report, and in the codebook.
  const { report, files } = buildDataset(round(), lines('GLOKI-RECORD.2.eyJ'));
  assert.match(report.join(), /r, line 1: left out: damaged/);
  assert.match(files['codebook.md'], /\| Records received \| 1 \|\n\| Left out: damaged/);
});

test('the codebook names the reason codes and every column for a program too', () => {
  const { files } = makeSample();
  const rows = readCsv(files['codebook.csv']);
  const cols = Object.entries(files).filter(([n]) => n.endsWith('.csv') && n !== 'codebook.csv').flatMap(([n, t]) => Object.keys(readCsv(t)[0]).map((c) => `${n}/${c}`));
  assert.deepEqual(rows.map((r) => `${r.table}/${r.column}`), cols);
  const item = rows.find((r) => r.column === 'effort_quadratic');
  assert.ok(item.question_en && item.question_fr && item.question_sw && item.source);
  assert.match(item.answers_en, /^1 = .*; 9 = /);
  assert.match(rows.find((r) => r.column === 'knows_quadratic').right_answer, /\S/);
  for (const word of Object.keys(MISSING)) assert.ok(files['codebook.md'].includes(`| \`${word}\` |`), word);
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
    recordAsText(record('9CDFGHJK', { survey: { most_wanted: 4 } })), // nor here
    good.slice(0, -1),
    'hello',
  ));
  assert.equal(records, 1);
  assert.equal(report.length, 10);
  for (const [i, why] of [[2, 'the same record again'], [3, 'different content'], [4, 'different content'], [5, 'another round'], [6, 'draft of the consent'], [7, 'do not fit'], [8, 'do not fit'], [9, 'do not fit'], [10, 'damaged']]) {
    assert.ok(report.some((l) => l.startsWith(`r, line ${i}:`) && l.includes(why)), `line ${i}: ${why}`);
  }
  assert.ok(report.includes('r: no record text on line 11'));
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

test('a method nobody used gives a reason, not zero', () => {
  const { files } = buildDataset(round({ ballots: { approval: [[1, 0]], quadratic: [] } }), []);
  assert.deepEqual(readCsv(files['proposals.csv']).map((p) => [p.quadratic_total, p.quadratic_rank]), [Array(2).fill('not_applicable'), Array(2).fill('not_applicable')]);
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
  for (const name of Object.keys(files).filter((n) => n.endsWith('.csv') && n !== 'codebook.csv')) {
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
    // As a spreadsheet saves "Unicode text".
    writeFileSync(join(dir, 'records', 'b.txt'), Buffer.from(`\ufeffid\trecord\r\n1\t${recordAsText(record(B))}\r\n`, 'utf16le'));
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
  const texts = [readFileSync(join(here, 'README.md'), 'utf8'), makeSample().files['codebook.md'], makeSample().files['codebook.csv']];
  for (const text of texts) {
    assert.doesNotMatch(text.replace(/(approval|quadratic)-first/g, ''), /\b(mandates?|DAO|blockchain|secure|anonym\w*|verified humans|first|GDPR)\b|[–—]| - (?!`)/i);
  }
});
