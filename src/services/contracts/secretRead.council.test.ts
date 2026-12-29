// The real issue adapter against a stand-in node: a secret ballot that does not answer is "unread", never an
// empty vote, and what a result needs comes from one reading. (H8-2, H8-4, H4-12; vite loads the modules in memory.)
//   node --test src/services/contracts/secretRead.council.test.ts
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
const node: { read: (contract: string, method: string) => Promise<unknown>; publicRead: () => Promise<unknown> } = {
  async read(_contract, method) {
    if (method !== 'get_overview') throw new Error(`unexpected ${method}`);
    return { stage: 'vote', properties: [{ key: 'secret_ballot', value: JSON.stringify({ contract: BALLOT, server: 'http://localhost:2', agent: HOST, poll: 1 }) }] };
  },
  publicRead: async () => { throw new Error('429 too many requests'); },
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

test('a ballot that does not answer is unread, not a vote nobody voted in', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'gloki-vite-'));
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, envFile: false, cacheDir, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
    define: { 'import.meta.env.VITE_BALLOT_NETWORK': JSON.stringify(JSON.stringify({ chain: {}, boxes: ['http://localhost:1'] })) },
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
    const { hostedContract } = await server.ssrLoadModule('/src/services/contractHosts.ts');
    const { secretCountOf, countState } = await server.ssrLoadModule('/src/services/pathway/secretCount.ts');
    registerInitiativeHost(ISSUE, 'http://localhost:1', HOST);
    const config = await hostedContract(ISSUE).read({ name: 'get_config', values: {} });
    assert.equal(config.count, 'unread');
    assert.equal(config.status, 'closed'); // and never open
    assert.equal(countState(secretCountOf(config, true)), 'unread');
  } finally {
    console.error = failures;
    await server.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
