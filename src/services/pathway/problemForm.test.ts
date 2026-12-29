import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_PROBLEM,
  answeredByOthers,
  checkProblem,
  formFromText,
  namedAndOthers,
  sameProblem,
  seconders,
  secondsNeeded,
  webAddress,
} from './problemForm.ts';

test('a link without a scheme gets https; what is not a web address is refused', () => {
  assert.equal(webAddress('who.int/report'), 'https://who.int/report');
  assert.equal(webAddress('  www.example.org  '), 'https://www.example.org/');
  assert.equal(webAddress('http://example.org/a'), 'http://example.org/a');
  assert.equal(webAddress('example.org:8080/x'), 'https://example.org:8080/x');
  assert.equal(webAddress('localhost:3000'), 'https://localhost:3000/');
  assert.equal(webAddress('javascript:alert(1)'), null);
  assert.equal(webAddress('mailto:a@b.org'), null);
  assert.equal(webAddress('not a link'), null);
  assert.equal(webAddress('report'), null);
  assert.equal(webAddress(''), null);
  assert.equal(webAddress('amina@who.int'), null);
  assert.equal(webAddress('1.5'), null);
});

test('the form names what is missing and which links are wrong, in order', () => {
  const empty = checkProblem(EMPTY_PROBLEM);
  assert.deepEqual(empty.missing, ['title', 'text']);
  assert.equal(empty.value, null);

  const bad = checkProblem({ title: 'Water', text: 'Why', sources: ['who.int', '', 'nope', 'who.int'], countries: [] });
  assert.deepEqual(bad.missing, []);
  assert.deepEqual(bad.badSources, [2]);
  assert.equal(bad.value, null);

  const long = checkProblem({ title: 'Water', text: 'Why', sources: ['who.int/'.padEnd(2100, 'a')], countries: [] });
  assert.deepEqual(long.badSources, [0]);
  assert.equal(long.value, null);

  const good = checkProblem({ title: '  Water  ', text: ' Why ', sources: ['who.int', 'https://who.int/', ''], countries: ['KE', 'KE', 'UG'] });
  assert.deepEqual(good.value, { description: 'Water', explanation: 'Why', links: ['https://who.int/'], countries: ['KE', 'UG'] });
});

test('at most five links are sent, and the title and text are cut at their limits', () => {
  const sources = ['a.org', 'b.org', 'c.org', 'd.org', 'e.org', 'f.org'];
  const v = checkProblem({ title: 'x'.repeat(130), text: 'y'.repeat(2100), sources, countries: [] }).value!;
  assert.equal(v.links.length, 5);
  assert.equal(v.description.length, 120);
  assert.equal(v.explanation.length, 2000);
});

test('an edit that changes nothing is the same problem', () => {
  const was = formFromText({ title: 'Water', text: 'Why', sources: ['https://who.int/'], countries: ['KE'] });
  assert.ok(sameProblem(was, { ...was, title: 'Water ', sources: ['who.int', ''] }));
  assert.ok(!sameProblem(was, { ...was, text: 'Why it matters' }));
  assert.ok(!sameProblem(was, { ...was, countries: [] }));
  assert.deepEqual(formFromText({ title: 'a', text: 'b', sources: [], countries: [] }).sources, ['']);
});

test('the text can be edited until someone other than an author answers', () => {
  const authors = ['0xAuthor', '0xCo'];
  assert.equal(answeredByOthers({}, authors), false);
  assert.equal(answeredByOthers({ '0xauthor': 'up', '0xCO': 'down' }, authors), false);
  assert.equal(answeredByOthers({ '0xAuthor': 'up', '0xAmina': 'down' }, authors), true);
  assert.equal(answeredByOthers({ '0xAmina': 'up' }, authors), true);
  assert.equal(answeredByOthers({ '0xAmina': 'none' }, authors), false);
});

test('seconders are named, the reader first; "Not for me" is never among them', () => {
  const votes = { '0xA': 'up', '0xB': 'down', '0xMe': 'up', '0xC': 'up' };
  assert.deepEqual(seconders(votes), ['0xA', '0xMe', '0xC']);
  assert.deepEqual(seconders(votes, '0xme'), ['0xMe', '0xA', '0xC']);
});

test('three names when there are three or fewer, else two; nameless people are counted', () => {
  const names: Record<string, string> = { a: 'Amina Wanjiru', b: 'Ben Otieno', c: 'Chris', d: '', e: 'Eve' };
  const nameOf = (id: string) => names[id] ?? '';
  assert.deepEqual(namedAndOthers(['a', 'b', 'c'], nameOf), { names: ['Amina Wanjiru', 'Ben Otieno', 'Chris'], others: 0 });
  assert.deepEqual(namedAndOthers(['a', 'b', 'c', 'd', 'e'], nameOf), { names: ['Amina Wanjiru', 'Ben Otieno'], others: 3 });
  assert.deepEqual(namedAndOthers(['d', 'a'], nameOf), { names: ['Amina Wanjiru'], others: 1 });
  assert.deepEqual(namedAndOthers(['d'], nameOf), { names: [], others: 1 });
});

test('half the members, rounded up, at least one', () => {
  assert.equal(secondsNeeded(0), 1);
  assert.equal(secondsNeeded(1), 1);
  assert.equal(secondsNeeded(5), 3);
  assert.equal(secondsNeeded(6), 3);
});
