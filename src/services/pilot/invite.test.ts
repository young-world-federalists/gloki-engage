// The invite link (docs/PILOT.md, "What a participant does", 1).
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeInvite, makeInviteLink, parseInvite } from './invite.ts';
import type { Invite } from './types.ts';

const invite: Invite = {
  server: 'https://node1.globaldemocracyinitiative.org',
  agent: '0x29e8d411d3B55d158969273454d79d9ca1921C8a',
  community: `0x${'fd5e846b1d7ef3ff'.repeat(4)}`,
  round: `0x${'30478507feb8c64f'.repeat(4)}`,
  communityName: 'Young World Federalists',
  roundTitle: 'Which resolution do we take to the World Federalist Movement Congress?',
  inviterName: 'Amina Example',
  joinBy: '2027-05-24T16:00:00Z',
  voteCloses: '2027-05-28T16:00:00Z',
};
const encodeRaw = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
const parts = [1, invite.server, invite.agent, invite.community, invite.round, invite.communityName, invite.roundTitle, invite.inviterName, invite.joinBy, invite.voteCloses];
/** The invite with one part replaced, as someone writing their own link would. */
const withPart = (index: number, value: unknown) => parseInvite(encodeRaw(parts.map((p, i) => (i === index ? value : p))));

test('an invite survives its link', () => {
  assert.deepEqual(parseInvite(encodeInvite(invite)), invite);
  const link = makeInviteLink(invite, 'https://young-world-federalists.github.io', '/gloki-engage/');
  assert.ok(link.startsWith('https://young-world-federalists.github.io/gloki-engage/invite?i='));
  assert.deepEqual(parseInvite(new URL(link).searchParams.get('i')), invite);
});

test('names in other scripts survive, and the link stays under 700 characters', () => {
  const named: Partial<Invite>[] = [
    {},
    { communityName: 'Jeunes Fédéralistes Mondiaux', roundTitle: 'Quelle résolution présentons-nous au Congrès du Mouvement fédéraliste mondial ?', inviterName: 'Zoé Lefèvre' },
    { communityName: 'الفيدراليون العالميون الشباب', roundTitle: 'أي قرار نقدمه إلى المؤتمر؟', inviterName: 'ليلى' },
    { communityName: 'ወጣት የዓለም ፌደራሊስቶች', roundTitle: 'የትኛውን የውሳኔ ሃሳብ እናቅርብ?', inviterName: 'ሰላም' },
    { communityName: '世界連邦ユース 👩🏽‍🚀', roundTitle: 'どの決議を大会に提出しますか', inviterName: 'さくら' },
  ];
  for (const names of named) {
    const full = { ...invite, ...names };
    assert.deepEqual(parseInvite(encodeInvite(full)), full);
    const { length } = makeInviteLink(full, 'https://young-world-federalists.github.io', '/gloki-engage/');
    assert.ok(length < 700, `${length}: ${full.roundTitle}`);
  }
});

test('a link cut short anywhere, or not an invite at all, is null and never throws', () => {
  const code = encodeInvite(invite);
  for (let i = 0; i < code.length; i++) assert.equal(parseInvite(code.slice(0, i)), null, `cut at ${i}`);
  for (const bad of [null, undefined, '', 'not-an-invite', '%%%', `${code}=`, `${code} `, `${code}é`, 'A'.repeat(5000), 5 as unknown as string]) {
    assert.equal(parseInvite(bad), null, String(bad).slice(0, 20));
  }
  for (const value of [null, 1, 'x', {}, [], [1], [2, ...parts.slice(1)], parts.slice(0, 9)]) assert.equal(parseInvite(encodeRaw(value)), null);
  assert.equal(parseInvite(Buffer.from([0x5b, 0x31, 0x2c, 0x22, 0xff, 0x22, 0x5d]).toString('base64url')), null); // not UTF-8
});

test('a link changed at any one place never throws, and what is read is still well formed', () => {
  const code = encodeInvite(invite);
  for (let i = 0; i < code.length; i++) {
    const read = parseInvite(`${code.slice(0, i)}${code[i] === 'A' ? 'B' : 'A'}${code.slice(i + 1)}`);
    if (!read) continue;
    assert.match(read.server, /^https:\/\/[^/]+$/);
    assert.match(read.agent, /^0x[0-9a-fA-F]{40}$/);
    assert.match(read.community + read.round, /^(0x[0-9a-fA-F]{64}){2}$/);
  }
});

test('the server is an https origin and nothing else', () => {
  const refused = [
    'http://node.example', 'javascript:alert(1)', 'data:text/html,x', '//node.example', 'node.example', 'https://', 'https://user:pass@node.example',
    'https://node.example/path', 'https://node.example/?q', 'https://node.example/#x', 'https://node.example\\@evil.example', 'https://node .example',
    'java\nscript:alert(1)', 'http://localhost.evil.example', 'http://127.0.0.1.evil.example', `https://${'a'.repeat(250)}.example`, 5, null, ['https://node.example'],
  ];
  for (const server of refused) assert.equal(withPart(1, server), null, String(server));
  assert.equal(withPart(1, 'https://node.example/')?.server, 'https://node.example');
  assert.equal(withPart(1, 'http://localhost:2611')?.server, 'http://localhost:2611');
  assert.equal(withPart(1, 'http://127.0.0.1:2611')?.server, 'http://127.0.0.1:2611');
});

test('ids must have the shape of ids', () => {
  for (const agent of ['someone', `0x${'a'.repeat(39)}`, `0x${'g'.repeat(40)}`, `${invite.agent}\n`, 5, null]) assert.equal(withPart(2, agent), null);
  for (const id of ['c1', '', '../..', `0x${'a'.repeat(63)}`, `0x${'a'.repeat(64)}/x`, {}, null]) {
    assert.equal(withPart(3, id), null);
    assert.equal(withPart(4, id), null);
  }
});

test('free words are plain, single lines of bounded length; bad ones are empty', () => {
  assert.equal(withPart(5, { toString: 'x' })?.communityName, '');
  assert.equal(withPart(6, 'One\r\n\u0000two\tthree')?.roundTitle, 'One two three');
  assert.equal(withPart(7, 'Amina \u202Egnp.exe\u2066')?.inviterName, 'Amina gnp.exe');
  assert.equal(withPart(6, 'é'.repeat(900))?.roundTitle.length, 160);
  assert.equal([...(withPart(7, '👩'.repeat(300))?.inviterName ?? '')].length, 80);
  assert.equal(withPart(7, '<b>Amina</b>')?.inviterName, '<b>Amina</b>'); // text stays text: screens never use it as HTML
  assert.equal(withPart(8, 'tomorrow')?.joinBy, '');
  assert.equal(withPart(9, 12345)?.voteCloses, '');
  assert.deepEqual(parseInvite(encodeInvite({ ...invite, roundTitle: 'x'.repeat(5000) }))?.roundTitle.length, 160);
});
