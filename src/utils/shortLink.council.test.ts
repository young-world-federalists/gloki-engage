import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checksumAgent, decodeAgent, decodeInviteRef, decodeIssue, decodeResult, encodeAgent, encodeInviteRef, encodeIssue,
  encodeResult, cutShortLink, expandShortPath, shortCodeIn, type InviteRef,
} from './shortLink.ts';
import { inviteFromText, invitePath, inviteToShow, isCutInvite, parseInvite, pastedInvitePath, type Invite } from './inviteMessage.ts';

const NODE1 = 'https://node1.globaldemocracyinitiative.org';
// EIP-55's own example.
const AGENT = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const COMMUNITY = `0x${'1f'.repeat(31)}a0`;
const ISSUE = `0x${'c3'.repeat(32)}`;
const DOOR = `0x${'0e'.repeat(32)}`;
const KEY = '9b'.repeat(32);
const SITE = 'https://app.globaldemocracyinitiative.org';

test('an agent id comes back in the case Ethereum writes it', () => {
  assert.equal(checksumAgent(AGENT.slice(2).toLowerCase()), AGENT);
  assert.equal(checksumAgent('fb6916095ca1df60bb79ce92ce3ea74c37c5d359'), '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359');
});

test('an issue link keeps node, agent, community and issue, at well under half the length', () => {
  const ref = { server: NODE1, agent: AGENT, community: COMMUNITY, issue: ISSUE };
  const code = encodeIssue(ref);
  assert.ok(code);
  assert.deepEqual(decodeIssue(code), ref);
  const long = `${SITE}/initiative/${encodeURIComponent(NODE1)}/${AGENT}/${COMMUNITY}/${ISSUE}`;
  const short = `${SITE}/i#${code}`;
  assert.ok(short.length < long.length / 2 + 20, `${short.length} vs ${long.length}`);
  assert.equal(expandShortPath('/i', `#${code}`, invitePath), `/initiative/${encodeURIComponent(NODE1)}/${AGENT}/${COMMUNITY}/${ISSUE}`);
});

test('a node outside the table is spelled out; http only on this machine', () => {
  for (const server of ['https://node7.example.org', 'http://localhost:2611']) {
    const ref = { server, agent: AGENT, community: COMMUNITY, issue: ISSUE };
    assert.deepEqual(decodeIssue(encodeIssue(ref)!), ref);
  }
  assert.equal(encodeIssue({ server: 'http://node7.example.org', agent: AGENT, community: COMMUNITY, issue: ISSUE }), null);
  assert.equal(encodeIssue({ server: 'https://evil.example/path', agent: AGENT, community: COMMUNITY, issue: ISSUE }), null);
});

test('an issue without a known host keeps "_" in the long address', () => {
  const code = encodeIssue({ server: '', agent: '', community: COMMUNITY, issue: ISSUE })!;
  assert.equal(expandShortPath('/i', `#${code}`, invitePath), `/initiative/_/_/${COMMUNITY}/${ISSUE}`);
});

test('ids that would not come back the same give no short link (the long one is used)', () => {
  assert.equal(encodeIssue({ server: NODE1, agent: AGENT.toLowerCase(), community: COMMUNITY, issue: ISSUE }), null);
  assert.equal(encodeIssue({ server: NODE1, agent: AGENT, community: COMMUNITY.toUpperCase().replace('0X', '0x'), issue: ISSUE }), null);
  assert.equal(encodeIssue({ server: NODE1, agent: AGENT, community: 'demo-community', issue: ISSUE }), null);
  assert.equal(encodeAgent(AGENT.toLowerCase()), null);
});

test('a result link and a vouch link', () => {
  const r = encodeResult({ community: COMMUNITY, issue: ISSUE })!;
  assert.deepEqual(decodeResult(r), { community: COMMUNITY, issue: ISSUE });
  assert.equal(expandShortPath('/r', `#${r}`, invitePath), `/mandate/${COMMUNITY}/${ISSUE}`);
  const v = encodeAgent(AGENT)!;
  assert.equal(decodeAgent(v), AGENT);
  assert.equal(v.length, 28);
  assert.equal(expandShortPath('/v', `#${v}`, invitePath), `/identity/verification/request?ask=${AGENT}`);
});

const INVITE: Invite = { server: NODE1, agent: AGENT, contract: COMMUNITY, name: 'Kibera Youth ✊🏾', by: 'Amina', door: DOOR, edition: 2, key: KEY };

test('an invitation keeps every fact and its whole key', () => {
  const code = encodeInviteRef(INVITE)!;
  const back = decodeInviteRef(code) as InviteRef;
  assert.deepEqual(back, INVITE);
  assert.equal(back.key.length, 64);
  // The long link it replaces, and the short one.
  const long = `${SITE}${invitePath(INVITE)}`;
  const short = `${SITE}/j#${code}`;
  assert.ok(short.length < long.length / 2, `${short.length} vs ${long.length}`);
  // The join page gets exactly what the long link gave it, key in the fragment as before.
  assert.equal(expandShortPath('/j', `#${code}`, invitePath), invitePath(INVITE));
});

test('an invitation without door or key, and an edition 1 community', () => {
  const plain: Invite = { ...INVITE, door: '', key: '', edition: 1, name: '', by: '' };
  assert.deepEqual(decodeInviteRef(encodeInviteRef(plain)!), plain);
});

test('a pasted short invitation reads like the long one', () => {
  const code = encodeInviteRef(INVITE)!;
  const fromShort = inviteFromText(`Amina invites you.\n${SITE}/j#${code}`);
  const fromLong = inviteFromText(`Amina invites you.\n${SITE}${invitePath(INVITE)}`);
  assert.deepEqual(fromShort, fromLong);
  assert.equal(fromShort?.key, KEY);
  assert.equal(shortCodeIn(`see ${SITE}/v#${encodeAgent(AGENT)} now`, '/v'), encodeAgent(AGENT));
});

test('old long invitation links still read', () => {
  const path = invitePath(INVITE);
  const code = /invite=([\w-]+)/.exec(path)![1];
  assert.deepEqual(parseInvite(code, `#k=${KEY}`), INVITE);
});

test('a cut, padded or changed code opens the page and says so, never a wrong one', () => {
  const code = encodeInviteRef(INVITE)!;
  for (const bad of [code.slice(0, -5), `${code}AA`, `A${code.slice(1)}`, '', '!!!', 'x'.repeat(5000)]) {
    const out = expandShortPath('/j', `#${bad}`, invitePath);
    assert.ok(out === '/identity/join?invite=cut' || out === invitePath(decodeInviteRef(bad)!), `${bad.slice(0, 20)} gave ${out}`);
  }
  assert.equal(expandShortPath('/i', '#AAAA', invitePath), '/');
  assert.equal(expandShortPath('/v', '', invitePath), '/identity/verification/request');
  assert.equal(expandShortPath('/initiative/x', '#AAAA', invitePath), null);
  assert.equal(expandShortPath('/', '', invitePath), null);
});

test('a short link that was cut off, down to nothing after its "#" too, is called not complete', () => {
  const codes = {
    '/i': encodeIssue({ server: NODE1, agent: AGENT, community: COMMUNITY, issue: ISSUE })!,
    '/r': encodeResult({ community: COMMUNITY, issue: ISSUE })!,
    '/j': encodeInviteRef(INVITE)!,
    '/v': encodeAgent(AGENT)!,
  };
  const kinds = { '/i': 'issue', '/r': 'result', '/j': 'invite', '/v': 'vouch' };
  for (const at of ['/i', '/r', '/j', '/v'] as const) {
    assert.equal(cutShortLink(at, `#${codes[at]}`), null);
    assert.equal(cutShortLink(at, `#${codes[at].slice(0, -5)}`), kinds[at]);
    assert.equal(cutShortLink(at, '#!!'), kinds[at]);
    assert.equal(cutShortLink(at, ''), kinds[at]);
    assert.equal(cutShortLink(`${at}/`, '#'), kinds[at]);
    // What a chat app or a tracker leaves at the end changes nothing.
    for (const tail of ['.', ')', '*', '…', '%E2%80%A6', '%20', '&fbclid=IwAR0-x_1']) {
      assert.equal(cutShortLink(at, `#${codes[at]}${tail}`), null, `${at} ${tail}`);
      assert.equal(expandShortPath(at, `#${codes[at]}${tail}`, invitePath), expandShortPath(at, `#${codes[at]}`, invitePath));
    }
  }
  assert.equal(cutShortLink('/identity/join', '#abc'), null);
  // The address a cut invitation leads to is one the join page and the sign-in page call incomplete.
  const cut = new URL(`${SITE}${expandShortPath('/j', `#${codes['/j'].slice(0, -5)}`, invitePath)}`);
  assert.equal(isCutInvite(cut.pathname, cut.search), true);
  assert.equal(expandShortPath('/j', '', invitePath), `${cut.pathname}${cut.search}`);
});

test('the invitation in the address wins over a kept one, also when it is damaged', () => {
  const kept: Invite = { ...INVITE, name: 'From before' };
  const code = /invite=([\w-]+)/.exec(invitePath(INVITE))![1];
  assert.deepEqual(inviteToShow(code, `#k=${KEY}`, () => kept), INVITE);
  assert.equal(inviteToShow(code.slice(0, -40), '', () => kept), null);
  assert.equal(inviteToShow('cut', '', () => kept), null);
  assert.equal(inviteToShow('', '', () => kept), null);
  assert.equal(inviteToShow(null, '', () => kept), kept);
  assert.equal(inviteToShow(null, '', () => null), null);
  assert.equal(isCutInvite('/gloki-engage/identity/join', `?invite=${code}`), false);
  assert.equal(isCutInvite('/gloki-engage/identity/join', '?demo=true'), false);
  assert.equal(isCutInvite('/welcome', '?invite=CODE'), false);
});

test('a link with a tracking parameter or a stuck full stop keeps its key when pasted', () => {
  const code = encodeInviteRef(INVITE)!;
  const long = `${SITE}${invitePath(INVITE)}`;
  for (const text of [
    `${SITE}/j?fbclid=abc#${code}`, `${SITE}/j/#${code}`, `${SITE}/j#${code}.`, long.replace('#', '&fbclid=abc#'), `${long}.`,
  ]) assert.deepEqual(inviteFromText(text), INVITE, text);
  assert.deepEqual(parseInvite(/invite=([\w-]+)/.exec(long)![1], `#k=${KEY}.`), INVITE);
  // A key that is too long is no key.
  assert.equal(parseInvite(/invite=([\w-]+)/.exec(long)![1], `#k=${KEY}0`)?.key, '');
});

test('an invitation from the other Gloki site opens on this one, its key after the "#" only', () => {
  const path = pastedInvitePath(`Amina invites you.\nhttps://staging.example/gloki-engage/j#${encodeInviteRef(INVITE)!}`, '/app/');
  assert.equal(path, `/app${invitePath(INVITE)}`);
  assert.equal(path!.split('#')[0].includes(KEY), false);
  assert.equal(pastedInvitePath('https://example.org/something', '/'), null);
});
