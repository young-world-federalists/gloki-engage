// A member has one door: a new one is made only when their node said that there is none (npm run test:council).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from '../pilot/real/stubbed.testSupport.ts';
import { coded, isUnreachable } from '../errorText.ts';

let list: () => Promise<unknown[]> = async () => [];
let asked: unknown[] = [];
let deploys = 0;
const nothing = () => undefined;
const door = await loadStubbed<typeof import('./communityDoor')>('./communityDoor.ts', import.meta.url, {
  '/contractSources': { DOOR: { source: {}, contractName: 'CommunityDoor' } },
  '/dataMode': { isDemoDataMode: () => false },
  '/ibc': {
    currentAgent: () => '0xme', read: async () => [], write: nothing, onEvent: () => nothing,
    myContracts: (...args: unknown[]) => { asked = args; return list(); },
    deploy: async () => { deploys += 1; return '0xmade'; },
  },
});

test('while the node does not say what it holds, or is still creating the door, no second one is made', async () => {
  list = async () => { throw coded('Your node is still creating this contract', 'unreachable'); };
  await assert.rejects(door.ensureMyDoor(), isUnreachable);
  assert.equal(deploys, 0);
  assert.deepEqual(asked, [false, 'CommunityDoor']);
  assert.deepEqual(await door.knocksAtMyDoor(), []);

  list = async () => [];
  assert.equal(await door.ensureMyDoor(), '0xmade');
  assert.equal(await door.ensureMyDoor(), '0xmade');
  assert.equal(deploys, 1);
});
