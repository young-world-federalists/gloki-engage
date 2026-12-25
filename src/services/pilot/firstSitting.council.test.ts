// Who helped write the result, who keeps the boxes, and the key of a link for
// one person (docs/PILOT.md, "25 December 2026").
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from './real/stubbed.testSupport.ts';
import { encodeInvite, forgetInvite, forgetInviteKey, inviteKeyIn, makeInviteLink, parseInvite, pendingInvite, pendingInviteKey, rememberInvite, withInviteKey } from './invite.ts';
import { wroteChosen } from './rules.ts';
import type { Draft, Invite } from './types.ts';

const env = { VITE_PILOT_BOX_KEEPERS: ' A Person | B Person ' };
const { boxKeepers } = await loadStubbed<{ boxKeepers(setting?: string): [string, string] | null }>('../boxKeepers.ts', new URL('./real/x.ts', import.meta.url).href, {}, env);

const agent = (c: string) => `0x${c.repeat(40)}`;
const draft = (id: number, author: string, cosigners: string[] = []) =>
  ({ id, author: agent(author), cosigners: cosigners.map((c) => ({ agent: agent(c) })) }) as Draft;

test('only who wrote or co-signed the chosen draft helped write the result', () => {
  const drafts = [draft(1, 'a', ['b']), draft(2, 'c', ['a'])];
  assert.equal(wroteChosen(drafts, 1, agent('a')), true, 'its writer');
  assert.equal(wroteChosen(drafts, 1, agent('A')), true, 'the same id in capitals');
  assert.equal(wroteChosen(drafts, 1, agent('b')), true, 'a co-signer');
  assert.equal(wroteChosen(drafts, 1, agent('c')), false, 'the writer of another draft');
  assert.equal(wroteChosen(drafts, 1, agent('d')), false, 'a member who wrote nothing');
  for (const none of [null, undefined, 9]) assert.equal(wroteChosen(drafts, none, agent('a')), false, `chosen: ${none}`);
  assert.equal(wroteChosen(drafts, 1, null), false, 'nobody signed in');
});

test('the keepers are two different plain names, or nobody', () => {
  assert.deepEqual(boxKeepers(), ['A Person', 'B Person'], 'from the build');
  assert.deepEqual(boxKeepers('Zoé|さくら'), ['Zoé', 'さくら']);
  for (const bad of ['', '|', 'A Person', 'A Person|', 'A Person|A Person', 'A|B|C', 'A\nPerson|B Person', 'A \u202EPerson|B Person', `${'x'.repeat(81)}|B`]) {
    assert.equal(boxKeepers(bad), null, JSON.stringify(bad));
  }
  env.VITE_PILOT_BOX_KEEPERS = '';
});

const invite: Invite = {
  server: 'https://node.example.org', agent: agent('a'), community: `0x${'c'.repeat(64)}`, round: `0x${'d'.repeat(64)}`,
  communityName: 'A community', roundTitle: 'Which one?', inviterName: 'Amina Example', joinBy: '2027-05-24T16:00:00Z', voteCloses: '2027-05-28T16:00:00Z',
};
const code = encodeInvite(invite);
const other = encodeInvite({ ...invite, inviterName: 'Someone Else' });
const key = '0123456789abcdef'.repeat(4);

beforeEach(() => { globalThis.localStorage = memoryStorage(); });

test('the key stands after the # and nowhere else in the link', () => {
  const shared = makeInviteLink(invite, 'https://example.org', '/');
  const link = new URL(withInviteKey(shared, key));
  assert.equal(inviteKeyIn(link.hash), key);
  assert.ok(!`${link.origin}${link.pathname}${link.search}`.includes(key));
  assert.deepEqual(parseInvite(link.searchParams.get('i')), invite, 'without the key it is the same invite');
});

test('a key that is short, garbled or in the query is no key', () => {
  for (const bad of ['', null, undefined, '#', '#k=', `#k=${key.slice(1)}`, `#k=${key}0`, `#k=${key.toUpperCase()}`, `?k=${key}`, `#x=${key}`, `#k=${key}&y=1`]) {
    assert.equal(inviteKeyIn(bad), '', String(bad));
  }
  assert.equal(inviteKeyIn(new URL(`https://example.org/invite?i=${code}&k=${key}`).hash), '');
});

test('a key is kept with its own invite through signing in, and forgotten with it', () => {
  rememberInvite(code, key);
  assert.equal(pendingInviteKey(code), key);
  assert.equal(pendingInviteKey(other), '', 'never for another invite');
  assert.equal(pendingInvite(), code, 'the kept invite itself has no key in it');

  rememberInvite(code);
  assert.equal(pendingInviteKey(code), key, 'opened again without its key');
  rememberInvite(other);
  assert.equal(pendingInviteKey(code), '', 'another invite takes its place');

  rememberInvite(code, key);
  forgetInviteKey();
  assert.equal(pendingInviteKey(code), '');
  assert.equal(pendingInvite(), code, 'the invite goes on without it');

  rememberInvite(code, key);
  forgetInvite();
  assert.equal(localStorage.length, 0);
});
