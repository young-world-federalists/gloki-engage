// Which list the founder's button starts (verificationRegistry.ts, becomeFounder): one left by a try that
// stopped, or a new one; never one that was put away, and never none because an old one cannot be read.
//   npm run test:council
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from './pilot/real/stubbed.testSupport.ts';

const ME = { publicKey: '0xFounder', address: 'https://node.test', profile: '0xprofile' };
const TODAY = 'today';
interface List { id: string; name: string; role: string; source: Record<string, string>; public?: boolean; requests: unknown[]; broken?: boolean }
const list = (id: string, more: Partial<List> = {}): List =>
  ({ id, name: 'gloki-verification', role: 'partner', source: { 'V.sol': TODAY }, public: true, requests: [], ...more });

let held: List[] = [];
let recorded: string | null = null;
let deploys = 0;
let closed: string[] = [];
let refuseRecording = false;

const registry = await loadStubbed<typeof import('./verificationRegistry.ts')>('./verificationRegistry.ts', import.meta.url, {
  '/ibc': {
    currentAgent: () => ME.publicKey,
    myContracts: async () => held.map((c) => ({ ...c })),
    read: async (id: string, method: string) => {
      const c = held.find((x) => x.id === id)!;
      if (c.broken) throw new Error('execution reverted: Too long');
      return method === 'get_summary'
        ? [ME.publicKey, '1', false]
        : { steward: ME.publicKey, verified: [{ key: ME.publicKey, node: ME.address, profile: ME.profile, at: '1' }], requests: c.requests, vouches: [] };
    },
    deploy: async ({ isPublic }: { isPublic?: boolean }) => {
      deploys += 1;
      held.push(list(`new${deploys}`, { public: isPublic }));
      return `new${deploys}`;
    },
    closeToVisitorsQuietly: async (id: string) => {
      closed.push(id);
      held.find((c) => c.id === id)!.public = false;
      return true;
    },
    holdsOrJoinsQuietly: async () => true,
    publicRead: async () => null,
    write: async () => undefined,
  },
  '/applicationSettings': {
    getFounder: async () => ME.publicKey,
    getVerificationLocation: async () => (recorded ? { contract: recorded, hosts: [{ server: ME.address, agent: ME.publicKey }] } : null),
    registerVerificationHost: async (_server: string, id: string) => {
      if (refuseRecording) throw new Error('unreachable');
      recorded = id;
    },
  },
  '/contractSources': { VERIFICATION: { source: { 'V.sol': TODAY }, contractName: 'V', isPublic: true } },
  '/digitalAgentContract': { readDigitalAgentProfile: async () => null },
});

beforeEach(() => {
  held = [];
  recorded = null;
  deploys = 0;
  closed = [];
  refuseRecording = false;
});

test('a start that stopped before it was recorded, pressed again: one list, not two', async () => {
  refuseRecording = true;
  await assert.rejects(registry.becomeFounder(ME));
  refuseRecording = false;
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, deploys, closed], ['new1', 1, []]);
});

test('a list that was closed to visitors is never taken up, though nobody used it', async () => {
  held = [list('used', { requests: [{}] }), list('spare'), list('spare2')];
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, deploys, closed], ['spare', 0, ['used', 'spare2']]);

  // Somebody asks, and the owner resets: spare2 is still unused, but visitors cannot read it any more.
  held.find((c) => c.id === 'spare')!.requests = [{}];
  recorded = null;
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, deploys], ['new1', 1]);
  assert.equal(held.find((c) => c.id === recorded)!.public, true);
});

test('one list that cannot be read does not stop a start', async () => {
  held = [list('broken', { broken: true })];
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, deploys], ['new1', 1]);

  // Nor does it hide a good one that stands after it.
  held = [list('broken', { broken: true }), list('good')];
  recorded = null;
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, deploys], ['good', 1]);
});

test('a list that is not public yet is left alone: another window may be about to record it', async () => {
  held = [list('justLive', { public: undefined }), list('older', { source: { 'V.sol': 'before' } })];
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, closed], ['new1', ['older']]);
});

test('the recorded list stays the list, whatever else is held', async () => {
  held = [list('other'), list('kept', { requests: [{}] })];
  recorded = 'kept';
  await registry.becomeFounder(ME);
  assert.deepEqual([recorded, deploys, closed], ['kept', 0, ['other']]);
});
