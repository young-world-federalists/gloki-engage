// A person whose profile the node lists without its id yet is not taken for one with no profile (npm run test:council).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureStore } from '@reduxjs/toolkit';
import { loadStubbed } from '../../services/pilot/real/stubbed.testSupport.ts';
import { coded, resumeFailure } from '../../services/errorText.ts';

let unfinished = true;
let wanted: unknown;
const nothing = () => undefined;
const slice = await loadStubbed<typeof import('./userSlice')>('./userSlice.ts', import.meta.url, {
  '/ibc': {
    ...Object.fromEntries(['read', 'write', 'deploy', 'join', 'leave', 'currentAgent', 'publicRead', 'onEvent', 'writesSeen', 'needsTrust', 'holdsContract'].map((name) => [name, nothing])),
    myContracts: async (_refresh: boolean, orMake: string) => {
      wanted = orMake;
      if (unfinished) throw coded('Your node is still creating this contract', 'unreachable');
      return [];
    },
  },
  '/contractSources': { DIGITAL_AGENT: { contractName: 'DigitalAgent' }, COMMUNITY: {}, COMMUNITY_BEFORE: {}, INITIATIVE: {} },
  '/contractHosts': { hostedContract: nothing },
  '/digitalAgentContract': { findDigitalAgentContract: nothing, readDigitalAgentProfile: nothing },
  '/mockApi': {
    ensureDefaultDemoCommunity: nothing, mockContractRead: nothing, mockContractWrite: nothing, mockDeployAny: nothing,
    mockJoinContract: nothing, mergeDemoContracts: (list: unknown[]) => list,
  },
});

test('the start stops with a session that is kept, and says "no profile" only when the node did', async () => {
  const store = configureStore({ reducer: { user: slice.default } });
  store.dispatch(slice.setCurrentUser({ publicKey: '0xme', serverUrl: 'https://node.test' }));
  const failed = await store.dispatch(slice.initializeUser()).unwrap().then(() => null, (err: unknown) => err);
  assert.equal(resumeFailure(failed), 'unreachable');
  assert.equal(store.getState().user.digitalAgentProfileChecked, false); // nobody is sent to the welcome steps
  assert.equal(wanted, 'DigitalAgent');
  unfinished = false;
  await store.dispatch(slice.initializeUser()).unwrap();
  assert.equal(store.getState().user.digitalAgentProfileChecked, true);
});
