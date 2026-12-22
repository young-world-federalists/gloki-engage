// The research part: consent, the record, its text (docs/PILOT.md, decisions 11 to 13).
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CODE_ALPHABET, checkRecord, cleanAnswers, allItems, durationBucket, makeCode, parseRecordText, readCode, recordAsText,
  recordLines, researchDevice, showCode, type RecordRequest, type Store,
} from './researchCore.ts';
import { SURVEY_VERSION, surveyItems } from './survey.ts';
import type { BallotKind, BallotReceipt, ResearchConsent, ResearchRecord, RoundRef, TimingEvent } from './types.ts';

const CLOSE = '2027-05-28T16:00:00Z';
const REF: RoundRef = { server: 'https://node.example', agent: `0x${'a'.repeat(40)}`, community: '0xc', round: '0xround' };

function mapStore() {
  const map = new Map<string, string>();
  const store: Store = {
    get: (k) => map.get(k) ?? null,
    set: (k, v) => { map.set(k, v); },
    remove: (k) => { map.delete(k); },
  };
  return { map, store };
}

function setup({ demo = false, approved = ['approved-1'] as string[] } = {}) {
  const local = mapStore();
  const session = mapStore();
  const world = { now: Date.parse(CLOSE) - 3_600_000, person: '0xme', byte: 0 };
  const device = researchDevice({
    local: local.store,
    session: session.store,
    demo: () => demo,
    person: () => world.person,
    now: () => world.now,
    random: (count) => Uint8Array.from({ length: count }, () => (world.byte = (world.byte * 73 + 41) % 256)),
    approved: (v) => approved.includes(v),
  });
  return { device, world, local: local.map, session: session.map };
}

const consent = (over: Partial<ResearchConsent> = {}): ResearchConsent =>
  ({ version: 'approved-1', ballots: true, survey: true, decidedAt: null, ...over });

const RECEIPTS = [
  { kind: 'approval', poll: 1, sentAt: 1_700_000_000_000, receiptCode: 'RECEIPT-A', approval: [5, 2], onLedger: true, salt: 'SECRET', commitment: 'SECRET', nullifier: 'SECRET' },
  { kind: 'quadratic', poll: 2, sentAt: 1_700_000_000_000, receiptCode: 'RECEIPT-Q', quadratic: { 2: 3, 4: 0, 5: 9 }, onLedger: null, pasteCode: 'SECRET' },
] as unknown as BallotReceipt[];

const request = (over: Partial<RecordRequest> = {}): RecordRequest => ({
  round: REF.round, ref: REF, enabled: true, counted: true, voteCloses: CLOSE, consentVersion: 'approved-1',
  surveyVersion: SURVEY_VERSION, receipts: RECEIPTS, lang: 'fr', ...over,
});

/** A person who agreed, voted, went back once to change something, answered, and is there after the result. */
function finished(over: Partial<ResearchConsent> = {}) {
  const s = setup();
  s.device.ballotOrder(REF);
  s.device.setConsent(REF, consent(over));
  for (const [what, kind, seconds] of [
    ['ballot-shown', 'approval', 0], ['choice-changed', 'approval', 10], ['ballot-done', 'approval', 10],
    ['ballot-shown', 'quadratic', 0], ['explainer-opened', 'quadratic', 5], ['choice-changed', 'quadratic', 100],
    ['choice-changed', 'quadratic', 100], ['ballot-done', 'quadratic', 0], ['review-shown', undefined, 0],
    ['ballot-shown', 'quadratic', 0], ['choice-changed', 'quadratic', 1], ['ballot-done', 'quadratic', 0], ['review-shown', undefined, 0], ['sent', undefined, 0],
  ] as const) {
    s.world.now += seconds * 1000;
    s.device.noteTiming(REF, { what, kind });
  }
  s.device.saveSurveyAnswers(REF, { express_approval: 4, prefer_method: 'quadratic', most_wanted: 5 });
  s.device.closeSurvey(REF, 'after-result');
  s.world.now = Date.parse(CLOSE) + 1000;
  return s;
}

test('no record without consent', () => {
  const s = setup();
  s.device.ballotOrder(REF);
  s.world.now = Date.parse(CLOSE) + 1;
  assert.equal(s.device.buildRecord(request()), null);
  assert.equal(s.device.recordRefusal(request()), 'no-consent');
  s.device.setConsent(REF, consent({ ballots: false, survey: false }));
  assert.equal(s.device.buildRecord(request()), null);
  // Agreed to another version of the text.
  s.device.setConsent(REF, consent());
  assert.equal(s.device.recordRefusal(request({ consentVersion: 'approved-2' })), 'no-consent');
  assert.equal(s.device.buildRecord(request({ consentVersion: 'approved-2' })), null);
});

test('no record before the result, by the page or by the clock', () => {
  const s = finished();
  assert.equal(s.device.buildRecord(request({ counted: false })), null);
  s.world.now = Date.parse(CLOSE) - 1;
  assert.equal(s.device.recordRefusal(request()), 'no-result');
  assert.equal(s.device.buildRecord(request()), null);
  assert.equal(s.device.buildRecord(request({ voteCloses: 'not a date' })), null);
  s.world.now = Date.parse(CLOSE);
  assert.ok(s.device.buildRecord(request()));
});

test('no record when the order of the ballots is not known', () => {
  const s = setup();
  s.device.setConsent(REF, consent());
  s.world.now = Date.parse(CLOSE) + 1;
  assert.equal(s.device.recordRefusal(request()), 'no-order');
  assert.equal(s.device.buildRecord(request()), null);
});

test('the record holds what was agreed and nothing else', () => {
  const record = finished().device.buildRecord(request())!;
  assert.deepEqual({ ...record, code: '' }, {
    v: 2, code: '', round: REF.round, consentVersion: 'approved-1', surveyVersion: SURVEY_VERSION, lang: 'fr',
    order: 'quadratic-first',
    ballots: {
      approval: [2, 5], quadratic: { 2: 3, 5: 9 }, time: { approval: 'under-30s', quadratic: '2m-5m' },
      returns: { approval: 0, quadratic: 1 }, edited: { approval: false, quadratic: true }, explainerOpened: true,
    },
    survey: { express_approval: 4, prefer_method: 'quadratic', most_wanted: 5 },
  });

  // Every key at every depth is on this list.
  const allowed = new Set([
    'v', 'code', 'round', 'consentVersion', 'surveyVersion', 'lang', 'order', 'ballots', 'survey',
    'approval', 'quadratic', 'time', 'returns', 'edited', 'explainerOpened', ...allItems(SURVEY_VERSION).map((i) => i.id),
  ]);
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    for (const [key, inner] of Object.entries(value)) {
      assert.ok(allowed.has(key) || /^\d+$/.test(key), `field ${key} must not be in a record`);
      walk(inner);
    }
  };
  walk(record);
  const text = JSON.stringify(record);
  for (const forbidden of ['SECRET', 'RECEIPT', REF.agent, REF.server, '0xme', '17000', String(Date.parse(CLOSE)).slice(0, 6)]) {
    assert.ok(!text.includes(forbidden), `${forbidden} must not be in a record`);
  }
});

test('each choice alone gives only its own part', () => {
  const survey = finished({ ballots: false }).device.buildRecord(request())!;
  assert.ok(!('ballots' in survey) && survey.survey);
  const ballots = finished({ survey: false }).device.buildRecord(request())!;
  assert.ok(!('survey' in ballots) && ballots.ballots);
});

test('a ballot that was not sent is null, and free text never gets in', () => {
  const s = finished();
  s.device.saveSurveyAnswers(REF, { fair_voice: 'My name is Ada', invented: 3, app_easy: 8, app_needs: 7, effort_approval: 9, express_quadratic: 6, trust_unseen: 0 });
  const record = s.device.buildRecord(request({ receipts: [RECEIPTS[0]] }))!;
  assert.equal(record.ballots?.quadratic, null);
  assert.deepEqual(record.survey, { express_approval: 4, effort_approval: 9, prefer_method: 'quadratic', most_wanted: 5, app_needs: 7 });
  assert.deepEqual(cleanAnswers(surveyItems(SURVEY_VERSION, 'after-result'), { fair_voice: 2.5 }), {});
  const wanted = surveyItems(SURVEY_VERSION, 'after-sending').filter((i) => i.type === 'draft');
  assert.deepEqual([3, 'none', 0, 'Peace', '3'].map((v) => cleanAnswers(wanted, { most_wanted: v }).most_wanted), [3, 'none', undefined, undefined, undefined]);
});

test('without consent to share ballots, timing keeps nothing at all', () => {
  const s = setup();
  s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' });
  assert.deepEqual([s.local.size, s.session.size], [0, 0]);
  s.device.setConsent(REF, consent({ ballots: false }));
  const before = JSON.stringify([...s.local]);
  s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' });
  s.device.noteTiming(REF, { what: 'sent' });
  assert.equal(JSON.stringify([...s.local]), before);
  assert.equal(s.session.size, 0);
});

test('exact times stay in session storage and are dropped after sending', () => {
  const s = setup();
  s.device.setConsent(REF, consent({ decidedAt: 1 }));
  s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' });
  assert.equal(s.session.size, 1);
  s.world.now += 20_000;
  s.device.noteTiming(REF, { what: 'review-shown' });
  s.world.now += 600_000; // time on the review page is not time on the ballot
  s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' }); // back to change something
  s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' }); // shown again by a redraw
  s.world.now += 20_000;
  s.device.noteTiming(REF, { what: 'sent' });
  assert.equal(s.session.size, 0);
  const kept = JSON.parse([...s.local.values()][0]);
  assert.deepEqual(kept.measured, { time: { approval: '30s-2m' }, returns: { approval: 1 }, edited: { approval: false }, explainerOpened: false, left: { approval: true }, done: true });
  s.device.noteTiming(REF, { what: 'review-shown' });
  s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' });
  assert.equal(JSON.parse([...s.local.values()][0]).measured.returns.approval, 1);
});

test('taps are not counted; going back from the review step is, and a change of mind is yes or no', () => {
  const s = setup();
  s.device.setConsent(REF, consent());
  const go = (...events: [TimingEvent['what'], BallotKind?][]) => events.forEach(([what, kind]) => s.device.noteTiming(REF, { what, kind }));
  const measured = () => JSON.parse([...s.local.values()][0]).measured;
  go(['ballot-shown', 'approval'], ['choice-changed', 'approval'], ['choice-changed', 'approval'], ['ballot-done', 'approval']);
  go(['ballot-shown', 'quadratic'], ['choice-changed', 'quadratic'], ['choice-changed', 'quadratic'], ['ballot-done', 'quadratic']);
  assert.deepEqual([measured().returns, measured().edited], [{ approval: 0, quadratic: 0 }, { approval: false, quadratic: false }]);
  // Back from the second ballot to the one before, without the review step: no return, and still a change after seeing both.
  go(['ballot-shown', 'approval'], ['choice-changed', 'approval'], ['ballot-done', 'approval'], ['ballot-shown', 'quadratic'], ['ballot-done', 'quadratic']);
  assert.deepEqual([measured().returns, measured().edited], [{ approval: 0, quadratic: 0 }, { approval: true, quadratic: false }]);
  go(['review-shown'], ['ballot-shown', 'quadratic'], ['ballot-done', 'quadratic'], ['review-shown'], ['ballot-shown', 'quadratic'], ['ballot-done', 'quadratic'], ['review-shown'], ['sent']);
  assert.deepEqual([measured().returns, measured().edited], [{ approval: 0, quadratic: 2 }, { approval: true, quadratic: false }]);
});

test('the record waits for the questions after the result, unless no survey is shared', () => {
  const s = setup();
  s.device.ballotOrder(REF);
  s.device.setConsent(REF, consent());
  s.world.now = Date.parse(CLOSE) + 1;
  assert.equal(s.device.recordRefusal(request()), 'questions-open');
  assert.equal(s.device.buildRecord(request()), null);
  s.device.closeSurvey(REF, 'after-sending');
  assert.equal(s.device.recordRefusal(request()), 'questions-open');
  s.device.closeSurvey(REF, 'after-result'); // skipped
  assert.ok(s.device.buildRecord(request()));
  s.device.setConsent(REF, consent({ survey: false }));
  assert.equal(s.device.surveyClosed(REF, 'after-result'), false);
  assert.ok(s.device.buildRecord(request()));
});

test('withdrawing a choice deletes what was kept for it', () => {
  const s = finished();
  s.device.setConsent(REF, consent({ ballots: false, survey: false }));
  assert.deepEqual(s.device.surveyAnswers(REF), {});
  assert.ok(!('measured' in JSON.parse([...s.local.values()][0])));
});

test('the order is drawn once, per person, round and layer', () => {
  const s = setup();
  const order = s.device.ballotOrder(REF);
  for (let i = 0; i < 20; i++) assert.equal(s.device.ballotOrder(REF), order);
  s.device.ballotOrder({ ...REF, round: '0xother' });
  s.world.person = '0xyou';
  s.device.ballotOrder(REF);
  assert.equal(s.local.size, 3);
  const seen = new Set(Array.from({ length: 40 }, (_, i) => s.device.ballotOrder({ ...REF, round: `0x${i}` })));
  assert.equal(seen.size, 2);
});

test('buckets and codes', () => {
  assert.deepEqual([0, 29_999, 30_000, 119_999, 120_000, 299_999, 300_000].map(durationBucket),
    ['under-30s', 'under-30s', '30s-2m', '30s-2m', '2m-5m', '2m-5m', 'over-5m']);
  // A byte past the last whole run of the alphabet is thrown away, not folded in.
  const bytes = [255, 0, 21, 22, 241, 242, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const code = makeCode((n) => Uint8Array.from(bytes.splice(0, n)));
  assert.equal(code, [0, 21, 0, 21, 1, 2, 3, 4].map((i) => CODE_ALPHABET[i]).join(''));
  assert.equal(readCode(showCode(code).toLowerCase()), code);
  assert.equal(readCode('ABCD'), null);
});

test('the text survives a round trip, and a damaged one is refused', () => {
  const record = finished().device.buildRecord(request())!;
  const text = recordAsText(record);
  assert.match(text, /^GLOKI-RECORD\.2\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
  assert.deepEqual(parseRecordText(text), { ok: true, record });
  assert.deepEqual(parseRecordText(`  ${text.slice(0, 70)}\n${text.slice(70)} `), { ok: true, record });
  const at = 40;
  const swapped = text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1);
  assert.deepEqual(parseRecordText(swapped), { ok: false, reason: 'damaged' });
  assert.deepEqual(parseRecordText(text.slice(0, -20)), { ok: false, reason: 'damaged' });
  assert.deepEqual(parseRecordText('hello'), { ok: false, reason: 'other' });
  assert.deepEqual(parseRecordText(text.replace('.2.', '.1.')), { ok: false, reason: 'version' });
  assert.throws(() => recordAsText({ ...record, name: 'Ada' } as unknown as ResearchRecord));
});

test('a value with any extra field is not a record', () => {
  const record = finished().device.buildRecord(request())!;
  assert.ok(checkRecord(record));
  assert.equal(checkRecord({ ...record, agent: '0x1' }), null);
  assert.equal(checkRecord({ ...record, ballots: { ...record.ballots, salt: '1' } }), null);
  assert.equal(checkRecord({ ...record, survey: { comment: 'hello' } }), null);
  assert.equal(checkRecord({ ...record, lang: 'fr-CH' }), null);
});

test('the code is made once and the readable lines show every field', () => {
  const s = finished();
  const record = s.device.buildRecord(request())!;
  assert.equal(s.device.buildRecord(request())!.code, record.code);
  const lines = recordLines(record, { 2: 'A global minimum' });
  const ids = lines.map((l) => l.id);
  for (const key of Object.keys(record)) assert.ok(ids.some((id) => id === key || id.startsWith(`${key}.`)), `no line for ${key}`);
  for (const key of Object.keys(record.ballots!)) assert.ok(ids.some((id) => id.startsWith(`ballots.${key}`)), `no line for ballots.${key}`);
  for (const key of Object.keys(record.survey!)) assert.ok(ids.includes(`survey.${key}`), `no line for ${key}`);
  assert.deepEqual(lines.find((l) => l.id === 'ballots.approval')?.values, [{ raw: 'A global minimum' }, { raw: '#5' }]);
});

test('after hand-over nothing changes any more', () => {
  const s = finished();
  const record = s.device.buildRecord(request())!;
  s.device.markHandedOver(REF, record);
  assert.equal(s.device.setConsent(REF, consent({ ballots: false })), false);
  assert.equal(s.device.saveSurveyAnswers(REF, { app_easy: 1 }), false);
  assert.deepEqual(s.device.buildRecord(request({ lang: 'en', receipts: [] })), record);
  assert.deepEqual(s.device.handedOver(REF), record);
});

test('forgetting wipes everything of the round and nothing of another', () => {
  const s = finished();
  s.device.ballotOrder({ ...REF, round: '0xother' });
  s.device.buildRecord(request());
  s.device.forgetResearch(REF);
  assert.deepEqual([...s.local.keys()], ['gloki.pilot.research.v2.real.0xme.0xother']);
  assert.equal(s.session.size, 0);
});

test('the real layer keeps nothing for an empty, draft or unknown consent version', () => {
  for (const version of ['', 'draft-2', 'someone-elses-9']) {
    const s = setup();
    assert.equal(s.device.setConsent(REF, consent({ version })), false);
    assert.equal(s.device.saveSurveyAnswers(REF, { app_easy: 4 }), false);
    s.device.noteTiming(REF, { what: 'ballot-shown', kind: 'approval' });
    assert.deepEqual([s.local.size, s.session.size], [0, 0]);
  }
  const s = finished();
  assert.equal(s.device.recordRefusal(request({ enabled: false })), 'off');
  assert.equal(s.device.buildRecord(request({ enabled: false })), null);
});

test('the demo works with the draft text', () => {
  const s = setup({ demo: true, approved: [] });
  s.device.ballotOrder(REF);
  assert.equal(s.device.setConsent(REF, consent({ version: 'draft-2', survey: false })), true);
  assert.ok(s.device.buildRecord(request({ consentVersion: 'draft-2' })));
  assert.equal(s.device.buildRecord(request({ consentVersion: 'draft-2', counted: false })), null);
});
