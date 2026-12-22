// Turns a finished round and the records people handed over into four tables
// and a codebook, for people and for programs (README.md here). Pure functions: no files, no clock.
// The record format and the survey wording come from the app's own code, so
// the tools can never read a record differently from the way it was written.
import { readCode, showCode } from '../../src/services/pilot/researchCore.ts';
import { methodResult, resultOf, quadraticProblem } from '../../src/services/pilot/rules.ts';
import { SCALES, SURVEY_VERSION, surveyIsDraft, surveyItems } from '../../src/services/pilot/survey.ts';
import { consentIsDraft } from '../../src/services/pilot/consentText.ts';
import fr from '../../src/i18n/pilot/fr.reflect.ts';
import sw from '../../src/i18n/pilot/sw.reflect.ts';
import { findRecords } from './records.mjs';

/**
 * The input, `RoundExport` (JSON).
 *
 * @typedef {object} RoundExport
 * @property {'pilot-round-export'} format
 * @property {1} v
 * @property {boolean} synthetic  true for made-up data: every table is then marked
 * @property {{id: string, title: string, decides: 'approval'|'quadratic', credits: number, eligible: number, closesAt: string}} round
 *   `id` is the round's issue contract, as in the records; `closesAt` is ISO 8601
 * @property {{id: number, title: string, cosigners: number|null, text?: string}[]} drafts
 *   in ballot order, which is the order in which they were written; `cosigners`
 *   is null when the export does not know it: the public record does not say
 * @property {{approval: number[][], quadratic: number[][]}} ballots
 *   every counted ballot of each method, no names; one value per draft, in the
 *   order of `drafts`: 0 or 1 for approval, votes from 0 for quadratic
 * @property {{approval: number, quadratic: number}} [cast]
 *   ballots on the ledger, when some could not be counted; else the counted ones
 */

const METHODS = ['approval', 'quadratic'];
const allItems = (version) => [...surveyItems(version, 'after-sending'), ...surveyItems(version, 'after-result')];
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
      need(isObject(d) && whole(d.id, 1) && typeof d.title === 'string' && (d.cosigners === null || whole(d.cosigners))
        && (d.text === undefined || typeof d.text === 'string'), `Draft ${i + 1} needs a whole \`id\` from 1, a \`title\` and \`cosigners\` (a whole number, or null when not known).`);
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

/**
 * Why a value is missing. Each stands in its cell in place of a value; R reads
 * them all as NA when it is given the list (README.md).
 */
export const MISSING = {
  not_shared: 'The person did not agree to share this part.',
  not_answered: 'The person agreed to share survey answers and left this question out.',
  not_applicable: 'There is nothing to give: no such ballot was sent or counted, or the question was not in the survey this person saw.',
  not_recorded: 'It was not noted: the person agreed only after filling in the ballot, or the round export does not hold it.',
};
const lacks = (reason) => ({ missing: reason });

/** One field. Truth is TRUE or FALSE, as R's read.csv reads them. A missing value must say why. */
function field(value) {
  if (isObject(value) && Object.hasOwn(MISSING, value.missing)) return value.missing;
  if (value === null || value === undefined) throw new Error('pilot research: a missing value without a reason');
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180: comma, CRLF, quotes doubled, one header line. */
const csv = (columns, rows) =>
  [columns.map((c) => c.name), ...rows.map((row) => columns.map((c) => c.value(row)))].map((line) => `${line.map(field).join(',')}\r\n`).join('');

// ─── Records ────────────────────────────────────────────────────────────────

const WHY = {
  version: 'made by another version of the app than these tools',
  damaged: 'damaged in copying (ask for it again)',
  invalid: 'whole, but it is not a record these tools know',
};

/** Line numbers for a person: 1 to 4, 7. */
const spans = (lines) => lines.reduce((out, n) => {
  const last = out.at(-1);
  if (last && last[1] === n - 1) last[1] = n;
  else out.push([n, n]);
  return out;
}, []).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(', ');

/**
 * Reads the handed-over texts and sorts out what cannot be used.
 * @param {RoundExport} round
 * @param {{name: string, text: string}[]} sources  the whole texts of the files the records came in
 * @param {{where: string, text: string}[]} withdrawals
 */
export function readRecords(round, sources, withdrawals = []) {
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
  const { found: texts, empty } = findRecords(sources);
  for (const one of texts) {
    const { where } = one;
    if (!one.ok) {
      if (one.code) seen.add(one.code);
      if (one.code && withdrawn.has(one.code)) leave(where, 'withdrawn', one.code);
      else leave(where, WHY[one.reason], one.code);
      continue;
    }
    const { record } = one;
    seen.add(record.code);
    // The person's wish comes before every other check.
    if (withdrawn.has(record.code)) { leave(where, 'withdrawn', record.code); continue; }
    if (record.round.toLowerCase() !== round.round.id.toLowerCase()) { leave(where, 'made for another round', record.code); continue; }
    if (!round.synthetic && consentIsDraft(record.consentVersion)) {
      leave(where, 'agreed to a draft of the consent text', record.code);
      continue;
    }
    const { approval, quadratic } = record.ballots ?? {};
    if ((approval && !approval.every((id) => ids.includes(id))) || (quadratic && quadraticProblem(quadratic, round.round.credits, ids))
      || allItems(record.surveyVersion).some((i) => i.type === 'draft' && typeof record.survey?.[i.id] === 'number' && !ids.includes(record.survey[i.id]))) {
      leave(where, 'its choices do not fit the ballot of this round', record.code);
      continue;
    }
    found.set(record.code, [...(found.get(record.code) ?? []), { where, record }]);
  }
  for (const { name, lines, all } of empty) {
    report.push(all ? `${name}: no record text found in this file` : `${name}: no record text on ${lines.length === 1 ? 'line' : 'lines'} ${spans(lines)}`);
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
  return { records, report, read: texts.length, leftOut };
}

// ─── The tables ─────────────────────────────────────────────────────────────

/** `item`: the survey item a column holds, for the codebooks. */
const column = (name, type, values, about, value, item) => ({ name, type, values, about, value, item });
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
    column('winner_draft_id', 'whole number', 'a draft_id', 'The draft that won under the deciding method and the tie rule. Missing when no deciding ballot was counted.', () => results.result.winner ?? lacks('not_applicable')),
    column('tie_broken_by', 'text', 'none, comparison, earlier', '`none`: no tie at the top. `comparison`: the other method’s totals broke it. `earlier`: the draft written earlier won.', () => results.result.tie.brokenBy),
    column('records', 'whole number', '0 and up', 'Rows in paired.csv.', () => records.length),
  ];
  return { columns, rows: [data] };
}

function proposalsTable(data, results) {
  const of = (m, what) => (d) => (results[m].counted > 0 ? results[m][what][d.id] : lacks('not_applicable'));
  const columns = [
    whether(data.synthetic),
    column('draft_id', 'whole number', '1 and up', 'The draft. The same number is used in every table.', (d) => d.id),
    column('written_order', 'whole number', '1 and up', 'Its place on the ballot, which is the order in which the drafts were begun. A revised draft keeps its place and gets a new, higher number.', (d) => data.drafts.indexOf(d) + 1),
    column('title', 'text', 'any', 'Its title.', (d) => d.title),
    column('cosigners', 'whole number', '0 and up', 'People who co-signed it, its author not counted. The public record does not hold it, so it is missing unless it was filled in from the organizer’s page.', (d) => d.cosigners ?? lacks('not_recorded')),
    column('approval_total', 'whole number', '0 and up', 'Approvals it got.', of('approval', 'totals')),
    column('approval_rank', 'whole number', '1 and up', 'Its rank by approvals; 1 is the highest. Equal totals share a rank.', of('approval', 'rank')),
    column('quadratic_total', 'whole number', '0 and up', 'Votes it got on the quadratic ballots, added up.', of('quadratic', 'totals')),
    column('quadratic_rank', 'whole number', '1 and up', 'Its rank by quadratic votes; 1 is the highest. Equal totals share a rank.', of('quadratic', 'rank')),
    column('won', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether it won the round.', (d) => d.id === results.result.winner),
    column('text', 'text', 'any', 'Its full text.', (d) => d.text ?? lacks('not_recorded')),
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

function pairedTable(data, records) {
  const versions = [...new Set(records.map((r) => r.surveyVersion))].sort();
  if (versions.length === 0) versions.push(SURVEY_VERSION);
  const items = [...new Map(versions.flatMap(allItems).map((item) => [item.id, item])).values()];
  const buckets = 'under-30s, 30s-2m, 2m-5m, over-5m';
  // Of a ballot that was shared: what was noted, or why it was not.
  const measured = (of) => (r) => {
    if (!r.ballots) return lacks('not_shared');
    return of(r.ballots) ?? lacks('not_recorded');
  };
  const choice = (method, of) => (r) => {
    if (!r.ballots) return lacks('not_shared');
    return r.ballots[method] ? of(r.ballots[method]) : lacks('not_applicable');
  };
  const answer = (item, of = (v) => v) => (r) => {
    if (!r.survey) return lacks('not_shared');
    if (!allItems(r.surveyVersion).some((i) => i.id === item.id)) return lacks('not_applicable');
    return r.survey[item.id] === undefined ? lacks('not_answered') : of(r.survey[item.id]);
  };
  const columns = [
    whether(data.synthetic),
    column('code', 'text', '8 characters in two groups', 'Random code made on the person’s device. It is the handle for withdrawing the record.', (r) => showCode(r.code)),
    column('consent_version', 'text', 'a version', 'The consent text the person agreed to.', (r) => r.consentVersion),
    column('survey_version', 'text', 'a version', 'The survey wording the person saw.', (r) => r.surveyVersion),
    column('ballot_order', 'text', 'approval-first, quadratic-first', 'Which ballot the person was shown before the other. Drawn at random on the device. The time of that ballot also holds the time spent reading the drafts.', (r) => r.order),
    column('language', 'text', 'en, fr, sw', 'Language of the app when the record was made.', (r) => r.lang),
    column('shared_ballots', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether the person agreed to share both ballots.', (r) => !!r.ballots),
    column('shared_survey', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether the person agreed to share survey answers.', (r) => !!r.survey),
    ...data.drafts.map((d) => column(`approval_draft_${d.id}`, 'whole number', '0, 1', `Approval ballot: 1 when draft ${d.id} was approved.`,
      choice('approval', (approved) => Number(approved.includes(d.id))))),
    ...data.drafts.map((d) => column(`quadratic_draft_${d.id}`, 'whole number', '0 and up', `Quadratic ballot: votes given to draft ${d.id}.`,
      choice('quadratic', (votes) => votes[d.id] ?? 0))),
    ...METHODS.map((m) => column(`time_${m}`, 'text', buckets, `Rough time spent on the ${m} ballot. When this ballot came before the other (ballot_order), it includes reading the drafts, so compare only ballots in the same place.`, measured((b) => b.time[m]))),
    ...METHODS.map((m) => column(`returns_${m}`, 'whole number', '0 and up', `Times the person went back to the ${m} ballot from the last check before sending.`, measured((b) => b.returns[m]))),
    ...METHODS.map((m) => column(`edited_${m}`, 'TRUE/FALSE', 'TRUE, FALSE', `Whether the person changed a choice on the ${m} ballot when they came back to it after seeing both ballots. The choices in this table are the final ones; the earlier ones are not recorded.`, measured((b) => b.edited[m]))),
    column('explainer_opened', 'TRUE/FALSE', 'TRUE, FALSE', 'Whether the explanation of quadratic voting was opened.',
      // Without a count of returns the ballot was never watched, so "not opened" is not known.
      measured((b) => (b.explainerOpened || b.returns.quadratic !== undefined ? b.explainerOpened : null))),
    ...items.flatMap((item) => {
      const values = item.type === 'scale' ? `1 to ${SCALES[item.scale].length}`
        : [...(item.type === 'draft' ? ['a draft_id'] : []), ...item.options.map((o) => o.value)].join(', ');
      const about = `Survey: “${item.text}”${item.about ? ` Asked about the ${item.about} ballot.` : ''}${item.moment === 'after-result' ? ' Asked after the result.' : ''}`;
      return [
        column(item.id, item.type === 'scale' ? 'whole number' : 'text', values, about, answer(item), item),
        ...(item.correct ? [column(`${item.id}_right`, 'TRUE/FALSE', 'TRUE, FALSE', `Whether ${item.id} is the right answer, \`${item.correct}\`. “I am not sure” counts as FALSE.`, answer(item, (v) => v === item.correct))] : []),
      ];
    }),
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
    'The files are CSV as in RFC 4180, in UTF-8. Truth values are `TRUE` and `FALSE`. `codebook.csv` holds this codebook’s columns and survey items for a program to read.',
    'A missing value is a word that says why it is missing. In R, name these words in `na.strings` (README.md), and every column reads as the type given here.',
    mdTable(['Word', 'Why the value is missing'], Object.entries(MISSING).map(([word, why]) => [`\`${word}\``, why])),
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
      '- **Times are rough, and reading comes with whichever ballot is shown before the other.** They describe use of the screens, not thought.',
      '- **The survey is untested.** The source of each item says whether it comes from a published scale. The order of the questions and answers is fixed, not drawn at random.',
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
  out.push(`Every item could be skipped. The scales:\n\n${Object.entries(SCALES).map(([id, points]) => `- \`${id}\`: ${points.map((p, i) => `${i + 1} ${p.text.toLowerCase()}`).join('; ')}`).join('\n')}`);
  for (const version of tables['paired.csv'].versions) {
    out.push(`### Version ${version}`);
    for (const item of allItems(version)) {
      out.push([
        `**\`${item.id}\`** (${item.moment === 'after-sending' ? 'asked after sending the ballots' : 'asked after the result'}${item.about ? `, about the ${item.about} ballot` : ''})`,
        '',
        `- English: ${item.text}`,
        `- French: ${fr[item.textKey]}`,
        `- Swahili: ${sw[item.textKey]}`,
        ...(item.scale ? [`- Answers: scale \`${item.scale}\``] : [`- Answers: ${[...(item.type === 'draft' ? ['the `draft_id` of a draft on the ballot'] : []), ...item.options.map((o) => `\`${o.value}\` ${o.text}`)].join('; ')}`]),
        ...(item.correct ? [`- Right answer: \`${item.correct}\``] : []),
        `- Source: ${item.source}`,
      ].join('\n'));
    }
  }
  return `${out.join('\n\n')}\n`;
}

/** The columns, the missing-value words and the survey items as a table, one row a column. */
function codebookTable(tables) {
  const words = (item) => (item.scale
    ? SCALES[item.scale].map((p, i) => [i + 1, p])
    : (item.options ?? []).map((o) => [o.value, o]));
  const labels = (item, of) => words(item).map(([value, p]) => `${value} = ${of(p)}`).join('; ');
  const survey = (of) => ({ item }) => (item ? of(item) : '');
  const columns = [
    column('table', '', '', '', (r) => r.table),
    column('column', '', '', '', (r) => r.name),
    column('type', '', '', '', (r) => r.type),
    column('values', '', '', '', (r) => r.values),
    column('meaning', '', '', '', (r) => r.about),
    column('missing', '', '', '', () => Object.keys(MISSING).join('; ')),
    column('asked', '', '', '', survey((i) => i.moment)),
    column('about_ballot', '', '', '', survey((i) => i.about ?? '')),
    column('question_en', '', '', '', survey((i) => i.text)),
    column('question_fr', '', '', '', survey((i) => fr[i.textKey])),
    column('question_sw', '', '', '', survey((i) => sw[i.textKey])),
    column('answers_en', '', '', '', survey((i) => labels(i, (p) => p.text))),
    column('answers_fr', '', '', '', survey((i) => labels(i, (p) => fr[p.textKey]))),
    column('answers_sw', '', '', '', survey((i) => labels(i, (p) => sw[p.textKey]))),
    column('right_answer', '', '', '', survey((i) => i.correct ?? '')),
    column('source', '', '', '', survey((i) => i.source)),
  ];
  return csv(columns, Object.entries(tables).flatMap(([table, t]) => t.columns.map((c) => ({ ...c, table }))));
}

/**
 * The whole dataset.
 * @param {RoundExport} data
 * @param {{name: string, text: string}[]} sources  the files the records came in, whole
 * @param {{where: string, text: string}[]} [withdrawals]  one code each
 * @returns {{files: Record<string, string>, report: string[], records: number}}
 */
export function buildDataset(data, sources, withdrawals = []) {
  const problems = exportProblems(data);
  if (problems.length > 0) throw new Error(`The round export cannot be used:\n${problems.join('\n')}`);
  const { records, report, read, leftOut } = readRecords(data, sources, withdrawals);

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
  files['codebook.csv'] = codebookTable(tables);
  files['codebook.md'] = codebook(data, tables, records, read, leftOut);
  return { files, report, records: records.length };
}
