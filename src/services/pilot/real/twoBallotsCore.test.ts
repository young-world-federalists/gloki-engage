// The pure rules of the round's two secret polls.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowd } from '../../ballot/crowd.ts';
import { labelFor } from '../rules.ts';
import type { BallotLink, TwoBallotChoices } from '../types.ts';
import {
  choiceProblem, choicesFrom, closingProblem, draftIdsOf, isCounted, isFinal, linkVerdict, mergeChecks, namesTwice, numbersFor, onLedger, pairProblem, parseLink, parseNoted,
  receiptCodeOf, rollProblem, roundResult, SHORTEST_VOTE, sameChoices, sendPlan, statusOf, type PollFacts,
} from './twoBallotsCore.ts';

const link: BallotLink = { v: 1, contract: `0x${'1'.repeat(64)}`, server: 'http://node.test', agent: `0x${'Ab'.repeat(20)}`, deciding: 1, comparison: 2 };
const stored = (over: object = {}) => JSON.stringify({ ...link, ...over });
const labels = [7, 2, 11].map((id) => labelFor({ id, title: `Draft ${id}`, body: 'Text' }));
const ids = [7, 2, 11];

test('a link is read strictly, and its polls are 1 and 2', () => {
  assert.deepEqual(parseLink(stored()), link);
  for (const bad of [stored({ v: 2 }), stored({ contract: '0x12' }), stored({ server: 'ftp://x' }), stored({ agent: 'me' }), stored({ deciding: 2, comparison: 1 }), stored({ comparison: 3 }), 'nonsense', '3', 'null', 7]) {
    assert.equal(parseLink(bad), null, String(bad));
  }
});

test('no link is no ballot, until this device has seen one', () => {
  for (const empty of [undefined, null, '', '  ']) {
    assert.equal(linkVerdict(empty, null, true).status, 'none');
    assert.equal(linkVerdict(empty, link, true).status, 'unusable');
  }
});

test('the first link stays: any other, an unreadable one, or a build without boxes is unusable', () => {
  assert.deepEqual(linkVerdict(stored(), null, true), { status: 'ok', link });
  assert.deepEqual(linkVerdict(stored({ agent: link.agent.toLowerCase(), server: 'http://node.test/' }), link, true).status, 'ok');
  assert.equal(linkVerdict(stored({ contract: `0x${'2'.repeat(64)}` }), link, true).status, 'unusable');
  assert.equal(linkVerdict(stored({ server: 'http://other.test' }), link, true).status, 'unusable');
  assert.equal(linkVerdict('{', null, true).status, 'unusable');
  assert.equal(linkVerdict(stored(), null, false).status, 'unusable');
});

const facts = (over: Partial<PollFacts> = {}): PollFacts => ({
  poll: 1, kind: 'approval', labels, credits: 0, minRoll: 3, closesAt: 1000, opensAt: 1060, openingEndsAt: 90000,
  cast: 0, counted: 0, spoiled: 0, safe: true, subject: 'round', scope: 5n, ownScope: 5n, roll: [1n, 2n, 3n], ...over,
});
const second = (over: Partial<PollFacts> = {}) => facts({ poll: 2, kind: 'quadratic', credits: 100, scope: 6n, ownScope: 6n, ...over });
const expected = { decides: 'approval', credits: 100, round: 'round' } as const;

test('two polls that are the round\'s vote pass, whichever method decides', () => {
  assert.equal(pairProblem(facts(), second(), expected), null);
  assert.equal(pairProblem(facts({ kind: 'quadratic', credits: 100 }), second({ kind: 'approval', credits: 0 }), { ...expected, decides: 'quadratic' }), null);
});

test('polls that are not the round\'s vote are refused, each for its reason', () => {
  const cases: [string, PollFacts, PollFacts, RegExp][] = [
    ['numbers', facts({ poll: 2 }), second({ poll: 1 }), /numbered/],
    ['the other method decides', facts({ kind: 'quadratic' }), second({ kind: 'approval' }), /round's method/],
    ['one method twice', facts(), second({ kind: 'approval' }), /other method/],
    ['other labels', facts(), second({ labels: [labels[1], labels[0], labels[2]] }), /different drafts/],
    ['labels that are not drafts', facts({ labels: ['yes'] }), second({ labels: ['yes'] }), /not drafts/],
    ['another close', facts(), second({ closesAt: 1001 }), /close at different/],
    ['another round to seal to', facts(), second({ opensAt: 1063 }), /opened at different/],
    ['another subject', facts({ subject: 'x' }), second({ subject: 'x' }), /something else/],
    ['another roll', facts(), second({ roll: [1n, 2n, 4n] }), /different rolls/],
    ['a scope not its own', facts(), second({ scope: 9n }), /scope that is not its own/],
    ['an unsafe seal', facts({ safe: false }), second(), /not sealed/],
    ['a short roll', facts({ roll: [1n] }), second({ roll: [1n] }), /smaller/],
    ['other credits', facts(), second({ credits: 99 }), /credits/],
    ['one scope for both', facts(), second({ scope: 5n, ownScope: 5n }), /share one scope/],
  ];
  for (const [what, a, b, why] of cases) assert.match(pairProblem(a, b, expected) ?? 'none', why, what);
});

test('the status follows the clock and both counts', () => {
  const none = facts({ cast: 3 });
  const done = facts({ cast: 3, counted: 2, spoiled: 1 });
  assert.equal(statusOf(done, done, 999), 'open');
  assert.equal(statusOf(none, none, 1000), 'closed');
  assert.equal(statusOf(done, none, 1070), 'closed');
  assert.equal(statusOf(done, done, 1070), 'counted');
  assert.equal(statusOf(done, facts({ cast: 0 }), 1070), 'counted'); // nobody sent the comparison
  assert.equal(isCounted(facts({ cast: 0 }), 1059), false); // not before the round is out
  const partly = facts({ cast: 3, counted: 2 });
  assert.equal(isCounted(partly, 1070), false);
  assert.equal(isCounted(partly, 90000), true); // the time for opening is over
  assert.equal(isFinal(done, partly, 90000), false);
  assert.equal(isFinal(done, done, 1070), true);
});

test('one paper too many on the voter list makes the vote unusable; people left out do not', () => {
  const papers = [1n, 2n, 3n, 4n].map((commitment, i) => ({ agent: `0x${i}`, commitment }));
  const members = papers.map((p) => p.agent);
  const verdict = (roll: bigint[]) => rollProblem(crowd(roll, papers, members));
  assert.equal(verdict([1n, 2n, 3n, 4n]), null);
  assert.equal(verdict([1n, 2n, 3n]), null); // someone joined after voting opened
  assert.equal(crowd([1n, 2n, 3n], papers, members).absent, 1);
  assert.match(verdict([1n, 2n, 3n, 9n]) ?? '', /1 ballot paper /); // a paper of nobody
  assert.match(rollProblem(crowd([1n, 2n], papers, ['0x0'])) ?? '', /1 ballot paper /); // of someone who is no member
  const replaced = [...papers, { agent: '0x0', commitment: 5n }];
  assert.equal(rollProblem(crowd([1n, 2n, 3n], replaced, members)), null); // replaced since: still one person, one ballot
  assert.match(rollProblem(crowd([1n, 5n, 2n], replaced, members)) ?? '', /1 ballot paper /); // two papers of one member
  assert.equal(namesTwice([1n, 5n, 2n], replaced), true);
  assert.equal(namesTwice([1n, 2n, 3n, 9n, 8n], replaced), false); // unknown papers say nothing about whose they are
});

test('one answer for two polls is the worst of them', () => {
  assert.equal(mergeChecks('agree', 'agree'), 'agree');
  assert.equal(mergeChecks('agree', 'unknown'), 'unknown');
  assert.equal(mergeChecks('unreachable', 'agree'), 'unreachable');
  assert.equal(mergeChecks('unreachable', 'differ'), 'differ');
});

const choices: TwoBallotChoices = { approval: [11, 7], quadratic: { 2: 6, 11: 8 } };

test('choices become numbers in ballot order, and come back', () => {
  assert.deepEqual(draftIdsOf(labels), ids);
  assert.equal(draftIdsOf([labels[0], labels[0]]), null);
  assert.equal(draftIdsOf([]), null);
  assert.deepEqual(numbersFor('approval', choices, ids), [1, 0, 1]);
  assert.deepEqual(numbersFor('quadratic', choices, ids), [0, 6, 8]);
  assert.deepEqual(choicesFrom('approval', [1, 0, 1], ids), { approval: [7, 11] });
  assert.deepEqual(choicesFrom('quadratic', [0, 6, 8], ids), { quadratic: { 2: 6, 11: 8 } });
});

test('a ballot that breaks its rules is not made', () => {
  assert.equal(choiceProblem('approval', choices, ids, 0), null);
  assert.equal(choiceProblem('quadratic', choices, ids, 100), null);
  assert.equal(choiceProblem('quadratic', choices, ids, 99), 'over-budget');
  assert.equal(choiceProblem('approval', { ...choices, approval: [3] }, ids, 0), 'unknown-draft');
  assert.equal(choiceProblem('approval', { ...choices, approval: [7, 7] }, ids, 0), 'repeated-draft');
  assert.equal(choiceProblem('quadratic', { ...choices, quadratic: { 3: 1 } }, ids, 100), 'unknown-draft');
  assert.equal(choiceProblem('quadratic', { ...choices, quadratic: { 2: 1.5 } }, ids, 100), 'not-whole');
  assert.equal(choiceProblem('approval', { approval: [], quadratic: {} }, ids, 0), null);
});

test('Send makes one ballot per poll, ever', () => {
  const kept = { choices: [1, 0, 1], sentAt: 0, by: 0, recorded: false };
  assert.equal(sendPlan(null, [1, 0, 1], 100), 'make');
  assert.equal(sendPlan(kept, [1, 0, 1], 100), 'send');
  assert.equal(sendPlan(kept, [1, 1, 1], 100), 'other-choices');
  const sent = { ...kept, sentAt: 200, by: 300 };
  assert.equal(sendPlan(sent, [1, 0, 1], 100), 'sent');
  assert.equal(sendPlan(sent, [0, 0, 0], 299), 'sent'); // a box has it: nothing goes again, whatever is asked
  assert.equal(sendPlan(sent, [1, 0, 1], 301), 'again'); // promised, and not there
  assert.equal(sendPlan(sent, [0, 0, 0], 301), 'other-choices');
  assert.equal(sendPlan({ ...sent, recorded: true }, [0, 0, 0], 301), 'sent');
  assert.equal(sameChoices(sent, [1, 0, 1]), true);
  assert.equal(sameChoices(sent, [0, 0, 0]), false); // sent, but not these choices: Send refuses them
  assert.equal(sameChoices(sent, [1, 0]), false);
});

test('a ballot is missing only when a reading made after it was due does not show it', () => {
  const sent = { choices: [], sentAt: 200, by: 300, recorded: false };
  assert.equal(onLedger(sent, 100, 1000), null); // read before it was sent
  assert.equal(onLedger(sent, 250, 1000), null); // with the boxes, not due yet
  assert.equal(onLedger(sent, 300, 1000), null);
  assert.equal(onLedger(sent, 301, 1000), false);
  assert.equal(onLedger({ ...sent, by: 0 }, 999, 1000), null); // no time named: due by the close
  assert.equal(onLedger({ ...sent, by: 0 }, 1001, 1000), false);
  assert.equal(onLedger({ ...sent, recorded: true }, 250, 1000), true);
});

test('a vote closes when the round says, and not within half an hour', () => {
  const now = 1_800_000_000_000;
  const at = now + SHORTEST_VOTE;
  assert.equal(closingProblem(at, at, now), null);
  assert.equal(closingProblem(at + 60_000, at, now), null);
  assert.equal(closingProblem(at + 60_001, at, now), 'settings-changed');
  assert.equal(closingProblem(at, at + 60_001, now), 'settings-changed');
  assert.equal(closingProblem(at - 1, at, now), 'closes-too-soon');
  assert.equal(closingProblem(now + 1, now, now, 0), null); // a dev build
  assert.equal(closingProblem(now, now, now, 0), 'closes-in-the-past');
  for (const bad of [[NaN, at], [at, NaN]]) assert.equal(closingProblem(bad[0], bad[1], now), 'settings-changed');
});

test('the note beside the first link is read strictly, and the link with it', () => {
  const noted = { decides: 'quadratic', draftIds: [7, 2, 11] };
  assert.deepEqual(parseNoted({ ...link, ...noted }), noted);
  assert.deepEqual(parseLink({ ...link, ...noted }), link);
  for (const bad of [null, 'x', link, { ...noted, decides: 'x' }, { ...noted, draftIds: [] }, { ...noted, draftIds: ['7'] }]) assert.equal(parseNoted(bad), null);
});

test('a receipt code is eight characters, and needs this browser\'s key', () => {
  const commitment = `0x${'cd'.repeat(32)}`;
  const code = receiptCodeOf('aa'.repeat(32), commitment);
  assert.match(code, /^[0-9A-F]{8}$/);
  assert.equal(code, receiptCodeOf('aa'.repeat(32), commitment.toUpperCase().replace('0X', '0x')));
  assert.notEqual(code, receiptCodeOf('bb'.repeat(32), commitment));
  assert.ok(!commitment.toUpperCase().includes(code));
});

test('the result: the deciding poll\'s winner, and no tie settled before the comparison is counted', () => {
  const all = { cast: 3, counted: 3, spoiled: 0 };
  const clear = roundResult('approval', ids, { totals: [1, 3, 2], ...all }, null, 4);
  assert.equal(clear?.winner, 2);
  assert.equal(clear?.comparison, null);
  const tie = { totals: [3, 3, 1], ...all };
  assert.equal(roundResult('approval', ids, tie, null, 4), null);
  const broken = roundResult('approval', ids, tie, { totals: [2, 9, 0], ...all }, 4);
  assert.deepEqual([broken?.winner, broken?.tie.brokenBy, broken?.eligible], [2, 'comparison', 4]);
  const nobody = roundResult('approval', ids, tie, { totals: [0, 0, 0], cast: 0, counted: 0, spoiled: 0 }, 4);
  assert.deepEqual([nobody?.winner, nobody?.tie.brokenBy, nobody?.comparison], [7, 'earlier', null]);
});
