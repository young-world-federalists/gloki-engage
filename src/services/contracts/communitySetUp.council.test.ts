// A members-only community whose creation was cut short between its two steps: its founder's app finishes it.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import { coded } from '../errorText.ts';

const ME = `0x${'d'.repeat(40)}`;
const OTHER = `0x${'e'.repeat(40)}`;
const MINE = { node: 'https://mine.test', profile: 'profile-1' };

let n = 0;
let id = '';
const ROOT = 'GlokiEngageCommunity.sol:GlokiEngageCommunity';
let functions: string[] = [];
let isSetUp = false;
let deployer = ME;
let failures: Error[] = [];
let sent: { method: string; values: Record<string, unknown>; quiet: boolean }[] = [];
let deployed: Record<string, unknown> = {};

(globalThis as { sessionStorage?: Storage }).sessionStorage = memoryStorage();
const real = globalThis.setTimeout;
globalThis.setTimeout = ((run: () => void) => real(run, 0)) as typeof setTimeout;
console.error = () => {};

beforeEach(() => {
  id = `0x${String(++n).padStart(64, 'a')}`;
  isSetUp = false;
  deployer = ME;
  functions = ['set_up', 'accept_invitation'];
  failures = [];
  sent = [];
  sessionStorage.clear();
});

const never = () => { throw new Error('not expected here'); };
const c = await loadStubbed<typeof import('./glokiEngageCommunity.ts')>('./glokiEngageCommunity.ts', import.meta.url, {
  '/ibc': {
    currentAgent: () => ME,
    publicRead: async () => { throw new Error('not expected here'); },
    myContracts: async () => [{ id, role: 'partner', pid: deployer, contract: ROOT, abis: { [ROOT]: functions.map((name) => ({ name })) } }],
    deploy: async (what: { args: Record<string, unknown> }) => { deployed = what.args; return id; },
    read: async () => {
      if (!isSetUp) throw coded('This community is for its members only', 'refused');
      return [true, '0x1'];
    },
    write: async (_: string, method: string, values: Record<string, unknown>, { quiet = false } = {}) => {
      sent.push({ method, values, quiet });
      const failure = failures.shift();
      if (failure) throw failure;
      if (isSetUp) throw coded('This community is already set up', 'refused');
      isSetUp = true;
    },
    join: never,
    leave: never,
  },
  '/contractSources': { COMMUNITY: {}, COMMUNITY_BEFORE: {} },
});
const create = () => c.createCommunityOnChain({ serverUrl: MINE.node, name: 'Name', description: 'What we do', profile: MINE.profile, membersOnly: true });
const away = () => coded('Failed to fetch', 'unreachable');

test('the deploy, which guests are sent, says the name alone', async () => {
  await create();
  assert.deepEqual(deployed, { name: 'Name', description: '', node: '', profile: '', members_only: true });
  assert.equal(sessionStorage.length, 0, 'nothing is kept once it is set up');
});

test('cut short, it is finished with what the founder wrote, and a pass that was never kept', async () => {
  failures = [away(), away(), away()];
  assert.equal(await create(), id);
  assert.equal(await c.lacksSetUp(id), true);
  assert.deepEqual(JSON.parse(sessionStorage.getItem(`gloki.draft.${id}.setUp`)!), { description: 'What we do', ...MINE });
  assert.equal(await c.finishSetUpQuietly(id, MINE), true);
  const last = sent.at(-1)!;
  assert.equal(last.quiet, true);
  assert.equal(last.values.description, 'What we do');
  assert.match(String(last.values.reader_pass), /^0x[0-9a-f]{64}$/);
  assert.equal(c.lostItsDescription(id), false);
  assert.equal(sessionStorage.length, 0);
});

test('without what the founder wrote it is finished all the same, and that is known', async () => {
  assert.equal(await c.finishSetUpQuietly(id, MINE), true);
  assert.deepEqual({ ...sent[0].values, reader_pass: '' }, { reader_pass: '', description: '', ...MINE });
  assert.equal(c.lostItsDescription(id), true);
});

test('a founder who said no is not asked again by itself', async () => {
  failures = [coded('the approval window was closed', 'dismissed')];
  await create();
  assert.equal(sent.length, 1);
});

test('one quiet try only; then the founder\'s own press', async () => {
  failures = [new Error('The call needs the user')];
  assert.equal(await c.finishSetUpQuietly(id, MINE), false);
  assert.equal(await c.finishSetUpQuietly(id, MINE), false);
  assert.equal(sent.length, 1);
  await c.finishSetUp(id, MINE);
  assert.equal(sent[1].quiet, false);
  assert.equal(await c.lacksSetUp(id), false);
});

test('a member whose copy is catching up sends nothing: someone else deployed it', async () => {
  deployer = OTHER;
  assert.equal(await c.finishSetUpQuietly(id, MINE), false);
  assert.equal(await c.lacksSetUp(id), false);
  assert.equal(sent.length, 0);
});

test('a community from before is never taken for one whose set-up was cut short', async () => {
  functions = ['let_in'];
  assert.equal(await c.lacksSetUp(id), false);
  assert.equal(await c.finishSetUpQuietly(id, MINE), false);
  assert.equal(sent.length, 0);
});

test('the notice of a late finish does not come back once it was dismissed', async () => {
  await c.finishSetUpQuietly(id, MINE);
  assert.equal(c.lostItsDescription(id), true);
  c.noticedLostDescription(id);
  assert.equal(c.lostItsDescription(id), false);
});
