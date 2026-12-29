// Pledges on a result: what counts, when an update is due, what the forms write (npm run test:pathway).
// Days are read on this device; the last test runs the file again in other time zones.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  PLEDGE, PLEDGE_CHANGE, PLEDGE_MAX, PLEDGE_UPDATE, WHOLE_RESULT,
  addMonths, dayOf, dayWords, isDay, isPledgeCategory, isStanding, issueCommentsOf, byMembership, myNextDue, newChange, newPledge, newUpdate,
  onePerWriterFirst, pledgesInOrder, pledgesOf, reportedCounts, withoutPledges,
  type ChangeForm, type IssueComment, type Pledge, type PledgeForm, type UpdateForm,
} from './pledges.ts';

const KOFI = '0xAbCdEf0123456789abcdef0123456789ABCDEF01';
const AMINA = '0x1111111111111111111111111111111111111aBc'; // the starter
const SOMEONE = '0x2222222222222222222222222222222222222222';
const MOVERS = [AMINA];

/** Midday on a day, on this device. */
const on = (day: string, minutes = 0): number => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12, minutes).getTime();
};

let nextId = 0;
const comment = (category: string, author: string, day: string, value: unknown, parentId: string | null = null, minutes = 0): IssueComment => ({
  id: String(++nextId), author, at: on(day, minutes), parentId, category, deleted: false,
  text: typeof value === 'string' ? value : JSON.stringify(value),
});
const PLAIN = { v: 1, part: 0, text: 'Train two committees', by: '2028-06-30', every: '3m', show: 'full' };
const pledge = (over: object = {}, day = '2027-01-10', author = KOFI) => comment(PLEDGE, author, day, { ...PLAIN, ...over });
const update = (p: IssueComment, day: string, over: object = {}, author = KOFI, minutes = 0) =>
  comment(PLEDGE_UPDATE, author, day, { v: 1, status: 'underway', text: 'Going on', ...over }, p.id, minutes);
const change = (p: IssueComment, day: string, over: object, author = KOFI) => comment(PLEDGE_CHANGE, author, day, { v: 1, ...over }, p.id);

const read = (comments: IssueComment[], today = '2027-02-01', movers = MOVERS): Pledge[] => pledgesOf(comments, { movers, now: on(today) });
const one = (comments: IssueComment[], today?: string, movers?: string[]): Pledge => {
  const all = read(comments, today, movers);
  assert.equal(all.length, 1);
  return all[0];
};

test('comments: an object by id and an array read the same; other answers are null, junk rows left out', () => {
  const rows = [
    { id: '1', author: KOFI, text: 'A cause', parentId: '', timestamp: 1000, category: '', deleted: false },
    { id: '2', author: AMINA, text: 'left', parentId: '1', timestamp: 2000, category: 'pledge', deleted: true },
  ];
  const want: IssueComment[] = [
    { id: '1', author: KOFI, text: 'A cause', parentId: null, at: 1000, category: '', deleted: false },
    { id: '2', author: AMINA, text: '', parentId: '1', at: 2000, category: 'pledge', deleted: true },
  ];
  assert.deepEqual(issueCommentsOf({ 1: rows[0], 2: rows[1] }), want);
  assert.deepEqual(issueCommentsOf(rows), want);
  assert.deepEqual(issueCommentsOf([{ id: 'd', author: KOFI, text: 'x', parentId: null, timestamp: 5 }])?.[0].category, '');
  for (const raw of [null, undefined, 'words', 7, { error: 'no such contract' }]) assert.equal(issueCommentsOf(raw), null);
  assert.deepEqual(issueCommentsOf([null, 'x', 3, [], {}, { id: '', author: KOFI, timestamp: 1 }, { id: '3', timestamp: 1 },
    { id: '4', author: KOFI, timestamp: 'soon' }, { id: '5', author: KOFI, timestamp: NaN }]), []);
  assert.deepEqual(issueCommentsOf({}), []);
});

test('categories, and a list without pledges', () => {
  for (const yes of ['pledge', 'pledge-update', 'pledge-change', 'pledge-later']) assert.equal(isPledgeCategory(yes), true);
  for (const no of ['', 'pledges', 'evidence', 'ready', null, undefined, 1]) assert.equal(isPledgeCategory(no), false);
  const list = [{ id: 'a' }, { id: 'p', category: 'pledge' }, { id: 'r', parentId: 'p' }, { id: 'rr', parentId: 'r' }, { id: 'b', parentId: 'a' },
    { id: 'x', parentId: 'y' }, { id: 'y', parentId: 'x' }]; // x and y: a loop, left alone
  assert.deepEqual(withoutPledges(list).map((c) => c.id), ['a', 'b', 'x', 'y']);
});

test('a pledge reads back as written', () => {
  const p = one([pledge({ part: 2, scope: '2 of 14', cond: 'the grant comes', every: 'once', show: 'first' })]);
  assert.deepEqual(p, {
    id: p.id, author: KOFI, part: 2, text: 'Train two committees', scope: '2 of 14', cond: 'the grant comes', by: '2028-06-30',
    every: 'once', show: 'first', madeDay: '2027-01-10', state: 'open', pausedUntil: null, moves: [], updates: [], ended: null,
    nextDue: '2028-06-30', quiet: null,
  });
});

test('a pledge this app would not have written is ignored', () => {
  const bad: unknown[] = [
    '', 'not json', 'null', '[]', '7', `${JSON.stringify(PLAIN)}${' '.repeat(4000)}`,
    ...[{ v: 2 }, { v: '1' }, { v: undefined }, { part: 1.5 }, { part: -2 }, { part: 100 }, { part: '0' }, { part: null }, { text: '  ' },
      { text: 5 }, { scope: 5 }, { cond: { a: 1 } }, { by: '2027-02-29' }, { by: '2027-13-01' }, { by: '30/04/2027' }, { by: 20270430 }, { by: undefined },
      { every: '2m' }, { every: undefined }, { show: 'nobody' }, { show: undefined }, { every: 'constructor' }].map((over) => ({ ...PLAIN, ...over })),
  ];
  for (const value of bad) assert.deepEqual(read([comment(PLEDGE, KOFI, '2027-01-10', value)]), [], JSON.stringify(value));
  // A reply is no pledge, and a pledge's words elsewhere are none either.
  assert.deepEqual(read([comment(PLEDGE, KOFI, '2027-01-10', PLAIN, '1')]), []);
  assert.deepEqual(read([comment('', KOFI, '2027-01-10', PLAIN), comment('pledge-later', KOFI, '2027-01-10', PLAIN)]), []);
  assert.equal(one([pledge({ part: WHOLE_RESULT })]).part, -1);
  assert.equal(one([pledge({ part: 99 })]).part, 99);
});

test('an update or a change this app would not have written is ignored', () => {
  const p = pledge();
  const now = one([p,
    update(p, '2027-01-11', { v: 2 }), update(p, '2027-01-11', { status: 'fine' }), update(p, '2027-01-11', { text: '' }), update(p, '2027-01-11', { count: 3 }),
    change(p, '2027-01-12', { kind: 'date' }), change(p, '2027-01-12', { kind: 'date', to: '2027-02-30' }), change(p, '2027-01-12', { kind: 'stop' }),
    change(p, '2027-01-12', { kind: 'pause', to: 'May' }), change(p, '2027-01-12', { kind: 'end', why: 4 }),
    comment(PLEDGE_UPDATE, KOFI, '2027-01-13', '{', p.id), comment('', KOFI, '2027-01-13', { v: 1, status: 'done', text: 'x' }, p.id)]);
  assert.deepEqual([now.updates, now.moves, now.state], [[], [], 'open']);
});

test('over-long words are cut at the limit, never inside an emoji', () => {
  const p = pledge({ text: '🌍'.repeat(300), scope: 's'.repeat(200) });
  const got = one([p, update(p, '2027-01-11', { count: '🌍'.repeat(81) })]);
  assert.equal(got.text, '🌍'.repeat(PLEDGE_MAX.text));
  assert.equal(got.scope.length, PLEDGE_MAX.scope);
  assert.equal(got.updates[0].count, '🌍'.repeat(PLEDGE_MAX.count));
});

test('an update keeps its words and loses a link that may not be opened', () => {
  const p = pledge();
  for (const link of ['javascript:alert(1)', 'data:text/html,x', 'example.org', 5, `https://example.org/${'a'.repeat(500)}`]) {
    const [u] = one([p, update(p, '2027-01-11', { link })]).updates;
    assert.deepEqual([u.text, u.link], ['Going on', '']);
  }
  assert.equal(one([p, update(p, '2027-01-11', { link: 'https://example.org/a' })]).updates[0].link, 'https://example.org/a');
});

test('who may write what: the pledger, or a mover who says they logged it', () => {
  const p = pledge();
  const got = one([p,
    update(p, '2027-01-11', { text: 'stranger' }, SOMEONE), update(p, '2027-01-11', { text: 'stranger logs', logged: true }, SOMEONE),
    update(p, '2027-01-12', { text: 'mover without logged' }, AMINA), update(p, '2027-01-12', { text: 'logged as a word', logged: 'yes' }, AMINA),
    change(p, '2027-01-13', { kind: 'end', why: 'not theirs to end' }, AMINA), change(p, '2027-01-13', { kind: 'date', to: '2029-01-01' }, SOMEONE),
    update(p, '2027-01-14', { text: 'at the meeting', logged: true }, AMINA.toUpperCase().replace('0X', '0x')),
    update(p, '2027-01-15', { text: 'my own', logged: true }, KOFI.toLowerCase())]);
  assert.deepEqual(got.updates.map((u) => [u.text, u.logged]), [['my own', false], ['at the meeting', true]]);
  assert.deepEqual([got.state, got.by, got.moves], ['open', '2028-06-30', []]);
});

test('a mover who is the pledger is not shown as logging for themselves', () => {
  const p = pledge({}, '2027-01-10', AMINA);
  assert.equal(one([p, update(p, '2027-01-11', { logged: true }, AMINA.toLowerCase())]).updates[0].logged, false);
});

test('done closes it, a later status opens it again; after the end nothing counts', () => {
  const p = pledge();
  const done = update(p, '2027-01-11', { status: 'done' });
  const closed = one([p, done], '2029-01-01');
  assert.deepEqual([closed.state, closed.nextDue, closed.quiet, isStanding(closed)], ['done', null, null, false]);
  assert.equal(one([p, done, update(p, '2027-01-12')]).state, 'open');

  const ended = one([p, change(p, '2027-01-20', { kind: 'end', why: 'I moved away' }), update(p, '2027-01-21', { status: 'done' }),
    change(p, '2027-01-22', { kind: 'end', why: 'another reason' }), change(p, '2027-01-22', { kind: 'date', to: '2030-01-01' })], '2029-01-01');
  assert.deepEqual([ended.state, ended.ended, ended.updates, ended.moves, ended.nextDue, ended.quiet],
    ['ended', { day: '2027-01-20', why: 'I moved away' }, [], [], null, null]);
});

test('a logged "done" is a report: the pledge stays open, with updates due, until the pledger says so', () => {
  const p = pledge();
  const logged = update(p, '2027-01-20', { status: 'done', logged: true }, AMINA);
  const reported = one([p, logged]);
  assert.deepEqual([reported.state, isStanding(reported), reported.nextDue, reported.updates[0].logged], ['open', true, '2027-04-20', true]);
  assert.deepEqual(one([p, logged], '2027-04-21').quiet, { kind: 'since', day: '2027-01-20' });
  assert.equal(one([p, logged, update(p, '2027-01-25', { status: 'done' })]).state, 'done');
  assert.equal(one([p, logged, update(p, '2027-01-25')]).state, 'open');
  // Nor does a logged update undo the pledger's own "done".
  assert.equal(one([p, update(p, '2027-01-15', { status: 'done' }), logged]).state, 'done');
  assert.equal(one([p, update(p, '2027-01-15', { status: 'done' }), update(p, '2027-01-16', { logged: true }, AMINA)]).state, 'done');
  // One update, when done: a month from the report, never before its own date.
  const once = pledge({ every: 'once', by: '2027-02-01' });
  assert.equal(one([once, update(once, '2027-02-03', { status: 'done', logged: true }, AMINA)], '2027-02-04').nextDue, '2027-03-03');
  const early = pledge({ every: 'once', by: '2027-06-01' });
  assert.equal(one([early, update(early, '2027-01-20', { status: 'done', logged: true }, AMINA)]).nextDue, '2027-06-01');
});

test('one pledge per writer first, and pledges from outside the member list apart', () => {
  const many = [1, 2, 3].map((n) => pledge({ text: `s${n}` }, `2027-01-1${n}`, SOMEONE));
  const all = read([...many, pledge({ text: 'kofi' }, '2027-01-05'), pledge({ text: 'amina' }, '2027-01-04', AMINA), pledge({ text: 'kofi 2' }, '2027-01-03')]);
  const words = (list: Pledge[]) => list.map((p) => p.text);
  assert.deepEqual(words(onePerWriterFirst(pledgesInOrder(all, ''), '')), ['s3', 'kofi', 'amina', 's2', 's1', 'kofi 2']);
  assert.deepEqual(words(onePerWriterFirst(pledgesInOrder(all, KOFI), KOFI.toLowerCase())), ['kofi', 'kofi 2', 's3', 'amina', 's2', 's1']);
  const split = byMembership(all, [KOFI.toLowerCase(), AMINA]);
  assert.deepEqual([split.pledges.length, words(split.outside)], [3, ['s1', 's2', 's3']]);
  for (const unknown of [null, []]) assert.deepEqual([byMembership(all, unknown).pledges.length, byMembership(all, unknown).outside], [6, []]);
});

test('replies count in the order they were written; equal times keep the contract order', () => {
  const p = pledge();
  const first = update(p, '2027-01-11', { text: 'first' });
  const second = update(p, '2027-01-11', { text: 'second', status: 'done' });
  assert.deepEqual(one([p, first, second]).updates.map((u) => u.text), ['second', 'first']);
  assert.equal(one([p, first, second]).state, 'done');
  const later = update(p, '2027-01-12', { text: 'later' });
  assert.deepEqual(one([later, p, first]).updates.map((u) => u.text), ['later', 'first']);
});

test('a deleted pledge takes its replies with it; a deleted reply is ignored', () => {
  const p = pledge();
  const u = update(p, '2027-01-11');
  assert.deepEqual(read([{ ...p, deleted: true, text: '' }, u]), []);
  assert.deepEqual(one([p, { ...u, deleted: true, text: '' }]).updates, []);
});

test('due and quiet, by how often: before, on and after the due day', () => {
  for (const [every, due] of [['1m', '2027-02-10'], ['3m', '2027-04-10'], ['6m', '2027-07-10']] as const) {
    const p = pledge({ every });
    const [y, m] = due.split('-');
    assert.deepEqual([one([p], `${y}-${m}-09`).nextDue, one([p], `${y}-${m}-09`).quiet], [due, null]);
    assert.equal(one([p], due).quiet, null); // the due day is not late
    assert.deepEqual(one([p], `${y}-${m}-11`).quiet, { kind: 'never', day: due });
  }
  const p = pledge({ every: '1m' });
  const u = update(p, '2027-02-05');
  assert.equal(one([p, u], '2027-03-05').quiet, null);
  assert.deepEqual([one([p, u], '2027-03-06').nextDue, one([p, u], '2027-03-06').quiet], ['2027-03-05', { kind: 'since', day: '2027-02-05' }]);
});

test('once: due on its date, and no more once an update came on or after it', () => {
  const p = pledge({ every: 'once', by: '2027-05-01' });
  assert.deepEqual(one([p], '2027-05-02').quiet, { kind: 'never', day: '2027-05-01' });
  assert.equal(one([p, update(p, '2027-04-30')], '2027-05-01').nextDue, '2027-05-01');
  assert.deepEqual(one([p, update(p, '2027-04-30')], '2027-05-02').quiet, { kind: 'since', day: '2027-04-30' });
  for (const day of ['2027-05-01', '2027-05-09']) {
    const got = one([p, update(p, day)], '2028-01-01');
    assert.deepEqual([got.state, got.nextDue, got.quiet], ['open', null, null]);
  }
});

test('its date between two periodic days is a due day; after it the rhythm goes on', () => {
  const p = pledge({ every: '3m', by: '2027-02-20' });
  assert.equal(one([p]).nextDue, '2027-02-20');
  assert.equal(one([p, update(p, '2027-02-20')], '2027-03-01').nextDue, '2027-05-20');
  assert.equal(one([p, update(p, '2027-02-01')], '2027-02-02').nextDue, '2027-02-20');
});

test('a pause: before, on and after its day, and an update while it lasts', () => {
  const p = pledge({ every: '1m' });
  const pause = change(p, '2027-01-20', { kind: 'pause', to: '2027-05-01' });
  const before = one([p, pause], '2027-04-30');
  assert.deepEqual([before.state, before.pausedUntil, before.nextDue, before.quiet, isStanding(before)], ['paused', '2027-05-01', '2027-05-01', null, true]);
  const onDay = one([p, pause], '2027-05-01');
  assert.deepEqual([onDay.state, onDay.pausedUntil, onDay.nextDue, onDay.quiet], ['open', null, '2027-05-01', null]);
  const after = one([p, pause], '2027-05-02');
  assert.deepEqual([after.state, after.nextDue, after.quiet], ['open', '2027-05-01', { kind: 'never', day: '2027-05-01' }]);

  const heard = one([p, pause, update(p, '2027-02-10')], '2027-02-11');
  assert.deepEqual([heard.state, heard.nextDue], ['open', '2027-03-10']);
  assert.equal(one([p, pause, change(p, '2027-02-01', { kind: 'pause', to: '2027-03-01' })], '2027-02-11').pausedUntil, '2027-03-01');
  assert.equal(one([p, pause, change(p, '2027-02-01', { kind: 'date', to: '2029-01-01' })], '2027-02-11').state, 'open');
});

test('an update logged for the pledger leaves their pause; from its day on it counts as ever', () => {
  const p = pledge({ every: '1m' });
  const pause = change(p, '2027-01-20', { kind: 'pause', to: '2027-05-01' });
  const log = (day: string, over: object = {}) => update(p, day, { logged: true, ...over }, AMINA);
  const during = one([p, pause, log('2027-02-01')], '2027-03-02');
  assert.deepEqual([during.state, during.pausedUntil, during.nextDue, during.quiet, during.updates.length], ['paused', '2027-05-01', '2027-05-01', null, 1]);
  assert.equal(one([p, pause, log('2027-02-01', { status: 'done' })], '2027-03-02').state, 'paused');
  const over = one([p, pause, log('2027-02-01')], '2027-05-02');
  assert.deepEqual([over.state, over.quiet], ['open', { kind: 'since', day: '2027-02-01' }]);
  // Logged once the pause is over: the clock starts again from it.
  for (const day of ['2027-05-01', '2027-05-10']) {
    const later = one([p, pause, log(day)], '2027-05-20');
    assert.deepEqual([later.state, later.nextDue, later.quiet], ['open', day.replace('-05-', '-06-'), null]);
  }
  // The pledger's own update still ends it, and nobody else's does or shows.
  assert.equal(one([p, pause, log('2027-02-01'), update(p, '2027-02-02')], '2027-02-03').state, 'open');
  const forged = one([p, pause, update(p, '2027-02-01', { logged: true }, SOMEONE), change(p, '2027-02-01', { kind: 'end' }, SOMEONE)], '2027-02-03');
  assert.deepEqual([forged.state, forged.updates], ['paused', []]);
});

test('moving the date restarts the clock and keeps the old date', () => {
  const p = pledge({ every: '1m' });
  const got = one([p, change(p, '2027-02-05', { kind: 'date', to: '2028-09-30', why: 'The grant is late' }), change(p, '2027-02-06', { kind: 'date', to: '2028-09-30' }),
    change(p, '2027-02-07', { kind: 'date', to: '2028-12-31' })], '2027-02-20');
  assert.deepEqual(got.moves, [
    { from: '2028-06-30', to: '2028-09-30', day: '2027-02-05', why: 'The grant is late' },
    { from: '2028-09-30', to: '2028-12-31', day: '2027-02-07', why: '' },
  ]);
  assert.deepEqual([got.by, got.nextDue, got.quiet], ['2028-12-31', '2027-03-07', null]);
});

test('days: real ones only, and a month on from the 31st is the last day of the next', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2027-08-31', 6), '2028-02-29');
  assert.equal(addMonths('2027-12-15', 1), '2028-01-15');
  assert.equal(addMonths('2027-06-30', 6), '2027-12-30');
  assert.equal(one([pledge({ every: '1m' }, '2027-01-31')]).nextDue, '2027-02-28');
  for (const yes of ['2028-02-29', '2027-12-31']) assert.equal(isDay(yes), true);
  for (const no of ['2100-02-29', '2027-04-31', '2027-00-10', '2027-1-1', '2027-04-30T00:00', '', null, 5]) assert.equal(isDay(no), false);
  assert.equal(dayOf(new Date(2027, 3, 30, 0, 1).getTime()), '2027-04-30');
  assert.equal(dayOf(new Date(2027, 3, 30, 23, 59).getTime()), '2027-04-30');
});

test('a day in words is that day, with the year when it is another', () => {
  assert.equal(dayWords('2027-04-30', 'en', on('2027-01-01')), '30 Apr');
  assert.equal(dayWords('2028-03-03', 'en', on('2027-01-01')), '3 Mar 2028');
  assert.match(dayWords('2027-04-30', 'fr', on('2027-01-01')), /^30 /);
  assert.equal(dayWords('soon', 'en', on('2027-01-01')), '');
});

test('order: the reader\'s own, then standing, done, ended; newest first; quiet ones stay in place', () => {
  const quiet = pledge({ text: 'quiet', every: '1m' }, '2027-01-01', SOMEONE);
  const mine = pledge({ text: 'mine' }, '2027-01-02');
  const done = pledge({ text: 'done' }, '2027-01-05', AMINA);
  const ended = pledge({ text: 'ended' }, '2027-01-06', AMINA);
  const fresh = pledge({ text: 'fresh' }, '2027-01-04', AMINA);
  const all = read([quiet, mine, done, ended, fresh, update(done, '2027-01-07', { status: 'done' }, AMINA), change(ended, '2027-01-07', { kind: 'end' }, AMINA)], '2027-03-01');
  assert.deepEqual(all.map((p) => p.text), ['quiet', 'mine', 'fresh', 'done', 'ended']);
  assert.ok(all[0].quiet);
  assert.deepEqual(pledgesInOrder(all, KOFI.toLowerCase()).map((p) => p.text), ['mine', 'fresh', 'quiet', 'done', 'ended']);
  assert.deepEqual(pledgesInOrder(all, '').map((p) => p.text), ['fresh', 'mine', 'quiet', 'done', 'ended']);
});

test('the reader\'s next due day: the soonest of their standing pledges', () => {
  const a = pledge({ every: '6m' });
  const b = pledge({ every: '1m' });
  const other = pledge({ every: 'once', by: '2027-01-12' }, '2027-01-10', SOMEONE);
  assert.equal(myNextDue(read([a, b, other]), KOFI.toLowerCase()), '2027-02-10');
  assert.equal(myNextDue(read([a, b, other, update(b, '2027-01-11', { status: 'done' })]), KOFI), '2027-07-10');
  assert.equal(myNextDue(read([a, b, other]), AMINA), null);
  assert.equal(myNextDue(read([a]), ''), null);
});

test('reported counts: newest first over all pledges, with who gave them', () => {
  const a = pledge();
  const b = pledge({}, '2027-01-10', SOMEONE);
  const counts = reportedCounts(read([a, b, update(a, '2027-01-11', { count: '1 of 2' }), update(b, '2027-01-13', { count: '3', logged: true }, AMINA), update(a, '2027-01-14'),
    update(a, '2027-01-15', { count: '2 of 2', status: 'done' })]));
  assert.deepEqual(counts.map((c) => [c.day, c.count, c.pledge.author, c.by, c.logged]),
    [['2027-01-15', '2 of 2', KOFI, KOFI, false], ['2027-01-13', '3', SOMEONE, AMINA, true], ['2027-01-11', '1 of 2', KOFI, KOFI, false]]);
});

const FORM: PledgeForm = { part: 1, text: '  Train two committees ', scope: ' 2 of 14 ', cond: '', by: '2027-06-30', every: '3m', show: 'first' };
const TODAY = '2027-01-10';

test('newPledge: refuses what is missing, too long or past; what it writes reads back', () => {
  const made = newPledge(FORM, TODAY);
  assert.ok(made.ok);
  const p = one([comment(PLEDGE, KOFI, TODAY, made.value)]);
  assert.deepEqual([p.part, p.text, p.scope, p.cond, p.by, p.every, p.show], [1, 'Train two committees', '2 of 14', '', '2027-06-30', '3m', 'first']);
  const why = (over: Partial<PledgeForm>) => newPledge({ ...FORM, ...over }, TODAY);
  assert.deepEqual(why({ part: null, text: ' ', by: '' }), { ok: false, why: { part: 'missing', text: 'missing', by: 'missing' } });
  assert.deepEqual(why({ text: 'a'.repeat(281), scope: 'a'.repeat(121), cond: 'a'.repeat(161) }), { ok: false, why: { text: 'long', scope: 'long', cond: 'long' } });
  assert.deepEqual(why({ by: TODAY }), { ok: false, why: { by: 'past' } });
  assert.equal(why({ by: '2027-01-11' }).ok, true);
  assert.equal(why({ part: WHOLE_RESULT }).ok, true);
  // The longest words anyone can type still read back.
  const full = newPledge({ ...FORM, text: '\u0001'.repeat(280), scope: '\u0001'.repeat(120), cond: '\u0001'.repeat(160) }, TODAY);
  assert.ok(full.ok);
  assert.equal(read([comment(PLEDGE, KOFI, TODAY, full.value)]).length, 1);
});

const UPDATE: UpdateForm = { status: 'stuck', text: 'Waiting for the grant', count: '1 of 2', link: ' https://example.org/a b ' };

test('newUpdate: refuses what is missing, too long or no link; what it writes reads back', () => {
  const p = pledge();
  const mine = newUpdate(UPDATE, false);
  const logged = newUpdate({ ...UPDATE, count: '', link: '' }, true);
  assert.ok(mine.ok && logged.ok);
  const got = one([p, comment(PLEDGE_UPDATE, KOFI, '2027-01-11', mine.value, p.id), comment(PLEDGE_UPDATE, AMINA, '2027-01-12', logged.value, p.id)]);
  assert.deepEqual(got.updates.map((u) => [u.status, u.text, u.count, u.link, u.logged]),
    [['stuck', 'Waiting for the grant', '', '', true], ['stuck', 'Waiting for the grant', '1 of 2', 'https://example.org/a%20b', false]]);
  const why = (over: Partial<UpdateForm>) => newUpdate({ ...UPDATE, ...over }, false);
  assert.deepEqual(why({ status: null, text: '' }), { ok: false, why: { status: 'missing', text: 'missing' } });
  assert.deepEqual(why({ text: 'a'.repeat(281), count: 'a'.repeat(81), link: `https://example.org/${'a'.repeat(500)}` }), { ok: false, why: { text: 'long', count: 'long', link: 'long' } });
  for (const link of ['example.org', 'javascript:alert(1)']) assert.deepEqual(why({ link }), { ok: false, why: { link: 'link' } });
});

test('newChange: refuses a missing, past or same day and long words; what it writes reads back', () => {
  const c = pledge();
  const p = one([c]);
  const FORM_DATE: ChangeForm = { kind: 'date', to: '2028-09-30', why: ' The grant is late ' };
  const send = (form: ChangeForm) => {
    const made = newChange(form, p, TODAY);
    assert.ok(made.ok);
    return one([c, comment(PLEDGE_CHANGE, KOFI, '2027-01-11', made.value, c.id)], '2027-01-12');
  };
  assert.deepEqual(send(FORM_DATE).moves, [{ from: '2028-06-30', to: '2028-09-30', day: '2027-01-11', why: 'The grant is late' }]);
  assert.equal(send({ kind: 'pause', to: '2027-05-01', why: '' }).pausedUntil, '2027-05-01');
  assert.deepEqual(send({ kind: 'end', to: '', why: 'Moved away' }).ended, { day: '2027-01-11', why: 'Moved away' });
  const why = (over: Partial<ChangeForm>, of = p) => newChange({ ...FORM_DATE, ...over }, of, TODAY);
  assert.deepEqual(why({ to: '' }), { ok: false, why: { to: 'missing' } });
  assert.deepEqual(why({ to: TODAY }), { ok: false, why: { to: 'past' } });
  assert.deepEqual(why({ to: '2028-06-30' }), { ok: false, why: { to: 'same' } });
  assert.deepEqual(why({ why: 'a'.repeat(201) }), { ok: false, why: { why: 'long' } });
  assert.equal(why({ kind: 'pause', to: '2028-06-30' }).ok, true);
  assert.deepEqual(why({ kind: 'pause', to: '2027-05-01' }, send({ kind: 'pause', to: '2027-05-01', why: '' })), { ok: false, why: { to: 'same' } });
});

test('the same in other time zones', { skip: !!process.env.PLEDGES_ZONE }, () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // or the run inside would report to this one
  for (const TZ of ['America/Los_Angeles', 'Pacific/Kiritimati', 'Africa/Nairobi']) {
    const run = spawnSync(process.execPath, ['--test', fileURLToPath(import.meta.url)], { env: { ...env, TZ, PLEDGES_ZONE: TZ }, encoding: 'utf8' });
    assert.equal(run.status, 0, `${TZ}\n${run.stdout}`);
    assert.match(run.stdout, /pass [1-9]\d/, TZ);
  }
});

test('how the name shows is never chosen for the person: without it nothing is sent', () => {
  assert.deepEqual(newPledge({ ...FORM, show: null }, '2027-01-10'), { ok: false, why: { show: 'missing' } });
  assert.deepEqual(newPledge({ ...FORM, show: 'nobody' as PledgeForm['show'] }, '2027-01-10'), { ok: false, why: { show: 'missing' } });
});
