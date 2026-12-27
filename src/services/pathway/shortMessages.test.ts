// Share messages of a short issue (`short` in services/pathway/messages.ts).
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareMessage, type ShareInput, type Translator } from './messages.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';

const EN: Translator = {
  t: (key, en, vars) => interpolate(en ?? key, vars),
  tn: (key, n, forms, vars) => translatePlural({}, 'en', key, n, forms, vars),
};
const LINK = 'https://gloki.example/i#abc';
const base = { title: 'Water points break down.', community: 'Kibera Youth', link: LINK, membersOnly: false, short: true };
const say = (input: ShareInput) => shareMessage(input, EN);

test('telling members: Solutions from the first half on, and the vote has ended', () => {
  for (const stage of ['discussion', 'proposals'] as const) {
    assert.equal(say({ ...base, kind: 'tellMembers', stage }),
      `“Water points break down” in Kibera Youth has moved to Solutions. Add solutions and back the ones you want. ${LINK}`);
  }
  assert.equal(say({ ...base, kind: 'tellMembers', stage: 'mandate' }), `The vote on “Water points break down” in Kibera Youth has ended. See the result. ${LINK}`);
  assert.equal(say({ ...base, membersOnly: true, kind: 'tellMembers', stage: 'mandate' }), `A vote on an issue in Kibera Youth has ended. See the result. ${LINK}`);
  assert.equal(say({ ...base, kind: 'tellMembers', stage: 'problem' }), null);
});

test('reminding a mover: enough people agree and the date has passed', () => {
  const remind = (up: number, next: 'proposals' | 'discussion' | 'mandate' = 'proposals') =>
    say({ ...base, kind: 'remindMover', firstName: 'Amina', next, ready: { why: 'agreed', up }, onlyThem: true });
  assert.equal(remind(3),
    `Hi Amina, “Water points break down” on Gloki looks ready to move to Solutions: 3 members besides the starter say it matters, and the date to agree by has passed. Only you can move it to the next step: ${LINK}`);
  assert.ok(remind(1)!.includes('1 member besides the starter says it matters'));
  assert.equal(remind(3, 'discussion'), remind(3));
  assert.ok(remind(3, 'mandate')!.includes('ready to move to Result:'));
});

test('reminding people at either half of Solutions asks for a solution', () => {
  for (const stage of ['discussion', 'proposals'] as const) {
    assert.equal(say({ ...base, kind: 'remindPeople', stage }), `Add or back a solution for “Water points break down” in Kibera Youth. ${LINK}`);
  }
});

test('a members-only message names no title; no message holds a long dash or "decided"', () => {
  const steps = ['problem', 'discussion', 'proposals', 'vote', 'mandate'] as const;
  for (const membersOnly of [true, false]) {
    for (const stage of steps) {
      const all: ShareInput[] = [
        { ...base, membersOnly, kind: 'tellMembers', stage },
        { ...base, membersOnly, kind: 'remindPeople', stage },
        { ...base, membersOnly, kind: 'remindMover', firstName: 'Amina', next: stage, ready: { why: 'agreed', up: 2 }, onlyThem: false },
      ];
      for (const message of all.map(say)) {
        if (message === null) continue;
        assert.equal(/[\u2013\u2014]|decided|\{\w+\}/.test(message), false, message);
        assert.equal(message.includes('Water points'), !membersOnly, message);
      }
    }
  }
});

test('without `short` the five steps keep their words', () => {
  const five = { ...base, short: undefined };
  assert.ok(say({ ...five, kind: 'tellMembers', stage: 'discussion' })!.includes('has moved to Causes.'));
  assert.ok(say({ ...five, kind: 'tellMembers', stage: 'mandate' })!.includes('has moved to Mandate. See the result.'));
});
