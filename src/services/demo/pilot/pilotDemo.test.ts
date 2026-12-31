// The sample round (W3): the data is deterministic and consistent, and the
// demo layer behaves as a round does. Runs without a browser: with no
// localStorage the layer keeps its state in memory.
//   node --test "src/services/demo/pilot/**/*.test.ts"
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { TITLE_LIMIT, ballotList, checkLabel, currentDrafts, cosignersBesidesAuthor, draftsOf, joinDraftText, placeCounts, quadraticCost, phaseOf, quadraticProblem, resultOf } from '../../pilot/rules.ts';
import { DEMO_PHASES, DEMO_RECORD, DEMO_ROUND, getDemoPhase, jumpToPhase, record, resetDemoRound, round, setDemoPhase, twoBallots } from './index.ts';
import { consentText } from '../../pilot/consentText.ts';
import { researchDevice } from '../../pilot/researchCore.ts';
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
  for (const phase of DEMO_PHASES) {
    setDemoPhase(phase);
    assert.equal(getDemoPhase(), phase);
    const r = await round.readRound(R);
    const b = await twoBallots.readTwoBallots(R);
    // What the screens show: no step of the demo adds a phase to the round's.
    assert.equal(phaseOf(r, b, Date.now()), phase === 'voted' ? 'voting' : phase === 'published' ? 'result' : phase);
    seen[phase] = [r.phase, b.status, b.approval?.cast, b.quadratic?.cast, (await twoBallots.myReceipts(R)).length, !!r.record, (await twoBallots.readResult(R)) !== null];
    const joinBy = Date.parse(r.settings.joinBy);
    const closes = Date.parse(r.settings.voteCloses);
    assert.equal(joinBy > now, phase === 'writing');
    assert.equal(closes > now, phase === 'writing' || phase === 'voting' || phase === 'voted');
    // Long after the close the page would say that the count is late.
    if (phase === 'counting') assert.ok(Date.now() - closes < 2.1 * 60_000);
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
    // The round's issue alone knows a result once the record is published, as on the real layer.
    result: ['counting', 'counted', 20, 19, 2, false, true],
    published: ['result', 'counted', 20, 19, 2, true, true],
  });
});

test('an untouched finished round is the sample dataset’s round', async () => {
  setDemoPhase('result');
  assert.deepEqual(await twoBallots.readResult(R), sampleResult());
});

test('a jump straight past voting leaves what every later page needs', async () => {
  for (const [i, phase] of (['voted', 'counting', 'result', 'published'] as const).entries()) {
    resetDemoRound();
    const kept = new Map<string, string>();
    const store = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => { kept.set(k, v); }, remove: (k: string) => { kept.delete(k); } };
    const device = researchDevice({
      local: store, session: store, demo: () => true, person: () => 'demo', now: () => Date.now(),
      random: (count) => new Uint8Array(count).fill(i), approved: () => false,
    });
    jumpToPhase(phase, () => device.ballotOrder(R));

    // The receipt: both ballots, sent before the close, on the ledger.
    const { settings } = await round.readRound(R);
    const receipts = await twoBallots.myReceipts(R);
    assert.deepEqual(receipts.map((r) => r.kind), ['approval', 'quadratic'], phase);
    for (const r of receipts) {
      assert.ok(r.onLedger && r.receiptCode && r.sentAt < Date.now() && r.sentAt < Date.parse(settings.voteCloses), phase);
      assert.ok(r.sentAt > Date.parse(settings.joinBy), phase);
    }

    // The research record, for someone who says yes after the jump and answers the questions after the result.
    const consentVersion = settings.research.consentVersion;
    assert.ok(device.setConsent(R, { version: consentVersion, ballots: true, survey: true, decidedAt: null }));
    const counted = phase === 'result' || phase === 'published';
    const request = { round: R.round, ref: R, enabled: true, counted, voteCloses: settings.voteCloses, consentVersion, surveyVersion: consentText(consentVersion).surveyVersion, receipts, lang: 'en' };
    assert.equal(device.recordRefusal(request), counted ? 'questions-open' : 'no-result', phase);
    device.closeSurvey(R, 'after-result');
    const handed = device.buildRecord(request);
    assert.equal(handed !== null, counted, phase);
    if (handed) assert.deepEqual(handed.ballots?.approval, [...receipts[0].approval!].sort((a, b) => a - b));
    // How to be named is not chosen by a jump, whenever that choice is offered.
    assert.ok((await round.listCredits(R)).every((c) => c.agent !== VIEWER));
  }
});

test('stepping back to writing or voting draws no order and drops the ballots', async () => {
  setDemoPhase('published');
  for (const phase of ['voting', 'writing'] as const) {
    jumpToPhase(phase, () => assert.fail('no ballot was shown'));
    assert.deepEqual(await twoBallots.myReceipts(R), []);
  }
});

test('writing follows the rules and refuses with their codes', async () => {
  const id = await round.addDraft(R, TEXT);
  assert.equal(id, 10);
  await assert.rejects(round.addDraft(R, TEXT), code('too-many-drafts'));
  await assert.rejects(round.reviseDraft(R, id, { ...TEXT, body: 'x'.repeat(2600) }), code('text-too-long'));
  await assert.rejects(round.reviseDraft(R, 7, TEXT), code('not-your-draft'));
  await assert.rejects(round.cosign(R, id), code('own-draft'));
  await assert.rejects(round.cosign(R, 1), code('draft-revised'));
  await assert.rejects(round.cosign(R, 99), code('no-such-draft'));
  await assert.rejects(round.addDraft(R, { title: ' ', body: 'x' }), code('no-title'));
  await assert.rejects(round.addDraft(R, { title: 'x', body: '' }), code('no-body'));
  await assert.rejects(round.addDraft(R, { title: 'x'.repeat(121), body: 'x' }), code('title-too-long'));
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

  await assert.rejects(round.addComment(R, { text: ' ' }), code('empty-comment'));
  await assert.rejects(round.addComment(R, { text: 'Hello', parentId: 99 }), code('no-such-comment'));

  setDemoPhase('voting');
  for (const write of [
    () => round.addDraft(R, TEXT), () => round.reviseDraft(R, revised, TEXT), () => round.cosign(R, 7),
    () => round.withdrawCosign(R, 8), () => round.addComment(R, { text: 'Too late' }),
  ]) await assert.rejects(write(), code('writing-closed'));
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
  await assert.rejects(round.saveRoundSettings(R, { ...settings, joinBy: settings.voteCloses }), code('bad-settings'));
  await assert.rejects(round.saveRoundSettings(R, { ...settings, credits: 5 }), code('bad-settings'));
});

test('writing and talking also end at joinBy, before there is a ballot', async (t) => {
  const { settings } = await round.readRound(R);
  const joinBy = Date.now() + 200;
  await round.saveRoundSettings(R, { ...settings, joinBy: new Date(joinBy).toISOString() });
  t.mock.method(Date, 'now', () => joinBy + 1);
  assert.equal((await round.readRound(R)).ballot, null);
  await assert.rejects(round.addComment(R, { text: 'Too late' }), code('writing-closed'));
  await assert.rejects(round.cosign(R, 7), code('writing-closed'));
  // Writing has ended, voting has not closed: too early to choose a name.
  await assert.rejects(round.setCredit(R, 'first'), code('voting-not-closed'));
});

test('how to be named is chosen once voting has closed, not while writing or voting', async () => {
  await assert.rejects(round.setCredit(R, 'first'), code('voting-not-closed'));
  assert.equal((await round.listCredits(R)).length, 0);
  setDemoPhase('voting');
  await assert.rejects(round.setCredit(R, 'first'), code('voting-not-closed'));
  assert.equal((await round.listCredits(R)).length, 0);
  setDemoPhase('counting');
  await round.setCredit(R, 'first');
  assert.deepEqual((await round.listCredits(R)).map((c) => c.choice), ['first']);
});

test('counted comes before published: names are chosen in between, and fixed by publishing', async () => {
  setDemoPhase('result');
  assert.equal((await round.readRound(R)).record, null);
  await assert.rejects(record.readPublicRecord(DEMO_RECORD), code('not-published'));
  // The sample members have chosen (one never does); the viewer has not.
  assert.equal((await round.listCredits(R)).length, 19);
  await assert.rejects(round.setCredit(R, 'nickname' as 'none'), code('bad-credit'));
  await round.setCredit(R, 'country');
  await round.setCredit(R, 'first');
  assert.equal((await round.listCredits(R)).length, 20);

  await record.publishRecord(R);
  assert.equal(getDemoPhase(), 'published');
  await record.publishRecord(R); // again: the same record
  await assert.rejects(round.setCredit(R, 'full'), code('already-published'));
  const published = await record.readPublicRecord(DEMO_RECORD);
  assert.ok(published.credits.some((c) => c.name === 'Sam'));
  assert.ok(published.closedAt < published.publishedAt && published.publishedAt <= Date.now());

  // A presenter can step back and choose again.
  setDemoPhase('result');
  await round.setCredit(R, 'full');
  setDemoPhase('published');
  assert.ok((await record.readPublicRecord(DEMO_RECORD)).credits.some((c) => c.name === 'Sam Holm'));
  await assert.rejects(record.readPublicRecord({ ...DEMO_RECORD, record: 'demo-other' }), code('not-a-record'));
});

test('a published round looked at a day later still has its publishing in the past', async (t) => {
  setDemoPhase('result');
  await record.publishRecord(R);
  const later = Date.now() + 26 * 3_600_000;
  t.mock.method(Date, 'now', () => later);
  assert.equal(getDemoPhase(), 'published');
  assert.ok((await record.readPublicRecord(DEMO_RECORD)).publishedAt <= later);
});

test('only a request or an agent id is let in', async () => {
  await round.letIn(R, round.requestLink(R));
  await round.letIn(R, `0x${'1'.repeat(40)}`);
  await assert.rejects(round.letIn(R, 'my friend'), code('bad-agent'));
});

test('the organizer opens the vote, a member votes, the count opens, the record is published', async (t) => {
  const { settings } = await round.readRound(R);
  const drafts = ballotList(await round.listDrafts(R), settings);
  const closesAt = Date.parse(settings.voteCloses);
  await assert.rejects(twoBallots.setUpTwoBallots(R, { drafts, closesAt: closesAt + 3_600_000 }), code('settings-changed'));
  await assert.rejects(twoBallots.setUpTwoBallots(R, { drafts: [], closesAt }), code('no-drafts'));
  await twoBallots.setUpTwoBallots(R, { drafts, closesAt });
  await assert.rejects(twoBallots.setUpTwoBallots(R, { drafts, closesAt }), code('already-open'));
  const open = await twoBallots.readTwoBallots(R);
  assert.equal(open.status, 'open');
  assert.equal(open.approval?.closesAt, closesAt);
  assert.ok(open.approval?.labels.every((label, i) => checkLabel(label, drafts[i])));
  // Nothing is sent before the boxes have confirmed the vote.
  const early = await twoBallots.sendBallots(R, { approval: [6], quadratic: { 6: 1 } }, () => {});
  assert.deepEqual(early.failed, [{ kind: 'approval', reason: 'box' }, { kind: 'quadratic', reason: 'box' }]);
  assert.equal(await twoBallots.checkBoxes(R), 'agree');

  const steps: string[] = [];
  const started = Date.now();
  const sent = await twoBallots.sendBallots(R, { approval: [6, 2], quadratic: { 6: 9, 2: 4 } }, (p) => steps.push(p.step), { decidingOnly: true });
  assert.ok(Math.abs(Date.now() - started - 4000) < 700);
  assert.deepEqual(steps, ['checking', 'proving', 'sealing', 'sending', 'done']);
  assert.deepEqual([sent.sent, sent.failed], [['approval'], []]);
  const voted = await twoBallots.readTwoBallots(R);
  // With the boxes first, and on the ledger a little later.
  assert.equal(sent.receipts[0].onLedger, null);
  assert.deepEqual([getDemoPhase(), voted.approval?.cast, voted.quadratic?.cast], ['voted', 11, 11]);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 60_000);
  const landed = await twoBallots.readTwoBallots(R);
  assert.deepEqual([landed.approval?.myReceipt?.onLedger, landed.approval?.cast, landed.quadratic?.cast], [true, 12, 11]);
  t.mock.restoreAll();

  // The same ballot again is answered as sent; another in its place is refused.
  const again = await twoBallots.sendBallots(R, { approval: [2, 6], quadratic: {} }, () => {}, { decidingOnly: true });
  assert.deepEqual([again.sent, again.failed, again.receipts[0].receiptCode], [['approval'], [], sent.receipts[0].receiptCode]);
  const other = await twoBallots.sendBallots(R, { approval: [2], quadratic: {} }, () => {}, { decidingOnly: true });
  assert.deepEqual([other.sent, other.failed], [[], [{ kind: 'approval', reason: 'refused' }]]);
  await assert.rejects(twoBallots.openBallots(R), code('not-counted'));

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

test('opening the vote early leaves the opening of the result where it was, never before the close', async () => {
  const before = (await round.readRound(R)).settings;
  const drafts = ballotList(await round.listDrafts(R), before);
  await twoBallots.setUpTwoBallots(R, { drafts, closesAt: Date.parse(before.voteCloses) });
  const revealOf = (s: typeof before) => s.moments.find((m) => m.key === 'reveal')?.at ?? '';
  const after = (await round.readRound(R)).settings;
  assert.equal(after.voteCloses, before.voteCloses);
  assert.equal(revealOf(after), revealOf(before));
  assert.ok(Date.parse(after.joinBy) <= Date.now());
  for (const phase of DEMO_PHASES) {
    setDemoPhase(phase);
    const { settings } = await round.readRound(R);
    assert.ok(Date.parse(revealOf(settings)) >= Date.parse(settings.voteCloses), phase);
  }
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
  await record.publishRecord(R);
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
  // The places count every member, listed or not.
  assert.equal(r.places.reduce((sum, p) => sum + p.count, 0), PEOPLE.length);
  assert.deepEqual(r.places, placeCounts(PEOPLE.map((p) => p.country)));
  for (const p of r.places) assert.ok(p.count >= 3 || p.code === 'other', `${p.code}: ${p.count}`);
  assert.ok(r.places.some((p) => p.kind === 'region'));
  const shown = new Set(r.places.filter((p) => p.kind === 'country').map((p) => p.code));
  for (const c of r.credits) if (!c.name && c.country) assert.ok(shown.has(c.country));
});

test('a ballot still on its way when voting closes is said to have met the close, never to be sent again', async () => {
  setDemoPhase('voting');
  await twoBallots.checkBoxes(R);
  const { settings } = await round.readRound(R);
  const [first] = ballotList(await round.listDrafts(R), settings);
  let closed = false;
  const sent = await twoBallots.sendBallots(R, { approval: [first.id], quadratic: {} }, ({ step }) => {
    if (step === 'sending' && !closed) { closed = true; setDemoPhase('counting'); }
  });
  assert.ok(closed);
  assert.deepEqual([sent.sent, sent.failed], [[], [{ kind: 'approval', reason: 'closed' }, { kind: 'quadratic', reason: 'closed' }]]);
});
