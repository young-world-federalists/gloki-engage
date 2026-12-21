// The sample round (W3): the data is deterministic and consistent, and the
// demo layer behaves as a round does. Runs without a browser: with no
// localStorage the layer keeps its state in memory.
//   node --test "src/services/demo/pilot/**/*.test.ts"
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { TITLE_LIMIT, ballotList, checkLabel, currentDrafts, cosignersBesidesAuthor, draftsOf, joinDraftText, placeCounts, quadraticCost, quadraticProblem, resultOf } from '../../pilot/rules.ts';
import { DEMO_RECORD, DEMO_ROUND, getDemoPhase, record, resetDemoRound, round, setDemoPhase, twoBallots } from './index.ts';
import { COMMENTS, PROPOSALS } from './content.ts';
import { FIRST_SEED, SEED, count } from './model.ts';
import { PEOPLE, VIEWER } from './people.ts';
import { sampleDrafts, sampleRound } from './sampleRound.ts';

const R = DEMO_ROUND;
const code = (c: string) => (e: Error) => e.message.startsWith(`pilot/${c}: `);
const TEXT = { title: 'A test draft', body: 'The Congress calls on everyone to test.' };
const sampleResult = (seed = SEED) => {
  const s = sampleRound(seed);
  const ids = s.drafts.map((d) => d.id);
  return resultOf(count('approval', ids, s.voters), count('quadratic', ids, s.voters), s.eligible);
};

beforeEach(() => resetDemoRound());

test('sampleRound and its result are the same on every run', () => {
  assert.deepEqual(sampleRound(), sampleRound());
  assert.deepEqual(sampleResult(), sampleResult());
});

test('the seed is the first from FIRST_SEED whose two rankings differ', () => {
  const differs = (seed: number) => {
    const r = sampleResult(seed);
    return JSON.stringify(r.deciding.rank) !== JSON.stringify(r.comparison?.rank);
  };
  let first = FIRST_SEED;
  while (!differs(first)) first += 1;
  assert.equal(SEED, first);
});

test('members, voters and ballots are consistent', () => {
  const s = sampleRound();
  assert.equal(s.members.length, 21);
  assert.equal(s.eligible, 21);
  assert.equal(new Set(s.members.map((m) => m.country)).size, 9);
  assert.equal(new Set(PEOPLE.map((p) => p.key)).size, 21);
  assert.equal(new Set(s.voters.map((v) => v.member)).size, 19);
  assert.equal(s.voters.filter((v) => v.sentBoth).length, 18);
  assert.ok(s.voters.every((v) => v.approval !== null && v.member > 0 && v.member < 21));
  const ids = s.drafts.map((d) => d.id);
  for (const v of s.voters) {
    assert.ok(v.approval?.every((id) => ids.includes(id)));
    if (v.quadratic) {
      assert.equal(quadraticProblem(v.quadratic, s.credits, ids), null);
      assert.ok(quadraticCost(v.quadratic) > 80, 'most credits are spent');
    }
  }
  const r = sampleResult();
  assert.deepEqual([r.deciding.cast, r.comparison?.cast], [19, 18]);
});

test('the sample texts keep the round’s own rules', () => {
  const drafts = sampleDrafts();
  const live = currentDrafts(drafts);
  assert.equal(live.length, 7);
  assert.equal(live.filter((d) => d.revision === 2).length, 2);
  assert.equal(draftsOf(drafts, VIEWER).length, 1);
  assert.deepEqual(live.filter((d) => cosignersBesidesAuthor(d) === 0).map((d) => d.id), [8]);
  assert.equal(ballotList(drafts, { minCosigners: 1 }).length, 6);
  for (const p of PROPOSALS) {
    assert.ok(p.body.length >= 600 && p.body.length <= 1500, `${p.id}: ${p.body.length}`);
    assert.ok(p.title.length <= TITLE_LIMIT && joinDraftText(p).length <= 2500);
    assert.ok(!p.cosigners.includes(p.author));
  }
  for (const text of [...PROPOSALS.map((p) => p.title + p.body), ...COMMENTS.map((c) => c.text)]) {
    assert.doesNotMatch(text, /[–—]|\s-\s/, 'no dash as punctuation');
  }
  for (const c of COMMENTS) {
    const parent = COMMENTS.find((x) => x.id === c.parentId);
    if (c.parentId) assert.ok(parent && parent.day < c.day);
    if (c.about) assert.ok((PROPOSALS.find((p) => p.id === c.about)?.day ?? 99) < c.day);
  }
});

test('each phase shows a round in that phase', async () => {
  const now = Date.now();
  const seen: Record<string, unknown[]> = {};
  for (const phase of ['writing', 'voting', 'voted', 'counting', 'result'] as const) {
    setDemoPhase(phase);
    assert.equal(getDemoPhase(), phase);
    const r = await round.readRound(R);
    const b = await twoBallots.readTwoBallots(R);
    seen[phase] = [r.phase, b.status, b.approval?.cast, b.quadratic?.cast, (await twoBallots.myReceipts(R)).length, !!r.record, (await twoBallots.readResult(R)) !== null];
    const joinBy = Date.parse(r.settings.joinBy);
    const closes = Date.parse(r.settings.voteCloses);
    assert.equal(joinBy > now, phase === 'writing');
    assert.equal(closes > now, phase === 'writing' || phase === 'voting' || phase === 'voted');
    assert.equal(r.settings.moments.length, 4);
    assert.ok((await round.listDrafts(R)).every((d) => d.at <= Date.now()));
    const comments = (await round.listComments(R)).length;
    assert.ok(comments >= 12 && comments <= 18, `${phase}: ${comments} comments`);
  }
  assert.deepEqual(seen, {
    writing: ['writing', 'none', undefined, undefined, 0, false, false],
    voting: ['voting', 'open', 11, 11, 0, false, false],
    voted: ['voting', 'open', 12, 12, 2, false, false],
    counting: ['counting', 'closed', 20, 19, 2, false, false],
    result: ['result', 'counted', 20, 19, 2, true, true],
  });
});

test('an untouched finished round is the sample dataset’s round', async () => {
  setDemoPhase('result');
  assert.deepEqual(await twoBallots.readResult(R), sampleResult());
});

test('writing follows the rules and refuses with their codes', async () => {
  const id = await round.addDraft(R, TEXT);
  assert.equal(id, 10);
  await assert.rejects(round.addDraft(R, TEXT), code('too-many-drafts'));
  await assert.rejects(round.reviseDraft(R, id, { ...TEXT, body: 'x'.repeat(2600) }), code('text-too-long'));
  await assert.rejects(round.reviseDraft(R, 7, TEXT), code('not-your-draft'));
  await assert.rejects(round.cosign(R, id), code('own-draft'));
  await assert.rejects(round.cosign(R, 1), code('not-current'));
  const revised = await round.reviseDraft(R, id, TEXT);
  const mine = (await round.listDrafts(R)).find((d) => d.id === revised);
  assert.deepEqual([mine?.rootId, mine?.revision, mine?.cosigners.length], [id, 2, 0]);

  await round.cosign(R, 8);
  await round.cosign(R, 8);
  assert.equal((await round.listDrafts(R)).find((d) => d.id === 8)?.cosigners.length, 1);
  await round.withdrawCosign(R, 8);
  assert.equal((await round.listDrafts(R)).find((d) => d.id === 8)?.cosigners.length, 0);
  await round.cosign(R, 8);

  const before = (await round.listComments(R)).length;
  await round.addComment(R, { text: ' Hello ', about: 8 });
  assert.equal((await round.listComments(R)).at(-1)?.text, 'Hello');
  assert.equal((await round.listComments(R)).length, before + 1);

  setDemoPhase('voting');
  await assert.rejects(round.addDraft(R, TEXT), code('writing-closed'));
  await assert.rejects(round.cosign(R, 7), code('writing-closed'));
  assert.deepEqual((await twoBallots.readTwoBallots(R)).approval?.draftIds, [6, 2, 9, 4, 5, 7, 8]);
  await assert.rejects(round.saveRoundSettings(R, (await round.readRound(R)).settings), code('voting-open'));
  await assert.rejects(round.readRound({ ...R, round: 'demo-other' }), code('not-a-round'));
});

test('settings are kept with their dates', async () => {
  const { settings } = await round.readRound(R);
  const joinBy = new Date(Date.parse(settings.joinBy) + 3_600_000).toISOString();
  await round.saveRoundSettings(R, { ...settings, joinBy, minCosigners: 2 });
  const after = (await round.readRound(R)).settings;
  assert.deepEqual(after, { ...settings, joinBy, minCosigners: 2 });
});

test('the organizer opens the vote, a member votes, the count opens, the record is published', async () => {
  const { settings } = await round.readRound(R);
  const drafts = ballotList(await round.listDrafts(R), settings);
  const closesAt = Date.now() + 2 * 86_400_000;
  await assert.rejects(twoBallots.setUpTwoBallots(R, { drafts, closesAt: 1 }), code('closes-in-the-past'));
  await twoBallots.setUpTwoBallots(R, { drafts, closesAt });
  const open = await twoBallots.readTwoBallots(R);
  assert.equal(open.status, 'open');
  assert.equal(open.approval?.closesAt, closesAt);
  assert.ok(open.approval?.labels.every((label, i) => checkLabel(label, drafts[i])));
  assert.equal(await twoBallots.checkBoxes(R), 'agree');

  const steps: string[] = [];
  const started = Date.now();
  const sent = await twoBallots.sendBallots(R, { approval: [6, 2], quadratic: { 6: 9, 2: 4 } }, (p) => steps.push(p.step), { decidingOnly: true });
  assert.ok(Math.abs(Date.now() - started - 4000) < 700);
  assert.deepEqual(steps, ['checking', 'proving', 'sealing', 'sending', 'done']);
  assert.deepEqual([sent.sent, sent.failed], [['approval'], []]);
  const voted = await twoBallots.readTwoBallots(R);
  assert.deepEqual([getDemoPhase(), voted.approval?.cast, voted.quadratic?.cast], ['voted', 12, 11]);

  setDemoPhase('counting');
  await assert.rejects(record.publishRecord(R), code('not-counted'));
  await twoBallots.openBallots(R);
  assert.equal((await round.readRound(R)).record, null);
  await assert.rejects(record.readPublicRecord(DEMO_RECORD), code('not-published'));
  const result = await twoBallots.readResult(R);
  assert.equal(result?.deciding.totals[2], sampleResult().deciding.totals[2] + 1);
  assert.deepEqual(await record.publishRecord(R), DEMO_RECORD);
  assert.deepEqual((await round.readRound(R)).record, DEMO_RECORD);
  const verdict = await twoBallots.recount(R);
  assert.deepEqual([verdict.state, verdict.ballots], ['matches', 20 + 18]);
});

test('a ballot that breaks the rules is refused, not counted', async () => {
  setDemoPhase('voting');
  const out = await twoBallots.sendBallots(R, { approval: [99], quadratic: { 6: 11 } }, () => {});
  assert.deepEqual(out.failed.map((f) => f.reason), ['refused', 'refused']);
  assert.equal(getDemoPhase(), 'voting');
});

test('the public record names people as they asked, and no ids', async () => {
  setDemoPhase('result');
  await round.setCredit(R, 'full');
  const { record: r, textMatches, recount, result } = await record.readPublicResult(DEMO_RECORD);
  const text = JSON.stringify(r);
  for (const p of PEOPLE) assert.ok(!text.includes(p.key), p.key);
  assert.ok(!text.includes('demo-user') && !text.includes(VIEWER));
  assert.ok(!text.includes('Weber') && !text.includes('Adeyemi') && !text.includes('Bauer'));
  assert.ok(r.credits.some((c) => c.name === 'Sam Holm' && c.wrote));
  assert.ok(Object.values(textMatches).length === 6 && Object.values(textMatches).every(Boolean));
  assert.equal(recount.state, 'matches');
  assert.ok(result.winner !== null);

  // Everyone is listed or counted as not listed; nobody is in both.
  assert.equal(r.credits.length + r.unlisted, 21);
  assert.equal(r.places.reduce((sum, p) => sum + p.count, 0), r.credits.length);
  const listed = PEOPLE.filter((p) => p.key === VIEWER || (p.credit && p.credit !== 'none'));
  assert.deepEqual(r.places, placeCounts(listed.map((p) => p.country)));
  for (const p of r.places) assert.ok(p.count >= 3 || p.code === 'other', `${p.code}: ${p.count}`);
  assert.ok(r.places.some((p) => p.kind === 'region'));
  const shown = new Set(r.places.filter((p) => p.kind === 'country').map((p) => p.code));
  for (const c of r.credits) if (!c.name && c.country) assert.ok(shown.has(c.country));
});
