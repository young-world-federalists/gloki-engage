// Turns a finished round and the records people handed over into four tables
// and a codebook (README.md here). Pure functions: no files, no clock.
// The record format and the survey wording come from the app's own code, so
// the tools can never read a record differently from the way it was written.
import { parseRecordText, readCode, showCode } from '../../src/services/pilot/researchCore.ts';
import { methodResult, resultOf, quadraticProblem } from '../../src/services/pilot/rules.ts';
import { SCALE5, SURVEY_VERSION, surveyIsDraft, surveyItems } from '../../src/services/pilot/survey.ts';
import { consentText } from '../../src/services/pilot/consentText.ts';
import fr from '../../src/i18n/pilot/fr.reflect.ts';
import sw from '../../src/i18n/pilot/sw.reflect.ts';

/**
 * The input, `RoundExport` (JSON).
 *
 * @typedef {object} RoundExport
 * @property {'pilot-round-export'} format
 * @property {1} v
 * @property {boolean} synthetic  true for made-up data: every table is then marked
 * @property {{id: string, title: string, decides: 'approval'|'quadratic', credits: number, eligible: number, closesAt: string}} round
 *   `id` is the round's issue contract, as in the records; `closesAt` is ISO 8601
 * @property {{id: number, title: string, cosigners: number, text?: string}[]} drafts
 *   in ballot order, which is the order in which they were written
 * @property {{approval: number[][], quadratic: number[][]}} ballots
 *   every counted ballot of each method, no names; one value per draft, in the
 *   order of `drafts`: 0 or 1 for approval, votes from 0 for quadratic
 * @property {{approval: number, quadratic: number}} [cast]
 *   ballots on the ledger, when some could not be counted; else the counted ones
 */

const METHODS = ['approval', 'quadratic'];
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (v, least = 0) => Number.isSafeInteger(v) && v >= least;

/** What is wrong with an export, as plain sentences; empty when it can be used. */
export function exportProblems(value) {
  if (!isObject(value)) return ['The file does not hold a JSON object.'];
  const problems = [];
  const need = (ok, text) => { if (!ok) problems.push(text); return ok; };
  need(value.format === 'pilot-round-export' && value.v === 1, '`format` must be "pilot-round-export" and `v` must be 1.');
  need(typeof value.synthetic === 'boolean', '`synthetic` must be true or false.');
  const { round, drafts, ballots, cast } = value;
  if (need(isObject(round), '`round` is missing.')) {
    need(typeof round.id === 'string' && /^\S+$/.test(round.id), '`round.id` must be text without spaces.');
    need(typeof round.title === 'string' && round.title !== '', '`round.title` is missing.');
    need(METHODS.includes(round.decides), '`round.decides` must be "approval" or "quadratic".');
    need(whole(round.credits, 1), '`round.credits` must be a whole number from 1.');
    need(whole(round.eligible, 1), '`round.eligible` must be a whole number from 1.');
    need(typeof round.closesAt === 'string' && /^\d{4}-\d\d-\d\dT/.test(round.closesAt) && !Number.isNaN(Date.parse(round.closesAt)), '`round.closesAt` must be an ISO 8601 time.');
  }
  if (need(Array.isArray(drafts) && drafts.length > 0, '`drafts` must be a list with at least one draft.')) {
    drafts.forEach((d, i) => {
      need(isObject(d) && whole(d.id, 1) && typeof d.title === 'string' && whole(d.cosigners)
        && (d.text === undefined || typeof d.text === 'string'), `Draft ${i + 1} needs a whole \`id\` from 1, a \`title\` and a whole \`cosigners\`.`);
    });
    need(new Set(drafts.map((d) => d?.id)).size === drafts.length, 'Two drafts have the same `id`.');
  }
  if (cast !== undefined) need(isObject(cast) && METHODS.every((m) => whole(cast[m])), '`cast` needs a whole number for each method.');
  if (problems.length > 0) return problems;

  const ids = drafts.map((d) => d.id);
  for (const method of METHODS) {
    const rows = ballots?.[method];
    if (!need(Array.isArray(rows), `\`ballots.${method}\` must be a list (empty when nobody sent one).`)) continue;
    need(rows.length <= round.eligible, `There are more ${method} ballots than people who could vote.`);
    if (cast) need(rows.length <= cast[method], `More ${method} ballots are counted than were cast.`);
    rows.forEach((row, i) => {
      const name = `${method} ballot ${i + 1}`;
      if (!need(Array.isArray(row) && row.length === ids.length && row.every((v) => whole(v)), `${name} must hold one whole number for each draft.`)) return;
      if (method === 'approval') need(row.every((v) => v <= 1), `${name} holds a value other than 0 and 1.`);
      else need(!quadraticProblem(Object.fromEntries(row.map((v, k) => [ids[k], v])), round.credits, ids), `${name} spends more than ${round.credits} credits.`);
    });
  }
  return problems;
}

// ─── CSV ────────────────────────────────────────────────────────────────────

/** One field. Missing is NA and truth is TRUE or FALSE, as R's read.csv reads them. */
function field(value) {
  if (value === null || value === undefined) return 'NA';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180: comma, CRLF, quotes doubled, one header line. */
const csv = (columns, rows) =>
  [columns.map((c) => c.name), ...rows.map((row) => columns.map((c) => c.value(row)))].map((line) => `${line.map(field).join(',')}\r\n`).join('');

// ─── Records ────────────────────────────────────────────────────────────────

const WHY = {
  other: 'no record text found on this line',
  version: 'made by a newer version of the app than these tools',
  damaged: 'damaged in copying (ask for it again)',
  invalid: 'whole, but it is not a record these tools know',
};

/**
 * Reads the handed-over texts and sorts out what cannot be used.
 * @param {RoundExport} round
 * @param {{where: string, text: string}[]} lines
 * @param {{where: string, text: string}[]} withdrawals
 */
export function readRecords(round, lines, withdrawals = []) {
  const report = [];
  const leftOut = {};
  const leave = (where, reason, code) => {
    leftOut[reason] = (leftOut[reason] ?? 0) + 1;
    report.push(`${where}: left out${code ? ` (code ${showCode(code)})` : ''}: ${reason}`);
  };
  const withdrawn = new Map();
  for (const { where, text } of withdrawals) {
    if (!text.trim()) continue;
    const code = readCode(text);
    if (code) withdrawn.set(code, where);
    else report.push(`${where}: this is not a code, so nothing was withdrawn for it`);
  }

  const ids = round.drafts.map((d) => d.id);
  const found = new Map(); // code -> [{ where, record }]
  const seen = new Set();
  let read = 0;
  for (const { where, text } of lines) {
    if (!text.trim()) continue;
    read++;
    // People paste a word or two around it.
    const parsed = parseRecordText(/GLOKI-RECORD\.\S+/.exec(text)?.[0] ?? text);
    if (!parsed.ok) { leave(where, WHY[parsed.reason]); continue; }
    const { record } = parsed;
    seen.add(record.code);
    // The person's wish comes before every other check.
    if (withdrawn.has(record.code)) { leave(where, 'withdrawn', record.code); continue; }
    if (record.round !== round.round.id) { leave(where, 'made for another round', record.code); continue; }
    if (!round.synthetic && consentText(record.consentVersion).version === record.consentVersion && consentText(record.consentVersion).status === 'draft') {
      leave(where, 'agreed to a draft of the consent text', record.code);
      continue;
    }
    const { approval, quadratic } = record.ballots ?? {};
    if ((approval && !approval.every((id) => ids.includes(id))) || (quadratic && quadraticProblem(quadratic, round.round.credits, ids))) {
      leave(where, 'its ballots do not fit the ballot of this round', record.code);
      continue;
    }
    found.set(record.code, [...(found.get(record.code) ?? []), { where, record }]);
  }
  for (const [code, where] of withdrawn) if (!seen.has(code)) report.push(`${where}: no record has the withdrawn code ${showCode(code)}`);

  const records = [];
  for (const [code, copies] of found) {
    const same = copies.every((c) => JSON.stringify(c.record) === JSON.stringify(copies[0].record));
    if (same) {
      records.push(copies[0].record);
      copies.slice(1).forEach((c) => leave(c.where, 'the same record again', code));
    } else {
      // Nobody can tell which one the person means.
      copies.forEach((c) => leave(c.where, 'the same code with different content', code));
    }
  }
  for (const method of METHODS) {
    const shared = records.filter((r) => r.ballots?.[method]).length;
    if (shared > round.ballots[method].length) report.push(`Warning: ${shared} records hold ${method === 'approval' ? 'an' : 'a'} ${method} ballot, and only ${round.ballots[method].length} were counted.`);
  }
  // By code, which is random: the order in which people handed in is not kept.
  records.sort((a, b) => (a.code < b.code ? -1 : 1));
  return { records, report, read, leftOut };
}

// ─── The tables ─────────────────────────────────────────────────────────────

const column = (name, type, values, about, value) => ({ name, type, values, about, value });
const whether = (synthetic) => column('synthetic', 'TRUE/FALSE', 'TRUE, FALSE', 'TRUE when the data is made up. Never report rows marked TRUE as a finding.', () => synthetic);

function roundTable(data, results, records) {
  const { round, drafts, ballots, cast } = data;
  const columns = [
    whether(data.synthetic),
    // Bare 0x… text would be read by R as a number.
    column('round_id', 'text', '`round:` and the address', 'The round’s address on the network.', () => `round:${round.id}`),
    column('title', 'text', 'any', 'The question that was decided.', () => round.title),
    column('decides', 'text', 'approval, quadratic', 'The method that decides, fixed before voting.', () => round.decides),
    column('credits', 'whole number', '1 and up', 'Credits each person could spend on the quadratic ballot. A number of votes costs its square.', () => round.credits),
    column('eligible', 'whole number', '1 and up', 'People who could vote.', () => round.eligible),
    column('closes_at', 'text', 'ISO 8601', 'When voting closed.', () => round.closesAt),
    column('drafts', 'whole number', '1 and up', 'Drafts on the ballot.', () => drafts.length),
    ...METHODS.flatMap((m) => [
      column(`${m}_cast`, 'whole number', '0 and up', `Ballots cast by the ${m} method.`, () => cast?.[m] ?? ballots[m].length),
      column(`${m}_counted`, 'whole number', '0 and up', `Ballots counted by the ${m} method. All totals rest on these.`, () => ballots[m].length),
    ]),
    column('winner_draft_id', 'whole number', 'a draft_id', 'The draft that won under the deciding method and the tie rule. NA when no deciding ballot was counted.', () => results.result.winner),
    column('tie_broken_by', 'text', 'none, comparison, earlier', '`none`: no tie at the top. `comparison`: the other method’s totals broke it. `earlier`: the draft written earlier won.', () => results.result.tie.brokenBy),
    column('records', 'whole number', '0 and up', 'Rows in paired.csv.', () => records.length),
  ];
  return { columns, rows: [data] };
}

function proposalsTable(data, results) {
  const of = (m, what) => (d) => (results[m].counted > 0 ? results[m][what][d.id] : null);
  const columns = [
    whether(data.synthetic),
    column('draft_id', 'whole number', '1 and up', 'The draft. The same number is used in every table.', (d) => d.id),
    column('written_order', 'whole number', '1 and up', 'Its place on the ballot, which is the order in which the drafts were begun. A revised draft keeps its place and gets a new, higher number.', (d) => data.drafts.indexOf(d) + 1),
    column('title', 'text', 'any', 'Its title.', (d) => d.title),
    column('cosigners', 'whole number', '0 and up', 'People who co-signed it, its author not counted.', (d) => d.cosigners),
    column('approval_total', 'whole number', '0 and up', 'Approvals it got. NA when no approval ballot was counted.', of('approval', 'totals')),
    column('approval_rank', 'whole number', '1 and up', 'Its rank by approvals; 1 is the highest. Equal totals share a rank.', of('approval', 'rank')),
    column('quadratic_total', 'whole number', '0 and up', 'Votes it got on the quadratic ballots, added up. NA when none was counted.', of('quadratic', 'totals')),
    column('quadratic_rank', 'whole number', '1 and up', 'Its rank by quadratic votes; 1 is the highest. Equal totals share a rank.', of('quadratic', 'rank')),
    column('won', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether it won the round.', (d) => d.id === results.result.winner),
    column('text', 'text', 'any', 'Its full text. NA when the export holds no texts.', (d) => d.text),
  ];
  return { columns, rows: data.drafts };
}

function ballotsTable(data) {
  // Sorted by content before numbering. In ledger order, ballot 7 of one
  // method and ballot 7 of the other could well be the same person's.
  const compare = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };
  const rows = METHODS.flatMap((method) => [...data.ballots[method]].sort(compare)
    .flatMap((ballot, i) => data.drafts.map((d, k) => ({ method, ballot: i + 1, draft: d.id, value: ballot[k] }))));
  const columns = [
    whether(data.synthetic),
    column('method', 'text', 'approval, quadratic', 'Which of the two ballots.', (r) => r.method),
    column('ballot', 'whole number', '1 and up', 'Number of the ballot within its method. It says nothing about the person or about when it was cast, and it is not linked across methods: ballot 7 of one method and ballot 7 of the other have nothing in common.', (r) => r.ballot),
    column('draft_id', 'whole number', 'a draft_id', 'The draft.', (r) => r.draft),
    column('value', 'whole number', 'approval: 0, 1. quadratic: 0 and up', 'Approval: 1 when approved. Quadratic: votes given; the cost in credits is this number squared.', (r) => r.value),
  ];
  return { columns, rows };
}

const allItems = (version) => [...surveyItems(version, 'after-sending'), ...surveyItems(version, 'after-result')];

function pairedTable(data, records) {
  const versions = [...new Set(records.map((r) => r.surveyVersion))].sort();
  if (versions.length === 0) versions.push(SURVEY_VERSION);
  const items = [...new Map(versions.flatMap(allItems).map((item) => [item.id, item])).values()];
  const buckets = 'under-30s, 30s-2m, 2m-5m, over-5m';
  const measuredNote = 'NA when ballots were not shared, or when the person agreed only after filling in the ballot.';
  const columns = [
    whether(data.synthetic),
    column('code', 'text', '8 characters in two groups', 'Random code made on the person’s device. It is the handle for withdrawing the record.', (r) => showCode(r.code)),
    column('consent_version', 'text', 'a version', 'The consent text the person agreed to.', (r) => r.consentVersion),
    column('survey_version', 'text', 'a version', 'The survey wording the person saw.', (r) => r.surveyVersion),
    column('ballot_order', 'text', 'approval-first, quadratic-first', 'Which ballot the person was shown before the other. Drawn at random on the device.', (r) => r.order),
    column('device', 'text', 'phone, tablet, desktop', 'Kind of device, from the size of its window.', (r) => r.device),
    column('language', 'text', 'en, fr, sw', 'Language of the app when the record was made.', (r) => r.lang),
    column('shared_ballots', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether the person agreed to share both ballots.', (r) => !!r.ballots),
    column('shared_survey', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether the person agreed to share survey answers.', (r) => !!r.survey),
    ...data.drafts.map((d) => column(`approval_draft_${d.id}`, 'whole number', '0, 1', `Approval ballot: 1 when draft ${d.id} was approved. NA when not shared or not sent.`,
      (r) => (r.ballots?.approval ? Number(r.ballots.approval.includes(d.id)) : null))),
    ...data.drafts.map((d) => column(`quadratic_draft_${d.id}`, 'whole number', '0 and up', `Quadratic ballot: votes given to draft ${d.id}. NA when not shared or not sent.`,
      (r) => (r.ballots?.quadratic ? r.ballots.quadratic[d.id] ?? 0 : null))),
    ...METHODS.map((m) => column(`time_${m}`, 'text', buckets, `Rough time spent on the ${m} ballot. ${measuredNote}`, (r) => r.ballots?.time[m])),
    ...METHODS.map((m) => column(`changes_${m}`, 'whole number', '0 and up', `Times a choice was changed on the ${m} ballot, as the ballot screen counts them. ${measuredNote}`, (r) => r.ballots?.changes[m])),
    column('explainer_opened', 'TRUE/FALSE', 'TRUE, FALSE', `Whether the explanation of quadratic voting was opened. ${measuredNote}`,
      // Without a count of changes the ballot was never watched, so "not opened" is not known.
      (r) => (r.ballots && (r.ballots.explainerOpened || r.ballots.changes.quadratic !== undefined) ? r.ballots.explainerOpened : null)),
    ...items.map((item) => column(item.id, item.type === 'scale5' ? 'whole number' : 'text',
      item.type === 'scale5' ? '1 to 5' : item.options.map((o) => o.value).join(', '),
      `Survey: “${item.text}”${item.about ? ` Asked about the ${item.about} ballot.` : ''} NA when not shared or not answered.`,
      (r) => r.survey?.[item.id])),
    column('interview', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether the researchers may ask this person for an interview. How to reach them is not in this data.', (r) => r.interview),
  ];
  return { columns, rows: records, versions };
}

// ─── The codebook ───────────────────────────────────────────────────────────

const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\s*\r?\n\s*/g, ' ');
const mdTable = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n');

function codebook(data, tables, records, read, leftOut) {
  const { round, ballots } = data;
  const rows = {
    'round.csv': 'One row: the round.',
    'proposals.csv': 'One row for each draft on the ballot.',
    'ballots.csv': 'One row for each counted ballot and draft, by method. No name is attached to a ballot.',
    'paired.csv': 'One row for each record a participant handed over. The rows are sorted by their random code.',
  };
  const drafts = tables['paired.csv'].versions.filter(surveyIsDraft);
  const out = [
    '# Codebook',
    ...(data.synthetic ? ['> **SYNTHETIC DATA. Nobody voted, nobody answered.** A program made these numbers up to show the shape of the tables. Nothing here is a finding. Every row has `synthetic` set to TRUE.'] : []),
    `Round: ${cell(round.title)}`,
    '## What is in this folder',
    mdTable(['Table', 'Rows', 'What it holds'], Object.entries(rows).map(([name, about]) => [`\`${name}\``, tables[name].rows.length, about])),
    'The files are CSV as in RFC 4180, in UTF-8. A missing value is `NA`. Truth values are `TRUE` and `FALSE`. R’s `read.csv` needs no options.',
    '## How many people',
    mdTable(['', 'Number'], [
      ['People who could vote', round.eligible],
      ...METHODS.map((m) => [`Counted ballots, ${m}${m === round.decides ? ' (this method decides)' : ''}`, ballots[m].length]),
      ['Records received', read],
      ...Object.entries(leftOut).sort().map(([why, n]) => [`Left out: ${why}`, n]),
      ['Records in paired.csv', records.length],
      ['Records with both ballots', records.filter((r) => r.ballots?.approval && r.ballots?.quadratic).length],
      ['Records with survey answers', records.filter((r) => r.survey && Object.keys(r.survey).length > 0).length],
    ]),
    '## What to keep in mind',
    [
      `- **The group is small.** ${round.eligible} people could vote. One person can move any number here. Give counts, not only percentages.`,
      '- **The people in paired.csv chose to be there.** They may differ from those who voted and shared nothing. Say how many of the voters they are.',
      '- **paired.csv is pseudonymous.** No name is attached, but a pattern of choices can be matched to two unnamed ballots, and in a small group one more detail can then point at a person. Treat the table as data about people. Do not publish it or pass it on without the consent text and the data policy allowing it.',
      '- **Do not try to find out who is who**, and do not join ballots.csv across methods. The ballot numbers are not linked.',
      '- **One method decided and the other did not.** People knew which. Their care may differ between the two.',
      '- **Times and changes are rough.** They describe use of the screens, not thought.',
    ].join('\n'),
    '**This data can support** a description of this one round: whether the two methods ranked the drafts alike, how credits were spent, whether people’s approvals agree with their own quadratic votes, how many people completed each ballot, and which method they say they prefer.',
    '**This data cannot support** claims about the effect of the order of the ballots, about differences between countries, languages or devices, about causes, or about any group other than this one.',
  ];
  for (const name of Object.keys(rows)) {
    out.push(`## ${name}`, rows[name],
      mdTable(['Column', 'Type', 'Values', 'Meaning'], tables[name].columns.map((c) => [`\`${c.name}\``, c.type, c.values, c.about])));
  }
  out.push('## The drafts', mdTable(['draft_id', 'Title'], data.drafts.map((d) => [d.id, d.title])));
  out.push('## The survey');
  if (drafts.length > 0) out.push(`Version ${drafts.join(', ')} is a draft. The researchers have not approved its wording. The Swahili has not been read by a native speaker.`);
  out.push(`Answers from 1 to 5 mean: ${SCALE5.map((o) => `${o.value} ${o.text.toLowerCase()}`).join(', ')}. Every item could be skipped.`);
  for (const version of tables['paired.csv'].versions) {
    out.push(`### Version ${version}`);
    for (const item of allItems(version)) {
      out.push([
        `**\`${item.id}\`** (${item.moment === 'after-sending' ? 'asked after sending the ballots' : 'asked after the result'}${item.about ? `, about the ${item.about} ballot` : ''})`,
        '',
        `- English: ${item.text}`,
        `- French: ${fr[item.textKey]}`,
        `- Swahili: ${sw[item.textKey]}`,
        ...(item.options ? [`- Answers: ${item.options.map((o) => `\`${o.value}\` ${o.text}`).join('; ')}`] : []),
        `- Source: ${item.source ?? 'not stated'}`,
      ].join('\n'));
    }
  }
  return `${out.join('\n\n')}\n`;
}

/**
 * The whole dataset.
 * @param {RoundExport} data
 * @param {{where: string, text: string}[]} lines  one record text each
 * @param {{where: string, text: string}[]} [withdrawals]  one code each
 * @returns {{files: Record<string, string>, report: string[], records: number}}
 */
export function buildDataset(data, lines, withdrawals = []) {
  const problems = exportProblems(data);
  if (problems.length > 0) throw new Error(`The round export cannot be used:\n${problems.join('\n')}`);
  const { records, report, read, leftOut } = readRecords(data, lines, withdrawals);

  const ids = data.drafts.map((d) => d.id);
  const count = (m) => {
    const rows = data.ballots[m];
    const cast = data.cast?.[m] ?? rows.length;
    return methodResult(m, ids, ids.map((_, k) => rows.reduce((sum, row) => sum + row[k], 0)), { cast, counted: rows.length, spoiled: cast - rows.length });
  };
  const results = { approval: count('approval'), quadratic: count('quadratic') };
  const other = data.round.decides === 'approval' ? 'quadratic' : 'approval';
  results.result = resultOf(results[data.round.decides], results[other], data.round.eligible);

  const tables = {
    'round.csv': roundTable(data, results, records),
    'proposals.csv': proposalsTable(data, results),
    'ballots.csv': ballotsTable(data),
    'paired.csv': pairedTable(data, records),
  };
  const files = Object.fromEntries(Object.entries(tables).map(([name, t]) => [name, csv(t.columns, t.rows)]));
  files['codebook.md'] = codebook(data, tables, records, read, leftOut);
  return { files, report, records: records.length };
}
