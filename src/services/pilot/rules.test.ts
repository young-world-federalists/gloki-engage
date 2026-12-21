// The pilot round's rules (docs/PILOT.md). W7 extends this file.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ballotList, checkLabel, currentDrafts, draftIdOfLabel, joinDraftText, labelFor, linkRevisions, methodResult, parseSettings,
  placeCounts, rankCorrelation, replacesMark, resultOf, splitDraftText, type UnlinkedDraft,
} from './rules.ts';
import { encodeInvite, parseInvite } from './invite.ts';

const A = `0x${'a'.repeat(40)}`;
const B = `0x${'b'.repeat(40)}`;
const C = `0x${'c'.repeat(40)}`;
const signer = (agent: string) => ({ agent, name: '', country: '' });
const proposal = (id: number, author: string, replaces: number | null = null, cosigners: string[] = []): UnlinkedDraft => ({
  id, title: `Draft ${id}`, body: 'Text', author, authorName: '', country: '', at: id, replaces, cosigners: cosigners.map(signer),
});

test('a draft is stored as title, empty line, body', () => {
  const stored = joinDraftText({ title: '  A  title ', body: 'One.\r\n\r\nTwo.' });
  assert.equal(stored, 'A title\n\nOne.\n\nTwo.');
  assert.deepEqual(splitDraftText(stored), { title: 'A title', body: 'One.\n\nTwo.' });
});

test('a revision counts only from the same author, on the newest of a chain', () => {
  const drafts = linkRevisions([
    proposal(1, A),
    proposal(2, B, 1), // another author: stands alone
    proposal(3, A, 1),
    proposal(4, A, 1), // 1 is already replaced: stands alone
    proposal(5, A, 3),
  ]);
  assert.deepEqual(drafts.map((d) => [d.id, d.replaces, d.rootId, d.revision]), [
    [1, null, 1, 1], [2, null, 2, 1], [3, 1, 1, 2], [4, null, 4, 1], [5, 3, 1, 3],
  ]);
  assert.deepEqual(currentDrafts(drafts).map((d) => d.id), [5, 2, 4]);
  assert.equal(replacesMark(3), 'replaces:3');
});

test('the ballot list is every live draft with enough co-signers besides its author', () => {
  const drafts = linkRevisions([proposal(1, A, null, [A]), proposal(2, B, null, [C]), proposal(3, C, null, [A, B])]);
  assert.deepEqual(ballotList(drafts, { minCosigners: 1 }).map((d) => d.id), [2, 3]);
  assert.deepEqual(ballotList(drafts, { minCosigners: 0 }).map((d) => d.id), [1, 2, 3]);
});

test('a label names a draft and holds its text', () => {
  const draft = { id: 7, title: 'A title', body: 'Body' };
  const label = labelFor(draft);
  assert.match(label, /^7:[0-9a-f]{20}$/);
  assert.ok(new TextEncoder().encode(label).length <= 64);
  assert.equal(draftIdOfLabel(label), 7);
  assert.ok(checkLabel(label, draft));
  assert.ok(!checkLabel(label, { title: 'A title', body: 'Body.' }));
  assert.equal(draftIdOfLabel('Option one'), null);
});

test('a tie under the deciding method is broken by the other method, then by the earlier draft', () => {
  const count = { cast: 5, counted: 5, spoiled: 0 };
  const approval = methodResult('approval', [1, 2, 3], [4, 4, 1], count);
  const quadratic = methodResult('quadratic', [1, 2, 3], [3, 6, 2], count);
  const result = resultOf(approval, quadratic, 8);
  assert.equal(result.winner, 2);
  assert.deepEqual(result.tie, { tied: [1, 2], brokenBy: 'comparison' });
  assert.equal(result.agreement?.sameWinner, true);
  assert.equal(resultOf(approval, methodResult('quadratic', [1, 2, 3], [5, 5, 0], count), 8).winner, 1);
  assert.equal(resultOf(approval, null, 8).tie.brokenBy, 'earlier');
  assert.equal(resultOf(methodResult('approval', [1, 2], [0, 0], { cast: 0, counted: 0, spoiled: 0 }), null, 8).winner, null);
  assert.deepEqual(approval.rank, { 1: 1, 2: 1, 3: 3 });
});

test('rank correlation is 1 for the same order and -1 for the reverse', () => {
  assert.equal(rankCorrelation({ 1: 3, 2: 2, 3: 1 }, { 1: 9, 2: 5, 3: 0 }, [1, 2, 3]), 1);
  assert.equal(rankCorrelation({ 1: 3, 2: 2, 3: 1 }, { 1: 0, 2: 5, 3: 9 }, [1, 2, 3]), -1);
  assert.equal(rankCorrelation({ 1: 1, 2: 1 }, { 1: 2, 2: 3 }, [1, 2]), null);
});

test('small places are folded into regions, small regions into other', () => {
  const counts = placeCounts(['KE', 'KE', 'KE', 'NG', 'MW', 'CD', 'DE', 'FR', 'US']);
  assert.deepEqual(counts, [
    { kind: 'country', code: 'KE', count: 3 },
    { kind: 'region', code: 'africa', count: 3 },
    { kind: 'region', code: 'other', count: 3 },
  ]);
});

test('settings are read strictly', () => {
  assert.equal(parseSettings('{"v":2}'), null);
  const s = parseSettings(JSON.stringify({ v: 1, decides: 'quadratic', joinBy: '2027-05-24T16:00:00Z', voteCloses: '2027-05-28T16:00:00Z', credits: -4 }));
  assert.equal(s?.decides, 'quadratic');
  assert.equal(s?.credits, 100);
  assert.equal(s?.research.consentVersion, '');
});

test('an invite survives its link, and a broken one is refused', () => {
  const invite = {
    server: 'https://node1.example', agent: A, community: 'c1', round: 'r1',
    communityName: 'Fédéralistes', roundTitle: 'Quelle résolution ?', inviterName: 'Amina', joinBy: '2027-05-24T16:00:00Z', voteCloses: '2027-05-28T16:00:00Z',
  };
  assert.deepEqual(parseInvite(encodeInvite(invite)), invite);
  assert.equal(parseInvite('not-an-invite'), null);
  assert.equal(parseInvite(encodeInvite({ ...invite, agent: 'someone' })), null);
});
