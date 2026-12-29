// The lists' copy of an issue's step, through the real slice and adapter against a stand-in node: it keeps the
// vote's closing time, turns to the Result after it, and keeps both when the read at the close fails. (H8-10)
//   node --test src/store/slices/voteClose.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ME = `0x${'a'.repeat(40)}`;
const HOST = `0x${'b'.repeat(40)}`;
const ISSUE = `0x${'1'.repeat(64)}`;
const BALLOT = `0x${'2'.repeat(64)}`;

const kept: Record<string, string> = {};
const globals = globalThis as unknown as Record<string, unknown>;
globals.localStorage = {
  getItem: (k: string) => kept[k] ?? null,
  setItem: (k: string, v: string) => { kept[k] = String(v); },
  removeItem: (k: string) => { delete kept[k]; },
};
let down = false;
const SET_AT = new Date().toISOString();
const CLOSES_AT = new Date(Date.now() + 3 * 86_400_000).toISOString();
const PLAN = JSON.stringify({
  v: 1, mode: 'secret', rules: { needsBacker: true, close: 'fixed', resultsAfterVoting: true }, closesAt: CLOSES_AT,
  setAt: SET_AT, setBy: HOST, ballot: ['1', '2'], leftOff: [], changes: [],
});
const node: { read: (contract: string, method: string) => Promise<unknown>; publicRead: () => Promise<unknown> } = {
  async read(_contract, method) {
    if (method !== 'get_overview') throw new Error(`unexpected ${method}`);
    if (down) throw new Error('no answer');
    return { stage: 'vote', properties: [{ key: 'vote_plan', value: PLAN }, { key: 'secret_ballot', value: JSON.stringify({ contract: BALLOT, server: 'http://localhost:2', agent: HOST, poll: 1 }) }] };
  },
  publicRead: async () => { throw new Error('no answer'); },
};
globals.standInNode = node;

// services/ibc.ts, as far as the adapter touches it here. Every other export is there and does nothing.
const IBC = ['write', 'deploy', 'join', 'leave', 'inTap', 'trustSources', 'holdsContract', 'onEvent', 'onStreamStatus', 'needsTrust', 'eventsMayBeLost',
  'myContracts', 'holdsOrJoinsQuietly', 'closeToVisitorsQuietly', 'openNode', 'signIn', 'resume', 'signOut', 'reconnectStream', 'openNodeInTap', 'setApprovalPrompter'];
const STAND_IN = `
const node = globalThis.standInNode;
export const currentAgent = () => '${ME}';
export const read = (...a) => node.read(...a);
export const publicRead = (...a) => node.publicRead(...a);
export const writesSeen = () => 0;
${IBC.map((name) => `export const ${name} = () => { throw new Error('${name}: not in this test'); };`).join('\n')}
`;

test('a list turns a closed vote to its Result, and a read that fails at the close can be tried again', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'gloki-vite-'));
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, envFile: false, cacheDir, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{
      name: 'stand-in', enforce: 'pre',
      resolveId: (id, from) => (/(^|\/)ibc(\.ts)?$/.test(id) && from && !from.includes('node_modules') ? '\0ibc' : undefined),
      load: (id) => (id === '\0ibc' ? STAND_IN : undefined),
    }],
  });
  const failures = console.error;
  console.error = () => undefined;
  try {
    const { registerInitiativeHost } = await server.ssrLoadModule('/src/services/contracts/glokiEngageInitiative.ts');
    const { setClockOffset } = await server.ssrLoadModule('/src/services/pathway/voteClock.ts');
    const { store } = await server.ssrLoadModule('/src/store/index.ts');
    const { fetchInitiativeStage, setInitiativeStage, setInitiativeCounted } = await server.ssrLoadModule('/src/store/slices/communitiesSlice.ts');
    registerInitiativeHost(ISSUE, 'http://localhost:1', HOST);
    const read = () => store.dispatch(fetchInitiativeStage({ serverUrl: 'http://localhost:1', publicKey: ME, initiativeId: ISSUE }));
    const held = () => {
      const { initiativeStages, initiativeCloses } = store.getState().communities;
      return [initiativeStages[ISSUE], initiativeCloses[ISSUE]];
    };
    await read();
    assert.deepEqual(held(), ['vote', CLOSES_AT]);
    // A mover's own write of the stage says nothing about the closing time already read.
    store.dispatch(setInitiativeStage({ initiativeId: ISSUE, stage: 'vote' }));
    assert.deepEqual(held(), ['vote', CLOSES_AT]);

    setClockOffset(4 * 86_400_000);
    await new Promise((done) => setTimeout(done, 350)); // the adapter shares one reading for 300 ms
    down = true;
    await read();
    assert.deepEqual(held(), ['vote', CLOSES_AT]); // still watched, so asked again
    down = false;
    await new Promise((done) => setTimeout(done, 350));
    await read();
    assert.deepEqual(held(), ['mandate', undefined]);
    // Its ballots may still be being opened: the lists know until when, from the same read, and stop once a page has the count.
    const countBy = () => store.getState().communities.initiativeCountBy[ISSUE];
    assert.equal(countBy(), new Date(Date.parse(CLOSES_AT) + 25 * 3600_000).toISOString());
    store.dispatch(setInitiativeCounted(ISSUE));
    await new Promise((done) => setTimeout(done, 350));
    await read();
    assert.equal(countBy(), '');
    // After a reload the note this device kept says the same, whatever the lists read again (N2).
    const { noteCountSeen } = await server.ssrLoadModule('/src/services/countSeen.ts');
    noteCountSeen(ISSUE);
    server.moduleGraph.invalidateAll();
    const again = await server.ssrLoadModule('/src/store/slices/communitiesSlice.ts');
    const loaded = again.default(undefined, { type: 'loaded' });
    assert.equal(loaded.initiativeCountBy[ISSUE], '');
    const reread = again.default(loaded, again.setInitiativeStage({ initiativeId: ISSUE, stage: 'mandate', countBy: CLOSES_AT }));
    assert.equal(reread.initiativeCountBy[ISSUE], '');
  } finally {
    console.error = failures;
    await server.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
