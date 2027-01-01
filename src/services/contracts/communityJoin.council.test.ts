// Joining a community: a try with no press behind it never opens the node's page (needsTrust in ibc.ts).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import { newInvitationKey } from '../../utils/invitationKey.ts';

const ME = `0x${'1a'.repeat(20)}`;
const ID = `0x${'2b'.repeat(32)}`;
const NODE = 'http://localhost:2611';

let sent: { step: string; quiet: boolean }[] = [];
const step = (name: string, options?: { quiet?: boolean }) => void sent.push({ step: name, quiet: options?.quiet === true });
globalThis.sessionStorage = memoryStorage();

const community = await loadStubbed<typeof import('./glokiEngageCommunity.ts')>('./glokiEngageCommunity.ts', import.meta.url, {
  '/ibc': {
    currentAgent: () => ME,
    myContracts: async () => [],
    read: async () => { throw new Error('not expected here'); },
    publicRead: async () => { throw new Error('not expected here'); },
    write: async (_c: string, method: string, _v: unknown, options?: { quiet?: boolean }) => step(method, options),
    join: async (_c: string, _h: unknown, _s: unknown, options?: { quiet?: boolean; guest?: boolean }) => step(options?.guest ? 'join as a guest' : 'join', options),
    leave: async (_c: string, options?: { quiet?: boolean }) => step('leave', options),
    deploy: async () => ID,
  },
  '/contractSources': { COMMUNITY: {}, COMMUNITY_BEFORE: {} },
});

beforeEach(() => {
  sent = [];
});

const joining = (extra: { key?: string; quiet?: boolean }) => community.joinCommunity({
  contractId: ID, host: { server: NODE, agent: ME }, serverUrl: NODE, profile: '', edition: 2, ...extra,
});

test('a join that finishes by itself is quiet at every step', async () => {
  await joining({ key: newInvitationKey(), quiet: true });
  assert.deepEqual(sent.map((s) => s.step), ['join as a guest', 'accept_invitation', 'leave', 'join', 'enroll']);
  assert.ok(sent.every((s) => s.quiet), JSON.stringify(sent));
});

test("the person's own press may ask at every step", async () => {
  await joining({ key: newInvitationKey() });
  assert.equal(sent.length, 5);
  assert.ok(sent.every((s) => !s.quiet), JSON.stringify(sent));
});
