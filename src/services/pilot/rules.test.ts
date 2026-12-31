// The pilot round's rules (docs/PILOT.md, decisions 4 to 7 and 10).
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  agreementOf, ballotList, checkLabel, cleanDraftText, cosignersBesidesAuthor, creditProblem, currentDrafts, defaultSettings, draftIdOfLabel, draftProblem,
  joinDraftText, knownTookPart, labelFor, linkRevisions, mayAddDraft, methodResult, parseSettings, phaseOf, placeCounts, pollReadMs, publishedCredits, quadraticCost, quadraticProblem,
  rankCorrelation, replacesIn, replacesMark, resultOf, settingsProblem, splitDraftText, type UnlinkedDraft,
} from './rules.ts';
import type { PollState, TwoBallotState } from './types.ts';

const A = `0x${'a'.repeat(40)}`;
const B = `0x${'b'.repeat(40)}`;
const C = `0x${'c'.repeat(40)}`;
const signer = (agent: string) => ({ agent, name: '', country: '' });
const proposal = (id: number, author: string, replaces: number | null = null, cosigners: string[] = []): UnlinkedDraft => ({
  id, title: `Draft ${id}`, body: 'Text', author, authorName: '', country: '', at: id, replaces, cosigners: cosigners.map(signer),
});
const chain = (proposals: UnlinkedDraft[]) => linkRevisions(proposals).map((d) => [d.id, d.replaces, d.rootId, d.revision]);
const ids = (drafts: { id: number }[]) => drafts.map((d) => d.id);

// ─── Text ───────────────────────────────────────────────────────────────────

test('a draft is stored as title, empty line, body', () => {
  const stored = joinDraftText({ title: '  A  title ', body: 'One.\r\n\r\nTwo.' });
  assert.equal(stored, 'A title\n\nOne.\n\nTwo.');
  assert.deepEqual(splitDraftText(stored), { title: 'A title', body: 'One.\n\nTwo.' });
  assert.deepEqual(splitDraftText('Only a title'), { title: 'Only a title', body: '' });
});

test('cleaning a text twice changes nothing, and writing then reading gives the cleaned text', () => {
  const texts = [
    { title: ' Cafe\u0301\nau\tlait ', body: '\r\n  Line\rTwo  \n\n\n three \u00a0' },
    { title: 'Azimio la Dunia', body: 'العربية\n\nአማርኛ 👩🏽‍🚀' },
    { title: 'Half \ud83d', body: 'a \udc00 b' },
  ];
  for (const text of texts) {
    const once = cleanDraftText(text);
    assert.deepEqual(cleanDraftText(once), once);
    assert.deepEqual(splitDraftText(joinDraftText(text)), once);
  }
  assert.equal(cleanDraftText(texts[0]).title, 'Café au lait');
  assert.equal(cleanDraftText(texts[2]).title, 'Half \ufffd');
});

test('a draft is measured as it will be stored', () => {
  const settings = { textLimit: 200 };
  assert.equal(draftProblem({ title: ' \n ', body: 'x' }, settings), 'no-title');
  assert.equal(draftProblem({ title: 't', body: ' \n ' }, settings), 'no-body');
  assert.equal(draftProblem({ title: 'a'.repeat(120), body: 'x' }, settings), null);
  assert.equal(draftProblem({ title: 'a'.repeat(121), body: 'x' }, settings), 'title-too-long');
  assert.equal(draftProblem({ title: 'e\u0301'.repeat(120), body: 'x' }, settings), null); // 240 typed, 120 stored
  // 1 for the title, 2 line breaks, 197 of body: exactly 200.
  assert.equal(draftProblem({ title: 't', body: 'b'.repeat(197) }, settings), null);
  assert.equal(draftProblem({ title: 't', body: 'b'.repeat(198) }, settings), 'too-long');
});

// ─── Revisions ──────────────────────────────────────────────────────────────

test('a replaces mark is read strictly', () => {
  assert.equal(replacesIn(replacesMark(3)), 3);
  for (const bad of ['', null, undefined, 'replaces:', 'replaces:0', 'replaces:03', 'replaces:-1', 'replaces:1.5', 'replaces:1 replaces:2', 'https://x', `replaces:${'9'.repeat(30)}`]) {
    assert.equal(replacesIn(bad), null, String(bad));
  }
});

test('a mark by another author, to nothing, to itself or forward is ignored', () => {
  assert.deepEqual(chain([proposal(1, A), proposal(2, B, 1)]), [[1, null, 1, 1], [2, null, 2, 1]]);
  assert.deepEqual(chain([proposal(1, A, 99), proposal(2, A, 2), proposal(3, A, 4), proposal(4, A)]), [
    [1, null, 1, 1], [2, null, 2, 1], [3, null, 3, 1], [4, null, 4, 1],
  ]);
  // A two-way cycle: only the backward mark counts.
  assert.deepEqual(chain([proposal(1, A, 2), proposal(2, A, 1)]), [[1, null, 1, 1], [2, 1, 1, 2]]);
});

test('two revisions of the same draft stay one draft, and the newest is current', () => {
  const drafts = linkRevisions([proposal(1, A), proposal(2, B), proposal(3, A, 1), proposal(4, A, 1), proposal(5, A, 3)]);
  assert.deepEqual(drafts.map((d) => [d.id, d.replaces, d.rootId, d.revision]), [
    [1, null, 1, 1], [2, null, 2, 1], [3, 1, 1, 2], [4, 3, 1, 3], [5, 4, 1, 4],
  ]);
  assert.deepEqual(ids(currentDrafts(drafts)), [5, 2]);
  // Otherwise revising twice would be a way around the limit of drafts per person.
  assert.equal(mayAddDraft(drafts, A, { maxDraftsPerPerson: 2 }), true);
  assert.equal(mayAddDraft(drafts, A, { maxDraftsPerPerson: 1 }), false);
});

test('the author is the same whatever the case of the id, and reading order does not matter', () => {
  const list = [proposal(1, A), proposal(2, A.toUpperCase().replace('0X', '0x'), 1), proposal(3, B)];
  assert.deepEqual(chain([...list].reverse()), chain(list));
  assert.deepEqual(ids(currentDrafts(linkRevisions(list).reverse())), [2, 3]);
});

// ─── The ballot list ────────────────────────────────────────────────────────

test('co-signatures stay with the text they were given to', () => {
  const drafts = linkRevisions([proposal(1, A, null, [B, C]), proposal(2, A, 1)]);
  assert.deepEqual(ids(ballotList(drafts, { minCosigners: 1 })), []);
  assert.deepEqual(ids(ballotList(drafts, { minCosigners: 0 })), [2]);
});

test('an author never co-signs their own draft, and nobody counts twice', () => {
  const [draft] = linkRevisions([proposal(1, A, null, [A, A.toUpperCase(), B, B.toUpperCase(), ''])]);
  assert.equal(cosignersBesidesAuthor(draft), 1);
  assert.deepEqual(ids(ballotList([draft], { minCosigners: 1 })), [1]);
  assert.deepEqual(ids(ballotList([draft], { minCosigners: 2 })), []);
});

test('the ballot is in the order of first writing, not of the last revision', () => {
  const proposals = [proposal(1, A, null, [B]), proposal(2, B, null, [C]), proposal(3, C, null, []), proposal(4, A, 1, [C])];
  const expected = [4, 2];
  assert.deepEqual(ids(ballotList(linkRevisions(proposals), { minCosigners: 1 })), expected);
  assert.deepEqual(ids(ballotList(linkRevisions([...proposals].reverse()).reverse(), { minCosigners: 1 })), expected);
});

// ─── Labels ─────────────────────────────────────────────────────────────────

test('a label is the id and the hash of the stored text', () => {
  const draft = { id: 7, title: 'A title', body: 'Body' };
  const hex = createHash('sha256').update('A title\n\nBody', 'utf8').digest('hex');
  assert.equal(labelFor(draft), `7:${hex.slice(0, 20)}`);
  assert.equal(createHash('sha256').update(joinDraftText(draft), 'utf8').digest('hex'), hex);
  assert.equal(draftIdOfLabel(labelFor(draft)), 7);
  assert.ok(Buffer.byteLength(labelFor({ ...draft, id: 999_999_999_999_999 })) <= 64);
  for (const bad of ['Option one', `07:${hex.slice(0, 20)}`, `7:${hex.slice(0, 19)}`, `7:${hex.slice(0, 20)}\n`, `7:${hex.slice(0, 20).toUpperCase()}`]) {
    assert.equal(draftIdOfLabel(bad), null, bad);
  }
});

test('a label refuses any other text', () => {
  const draft = { id: 7, title: 'A title', body: 'Un café.\n\nTwo' };
  const label = labelFor(draft);
  assert.ok(checkLabel(label, draft));
  assert.ok(checkLabel(label, { title: draft.title, body: draft.body }));
  const others = [
    { title: 'A title', body: 'Un café.\n\nTwo.' },
    { title: 'A title', body: 'Un café.\n\nTwo ' },
    { title: 'A title ', body: draft.body },
    { title: 'A title', body: ' Un café.\n\nTwo' },
    { title: 'A title', body: 'Un café.\r\n\r\nTwo' },
    { title: 'A title', body: 'Un cafe\u0301.\n\nTwo' },
    { title: 'A title\n\nUn café.', body: 'Two' }, // the same bytes, another title
    { ...draft, id: 8 }, // the same text under another number
  ];
  for (const other of others) assert.ok(!checkLabel(label, other), JSON.stringify(other));
  assert.ok(!checkLabel('nonsense', draft));
});

test('a text typed in any form gets the same label once written and read back', () => {
  const typed = { title: ' Un  cafe\u0301 ', body: 'One\r\ntwo ' };
  const read = splitDraftText(joinDraftText(typed));
  assert.equal(labelFor({ id: 1, ...read }), labelFor({ id: 1, title: 'Un café', body: 'One\ntwo' }));
});

// ─── The quadratic ballot ───────────────────────────────────────────────────

test('a quadratic ballot spends the sum of squares, at most the credits', () => {
  assert.equal(quadraticCost({ 1: 9, 2: 4, 3: 1 }), 98);
  assert.equal(quadraticProblem({ 1: 8, 2: 6 }, 100, [1, 2]), null); // 64 + 36
  assert.equal(quadraticProblem({ 1: 8, 2: 6, 3: 1 }, 100, [1, 2, 3]), 'over-budget');
  assert.equal(quadraticProblem({}, 100, [1]), null);
  assert.equal(quadraticProblem({ 9: 0 }, 100, [1]), 'unknown-draft');
  assert.equal(quadraticProblem({ '01': 1 } as Record<number, number>, 100, [1]), 'unknown-draft');
  for (const v of [-1, 1.5, NaN, Infinity, '3' as unknown as number]) assert.equal(quadraticProblem({ 1: v }, 100, [1]), 'not-whole', String(v));
  assert.equal(quadraticProblem({ 1: Number.MAX_SAFE_INTEGER }, 100, [1]), 'over-budget');
  assert.equal(quadraticProblem({ 1: 1e200, 2: 1e200 }, 100, [1, 2]), 'over-budget'); // the squares are Infinity
  assert.equal(quadraticProblem({ 1: 1 }, NaN, [1]), 'over-budget');
});

// ─── Counting ───────────────────────────────────────────────────────────────

const five = { cast: 5, counted: 5, spoiled: 0 };
const none = { cast: 2, counted: 0, spoiled: 2 };

test('equal totals share a rank, the next rank is skipped, and ballot order is kept', () => {
  // Ballot order 5, 2, 9: draft 5 is a revision of the draft written before 2.
  const m = methodResult('approval', [5, 2, 9], [4, 4, 1], five);
  assert.deepEqual(m.order, [5, 2, 9]);
  assert.deepEqual(m.rank, { 5: 1, 2: 1, 9: 3 });
  assert.deepEqual(methodResult('approval', [5, 2, 9], [1, 4, 4], five).order, [2, 9, 5]);
});

test('a tie is broken by the other method, then by the earlier draft, and the result says which', () => {
  const approval = methodResult('approval', [5, 2, 9], [4, 4, 1], five);
  const quadratic = (totals: number[]) => methodResult('quadratic', [5, 2, 9], totals, five);
  const byOther = resultOf(approval, quadratic([3, 6, 20]), 8); // 9 leads the other method but did not tie
  assert.equal(byOther.winner, 2);
  assert.deepEqual(byOther.tie, { tied: [5, 2], brokenBy: 'comparison' });
  const byOrder = resultOf(approval, quadratic([5, 5, 0]), 8);
  assert.equal(byOrder.winner, 5); // earlier on the ballot, though its id is higher
  assert.deepEqual(byOrder.tie, { tied: [5, 2], brokenBy: 'earlier' });
  assert.deepEqual(resultOf(approval, null, 8).tie, { tied: [5, 2], brokenBy: 'earlier' });
  assert.deepEqual(resultOf(quadratic([1, 7, 2]), approval, 8).tie, { tied: [], brokenBy: 'none' });
});

test('a tie of three that the other method only narrows is broken by the earlier draft', () => {
  const result = resultOf(methodResult('approval', [1, 2, 3], [2, 2, 2], five), methodResult('quadratic', [1, 2, 3], [0, 4, 4], five), 5);
  assert.equal(result.winner, 2);
  assert.deepEqual(result.tie, { tied: [1, 2, 3], brokenBy: 'earlier' });
});

test('no counted ballot, no winner; an uncounted comparison breaks no tie and is not shown', () => {
  const nothing = resultOf(methodResult('approval', [1, 2], [0, 0], none), methodResult('quadratic', [1, 2], [1, 2], five), 8);
  assert.equal(nothing.winner, null);
  assert.equal(nothing.agreement, null);
  assert.deepEqual(nothing.tie, { tied: [], brokenBy: 'none' });
  const alone = resultOf(methodResult('approval', [1, 2], [3, 3], five), methodResult('quadratic', [1, 2], [0, 9], none), 8);
  assert.equal(alone.winner, 1);
  assert.equal(alone.comparison, null);
  assert.equal(alone.agreement, null);
  assert.equal(resultOf(methodResult('approval', [], [], five), null, 8).winner, null);
});

test('one draft, and ballots that approve nothing', () => {
  const one = resultOf(methodResult('approval', [4], [3], five), methodResult('quadratic', [4], [9], five), 5);
  assert.equal(one.winner, 4);
  assert.deepEqual(one.agreement, { sameWinner: true, rankCorrelation: null, top3Overlap: 1 });
  const zero = resultOf(methodResult('approval', [4, 6], [0, 0], five), null, 5);
  assert.equal(zero.winner, 4);
  assert.deepEqual(zero.tie, { tied: [4, 6], brokenBy: 'earlier' });
});

test("Kendall's tau-b, by hand", () => {
  assert.equal(rankCorrelation({ 1: 3, 2: 2, 3: 1 }, { 1: 9, 2: 5, 3: 0 }, [1, 2, 3]), 1);
  assert.equal(rankCorrelation({ 1: 3, 2: 2, 3: 1 }, { 1: 0, 2: 5, 3: 9 }, [1, 2, 3]), -1);
  // a = 4 4 2 1, b = 5 3 3 6. Pairs: (1,2) tied in a only; (1,3) alike; (1,4) reversed;
  // (2,3) tied in b only; (2,4) reversed; (3,4) reversed. So C = 1, D = 3, one tie each:
  // (1 - 3) / sqrt((1+3+1) * (1+3+1)) = -2 / 5 = -0.4.
  assert.equal(rankCorrelation({ 1: 4, 2: 4, 3: 2, 4: 1 }, { 1: 5, 2: 3, 3: 3, 4: 6 }, [1, 2, 3, 4]), -0.4);
  // a = 3 2 2, b = 3 2 1. (1,2) alike, (1,3) alike, (2,3) tied in a only:
  // 2 / sqrt((2+1) * 2) = 2 / sqrt(6) = 0.81650 (tau-a would say 2/3, gamma 1).
  assert.ok(Math.abs((rankCorrelation({ 1: 3, 2: 2, 3: 2 }, { 1: 3, 2: 2, 3: 1 }, [1, 2, 3]) as number) - 0.8164966) < 1e-6);
  // A pair tied in both counts nowhere: C = 2, D = 0, 2 / sqrt(2 * 2) = 1.
  assert.equal(rankCorrelation({ 1: 1, 2: 1, 3: 0 }, { 1: 2, 2: 2, 3: 0 }, [1, 2, 3]), 1);
  // No spread in one method, or fewer than two drafts: not defined.
  assert.equal(rankCorrelation({ 1: 1, 2: 1 }, { 1: 2, 2: 3 }, [1, 2]), null);
  assert.equal(rankCorrelation({ 1: 1 }, { 1: 2 }, [1]), null);
  assert.equal(rankCorrelation({}, {}, []), null);
});

test('agreement: the winner under each method, and the overlap of the top threes', () => {
  const order = [1, 2, 3, 4, 5];
  const a = methodResult('approval', order, [5, 4, 3, 2, 1], five);
  assert.equal(agreementOf(a, methodResult('quadratic', order, [1, 2, 3, 4, 5], five)).top3Overlap, 1);
  assert.equal(agreementOf(a, methodResult('quadratic', order, [1, 2, 3, 4, 5], five)).sameWinner, false);
  assert.equal(agreementOf(a, methodResult('quadratic', order, [9, 0, 8, 7, 0], five)).top3Overlap, 2);
  const two = methodResult('approval', [1, 2], [2, 1], five);
  assert.equal(agreementOf(two, methodResult('quadratic', [1, 2], [1, 2], five)).top3Overlap, 2);
  // A comparison with no spread follows the deciding method by the tie rule, and has no correlation.
  assert.deepEqual(agreementOf(two, methodResult('quadratic', [1, 2], [3, 3], five)), { sameWinner: true, rankCorrelation: null, top3Overlap: 2 });
});

// ─── Phase ──────────────────────────────────────────────────────────────────

const CLOSE = Date.parse('2027-05-28T16:00:00Z');
const poll = { closesAt: CLOSE } as PollState;
const ballots = (status: TwoBallotState['status']): TwoBallotState =>
  ({ status, link: null, rollSize: 5, onRoll: true, approval: status === 'none' ? null : poll, quadratic: status === 'none' ? null : poll });

test('the phase turns at the closing time, and the ledger wins over the clock', () => {
  const round = { phase: 'voting' as const, record: null };
  assert.equal(phaseOf(round, ballots('open'), CLOSE - 1), 'voting');
  assert.equal(phaseOf(round, ballots('open'), CLOSE), 'counting');
  // A phone five minutes slow, told by the ledger that the vote is over.
  assert.equal(phaseOf(round, ballots('closed'), CLOSE - 300_000), 'counting');
  assert.equal(phaseOf(round, ballots('counted'), CLOSE - 300_000), 'result');
  assert.equal(phaseOf(round, ballots('counted'), CLOSE), 'result');
});

test('a record written while the vote is open ends nothing', () => {
  const round = { phase: 'result' as const, record: { server: 's', agent: A, record: 'r' } };
  assert.equal(phaseOf(round, ballots('open'), CLOSE - 1), 'voting');
  // Past the close the reading is old: the screens read the ballots again, and only then the record counts.
  assert.equal(phaseOf(round, ballots('open'), CLOSE), 'counting');
  for (const status of ['closed', 'counted', 'unusable'] as const) assert.equal(phaseOf(round, ballots(status), CLOSE), 'result');
  assert.equal(phaseOf(round, null, CLOSE), 'result');
});

test('without usable ballots the phase is the issue’s own', () => {
  assert.equal(phaseOf({ phase: 'writing', record: null }, null, CLOSE), 'writing');
  assert.equal(phaseOf({ phase: 'writing', record: null }, ballots('none'), CLOSE), 'writing');
  // The link was written after this device read the ballots.
  assert.equal(phaseOf({ phase: 'voting', record: null }, ballots('none'), 0), 'voting');
  assert.equal(phaseOf({ phase: 'counting', record: null }, ballots('unusable'), 0), 'counting');
  assert.equal(phaseOf({ phase: 'result', record: { server: 's', agent: A, record: 'r' } }, ballots('closed'), 0), 'result');
});

test('names are chosen from the close of voting until the record is published, whoever asks', () => {
  for (const phase of ['writing', 'voting'] as const) assert.equal(creditProblem(phase, false), 'voting-not-closed');
  for (const phase of ['counting', 'result'] as const) assert.equal(creditProblem(phase, false), null);
  for (const phase of ['writing', 'voting', 'counting', 'result'] as const) assert.equal(creditProblem(phase, true), 'already-published');
});

test('a page reads the polls at the same times whether or not its member has voted', () => {
  const voted = (status: TwoBallotState['status']): TwoBallotState => {
    const read = ballots(status);
    const receipt = (p: PollState | null) => p && { ...p, myReceipt: { kind: p.kind, poll: p.poll, sentAt: 1, receiptCode: 'X', onLedger: null } };
    return { ...read, approval: receipt(read.approval), quadratic: receipt(read.quadratic) };
  };
  assert.ok(voted('open').approval?.myReceipt);
  for (const phase of ['voting', 'counting', 'result'] as const) {
    for (const status of ['open', 'closed', 'counted', 'unusable'] as const) {
      for (const now of [CLOSE - 600_000, CLOSE - 1, CLOSE, CLOSE + 60_000]) {
        const every = (b: TwoBallotState) => pollReadMs(phaseOf({ phase, record: null }, b, now));
        assert.equal(every(voted(status)), every(ballots(status)), `${phase} ${status} ${now}`);
      }
    }
  }
  assert.equal(pollReadMs('voting'), null);
  assert.equal(pollReadMs('counting'), 25_000);
});

// ─── Places ─────────────────────────────────────────────────────────────────

const times = (code: string, n: number): string[] => Array.from({ length: n }, () => code);

test('small countries are folded into regions, small regions into elsewhere', () => {
  assert.deepEqual(placeCounts([...times('KE', 3), 'NG', 'MW', 'CD', 'DE', 'FR', 'US']), [
    { kind: 'country', code: 'KE', count: 3 },
    { kind: 'region', code: 'africa', count: 3 },
    { kind: 'region', code: 'other', count: 3 },
  ]);
  assert.deepEqual(placeCounts(['', 'ZZ', 'Kenya', ...times('ke', 3)]), [
    { kind: 'country', code: 'KE', count: 3 },
    { kind: 'region', code: 'other', count: 3 },
  ]);
  assert.deepEqual(placeCounts(times('ZZ', 4)), [{ kind: 'region', code: 'other', count: 4 }]);
  assert.deepEqual(placeCounts(times('ZA', 2).concat('KE')), [{ kind: 'region', code: 'africa', count: 3 }]);
});

test('one person elsewhere is not shown alone: the smallest group joins them', () => {
  assert.deepEqual(placeCounts([...times('KE', 5), ...times('DE', 3), 'US']), [
    { kind: 'country', code: 'KE', count: 5 },
    { kind: 'region', code: 'other', count: 4 },
  ]);
  assert.deepEqual(placeCounts(['KE', 'DE']), []);
  assert.deepEqual(placeCounts([]), []);
});

test('no count under three, and nobody missing from the sum, for any mix of 3 to 25 people', () => {
  const codes = ['KE', 'NG', 'ZA', 'DE', 'FR', 'US', 'BR', 'IN', 'EG', '', 'ZZ'];
  let seed = 7;
  const random = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let run = 0; run < 2000; run++) {
    const people = Array.from({ length: 3 + random(23) }, () => codes[random(1 + random(codes.length))]);
    const counts = placeCounts(people);
    assert.ok(counts.every((c) => c.count >= 3), JSON.stringify([people, counts]));
    assert.equal(counts.reduce((sum, c) => sum + c.count, 0), people.length);
    assert.equal(new Set(counts.map((c) => `${c.kind}:${c.code}`)).size, counts.length);
  }
});

// ─── Settings ───────────────────────────────────────────────────────────────

const good = { v: 1, decides: 'quadratic', joinBy: '2027-05-24T16:00:00Z', voteCloses: '2027-05-28T16:00:00Z' };
const read = (more: object) => parseSettings(JSON.stringify({ ...good, ...more }));

test('the defaults survive being stored and read', () => {
  const settings = defaultSettings(good.joinBy, good.voteCloses);
  assert.deepEqual(parseSettings(JSON.stringify(settings)), settings);
  assert.deepEqual(read({}), { ...settings, decides: 'quadratic' });
});

test('what decides the round is refused when wrong, with the reason', () => {
  const cases: [unknown, RegExp][] = [
    ['{', /not JSON/], ['null', /not an object/], ['[]', /not an object/], ['7', /not an object/], [undefined, /not an object/],
    [' '.repeat(20_001), /too long/],
    [{ ...good, v: 2 }, /^v /], [{ ...good, decides: 'plurality' }, /^decides/],
    [{ ...good, joinBy: 'soon' }, /^joinBy/],
    [{ ...good, joinBy: '2027-05-24T16:00' }, /^joinBy/], // no zone: another moment in each country
    [{ ...good, voteCloses: '2027-02-31T16:00:00Z' }, /^voteCloses/],
    [{ ...good, joinBy: good.voteCloses }, /not before/],
    [{ ...good, joinBy: '2027-05-28T18:30:00+02:00' }, /not before/], // 16:30 UTC
    [{ ...good, credits: '100' }, /^credits/], [{ ...good, textLimit: null }, /^textLimit/], [{ ...good, minCosigners: 0.5 }, /^minCosigners/],
  ];
  for (const [stored, reason] of cases) {
    assert.match(settingsProblem(stored) ?? '', reason);
    assert.equal(parseSettings(stored), null);
  }
  assert.equal(settingsProblem(good), null);
});

test('numbers out of range are moved into it', () => {
  const low = read({ credits: -4, minCosigners: -1, maxDraftsPerPerson: 0, textLimit: 1 });
  assert.deepEqual([low?.credits, low?.minCosigners, low?.maxDraftsPerPerson, low?.textLimit], [10, 0, 1, 200]);
  const high = read({ credits: 1e9, minCosigners: 99, maxDraftsPerPerson: 99, textLimit: 1e9 });
  assert.deepEqual([high?.credits, high?.minCosigners, high?.maxDraftsPerPerson, high?.textLimit], [1000, 5, 5, 10_000]);
});

test('moments and research keep only what is safe', () => {
  const at = '2027-05-10T17:00:00Z';
  const settings = read({
    moments: [
      null, 'x', { key: 'kickoff' }, { key: 'clinic', at: 'later' }, { at },
      { key: 'kickoff', at, link: 'https://call.example/a?b=1', minutes: 9999, extra: 'x' },
      { key: 'clinic', at, link: 'javascript:alert(1)' },
      { key: 'reveal', at, link: 'http://call.example' },
      { key: 'more', at, link: `https://call.example/${'a'.repeat(500)}` },
    ],
    research: { consentVersion: 'v'.repeat(61), surveyVersion: 5, handover: 'https://user:pass@example.org' },
  });
  assert.deepEqual(settings?.moments, [
    { key: 'kickoff', at, minutes: 480, link: 'https://call.example/a?b=1' }, { key: 'clinic', at }, { key: 'reveal', at }, { key: 'more', at },
  ]);
  assert.deepEqual(settings?.research, { consentVersion: '', surveyVersion: 'draft-2', handover: '' });
  assert.equal(read({ research: { handover: 'https://survey.example/x' } })?.research.handover, 'https://survey.example/x');
  assert.equal(read({ moments: Array.from({ length: 50 }, () => ({ key: 'k', at })) })?.moments.length, 12);
  assert.deepEqual(read({ moments: 'none', research: 'none' })?.moments, []);
});

test('credits: names keep their country, a member listed without a name is never pointed at', () => {
  const member = (name: string, country: string, choice: 'full' | 'first' | 'country' | 'none' | undefined, wrote = false) => ({ name, country, choice, wrote });
  const { credits, unlisted } = publishedCredits([
    member('Amina Odhiambo', 'KE', 'full', true),
    member('Brian Mwangi', 'KE', 'country'),
    member('Carol Wanjiru', 'KE', 'none'),
    member('Dele Okafor', 'NG', 'country'),
    member('Efua Mensah', 'GH', 'first'),
    member('Farah Tembo', 'MW', undefined),
    member('Greta Lind', 'SE', 'country'),
    member('Hana Novak', 'CZ', 'none'),
    member('Ivo Rossi', 'IT', undefined),
    member('Jo Park', '', 'country'),
    member('', 'KE', 'full'),
  ]);
  assert.equal(unlisted, 4);
  assert.deepEqual(credits, [
    { name: 'Amina Odhiambo', country: 'KE', region: null, wrote: true },
    { name: 'Efua', country: 'GH', region: null, wrote: false },
    // Four members from Kenya: the country is in the members' count, so it is shown.
    { name: null, country: 'KE', region: null, wrote: false },
    { name: null, country: 'KE', region: null, wrote: false },
    // One from Nigeria: the region the count shows (three members).
    { name: null, country: null, region: 'africa', wrote: false },
    // One from Sweden: the count folds Europe's three into "elsewhere" with the member who
    // has no country, so no place. And one with no country on the profile.
    { name: null, country: null, region: null, wrote: false },
    { name: null, country: null, region: null, wrote: false },
  ]);
});

test('a person is told that they took part only when the page knows of it', () => {
  const drafts = linkRevisions([proposal(1, A, null, [B]), proposal(2, A, 1)]);
  const none = { approval: null, quadratic: null };
  assert.ok(knownTookPart(none, A, drafts));
  // A co-signature on an earlier version counts too.
  assert.ok(knownTookPart(none, B.toUpperCase().replace('0X', '0x'), drafts));
  // Someone who joined after voting opened, and did nothing.
  assert.equal(knownTookPart(none, C, drafts), false);
  assert.equal(knownTookPart(null, C, drafts), false);
  assert.equal(knownTookPart(null, null), false);
  // A ballot of either kind on this device.
  const sent = { myReceipt: { kind: 'quadratic' } } as PollState;
  const unsent = { myReceipt: null } as PollState;
  assert.ok(knownTookPart({ approval: unsent, quadratic: sent }, C, drafts));
  assert.ok(knownTookPart({ approval: sent, quadratic: unsent }, C));
  assert.equal(knownTookPart({ approval: unsent, quadratic: unsent }, C, drafts), false);
});
