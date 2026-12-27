// Shared by the scripts here. The real engine.ts, loaded once per "browser" through Vite, with services/ibc.ts
// replaced by a client that signs with a test key on a local node, and the
// IndexedDB store by one in memory. Run: node run.mjs, and the others, one after the other
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { Ibc, addressOf, newP256Key, p256Signer, checksum, sourceHashOf } from '@ouripoupko/ibc';

const REPO = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
globalThis.__dm = {};

const FAKE_IBC = (who) => `
import { Ibc, checksum, sourceHashOf } from '@ouripoupko/ibc';
const P = () => globalThis.__dm['${who}'];
const c = () => P().ibc;
const err = (e) => { const m = e.message.replace(/^execution reverted: /, ''); const out = new Error(m);
  out.code = e.code ?? (/execution reverted/.test(e.message) ? 'refused' : /timed out|fetch/i.test(m) ? 'unreachable' : /no such|no public|no contract/i.test(m) ? 'not-found' : 'refused'); return out; };
export const currentAgent = () => checksum(c().agent);
export const myContracts = () => c().contracts();
const holds = async (id) => (await c().contracts()).some((x) => x.id === id);
export const writesSeen = (id) => P().writes.get(id) ?? 0;
export const onEvent = (l) => c().onEvent(l);
P().off?.();
P().off = c().onEvent((e) => { if (e.action === 'contract_write' && e.contract) P().writes.set(e.contract, writesSeen(e.contract) + 1); });
export const trustSources = async (list) => { P().trusts.push(list.map((x) => x.contractName)); P().untrusted = null; };
export const needsTrust = (e) => e?.code === 'untrusted';
const allowed = (method) => { if (P().untrusted?.(method)) throw Object.assign(new Error('needs the user'), { code: 'untrusted' }); };
export async function read(id, method, values = {}, { host } = {}) {
  P().log.push(['read', id, method]);
  try {
    const forged = (value) => (P().forge ? P().forge(method, value, values) : value);
    if (await holds(id)) return forged(await c().read(id, method, values));
    if (host) return forged(await Ibc.publicRead(host.server, host.agent, id, method, values));
  } catch (e) { throw err(e); }
  throw Object.assign(new Error('no such contract'), { code: 'not-found' });
}
export const publicRead = (host, id, method, values = {}) => Ibc.publicRead(host.server, host.agent, id, method, values);
export async function join(id, host, { source }, { guest = false } = {}) {
  if (await holds(id)) return;
  let request; const outcomes = [];
  const done = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('join timed out'), { code: 'unreachable' })), 30000);
    const look = () => { const e = outcomes.find((x) => x.request === request); if (e) { clearTimeout(t); off(); resolve(e); } };
    const off = c().onEvent((e) => { if (e.action === 'join_contract') { outcomes.push(e); look(); } });
    c().join(id, host.server, host.agent, { source, guest }).then((r) => { request = r?.request ?? r; look();
      const i = setInterval(async () => { if (guest && await holds(id)) { clearInterval(i); clearTimeout(t); off(); resolve({ reply: true }); } }, 300); setTimeout(() => clearInterval(i), 30000); }, reject);
  });
  const e = await done;
  if (e.reply !== true) throw Object.assign(new Error(e.reason || 'The join was refused'), { code: 'refused' });
}
export const leave = (id) => c().leave(id);
export async function write(id, method, values = {}, { guest, quiet } = {}) {
  if (quiet) allowed(method);
  if (guest && !(await holds(id))) await join(id, guest.host, guest, { guest: true });
  P().log.push(['write', id, method, quiet ? 'quiet' : 'open']);
  const fault = await P().fault?.(method);
  if (fault === 'lost') throw Object.assign(new Error('timed out'), { code: 'unreachable' });
  try {
    const reply = await c().write(id, method, values);
    P().writes.set(id, writesSeen(id) + 1);
    if (fault === 'timeout-after') throw Object.assign(new Error('timed out'), { code: 'unreachable' });
    return reply;
  } catch (e) { throw err(e); }
}
export async function deploy({ source, contractName, name, args, isPublic, quiet }) {
  if (quiet) allowed(contractName);
  const compiled = await c().compile(source, contractName);
  const id = await c().deploy({ name, ...compiled, constructor: args, source });
  if (isPublic) await c().setPublic(id, true);
  P().log.push(['deploy', id, contractName]);
  return id;
}
`;

const FAKE_STORE = `
export const emptyState = () => ({ root: null, device: null, alarm: null, pins: {}, peers: {}, threads: {}, requests: {}, asked: {}, outbox: [],
  notesVersion: 0, notes: null, copy: { contract: null, index: 0, cursor: 0 }, restored: null, rows: 0 });
const held = new Map();
const texts = new Map();
const get = (a) => structuredClone(held.get(a.toLowerCase()) ?? emptyState());
const rows = (a) => texts.get(a.toLowerCase()) ?? texts.set(a.toLowerCase(), []).get(a.toLowerCase());
export const loadState = async (a) => get(a);
export const updateState = async (a, fn) => {
  // As the real one may: once for nothing, then for good, from what is stored.
  fn(get(a), () => {});
  const s = get(a); const added = [];
  fn(s, (row) => added.push(row));
  const all = rows(a);
  for (const row of added) { const n = ++s.rows; if (!all.some((r) => r.thread === row.thread && r.mine === row.mine && r.seq === row.seq)) all.push({ ...structuredClone(row), n }); }
  held.set(a.toLowerCase(), JSON.parse(JSON.stringify(s)));
  return get(a);
};
export const readRows = async (a, thread, mine, from, to) => rows(a).filter((r) => r.thread === thread && r.mine === mine && r.seq >= from && r.seq <= to);
export const rowsAfter = async (a, n, limit) => rows(a).filter((r) => r.n > n).slice(0, limit);
export const forgetState = async (a) => { held.delete(a.toLowerCase()); texts.delete(a.toLowerCase()); };
export const snapshot = (a) => structuredClone([get(a), rows(a)]);
export const putBack = (a, [state, list]) => { held.set(a.toLowerCase(), structuredClone(state)); texts.set(a.toLowerCase(), structuredClone(list)); };
`;

const servers = [];
let n = 0;
async function browser(person) {
  const who = `${person.name}${n++}`;
  const P = { ibc: person.ibc, writes: new Map(), log: [], fault: null, forge: null, untrusted: null, trusts: [] };
  globalThis.__dm[who] = P;
  const server = await createServer({
    root: REPO, configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: 'fakes', enforce: 'pre',
      resolveId(source, importer) {
        if (!importer?.includes('/src/')) return null;
        if (/\/ibc$/.test(source) && source.startsWith('.')) return '\0ibc';
        if (source === './store') return '\0store';
        if (/\/dataMode$/.test(source)) return '\0mode';
        return null;
      },
      load(id) {
        if (id === '\0ibc') return FAKE_IBC(who);
        if (id === '\0store') return FAKE_STORE;
        if (id === '\0mode') return 'export const isDemoDataMode = () => false; export const communitiesForMode = (c) => c; export const setDemoDataMode = () => {};';
        return null;
      },
    }],
  });
  servers.push(server);
  const load = (p) => server.ssrLoadModule(p);
  // In a browser the module fetches its own file.
  await (await load('/src/services/messages/olm.ts')).loadOlm(readFileSync(`${REPO}/src/services/messages/olm/gloki_olm_bg.wasm`));
  return {
    P,
    m: await load('/src/services/messages/engine.ts'),
    community: await load('/src/services/contracts/glokiEngageCommunity.ts'),
    sources: await load('/src/services/contractSources.ts'),
    crypto: await load('/src/services/messages/crypto.ts'),
    card: await load('/src/services/people/card.ts'),
    ibc: await load('\0ibc').catch(() => null),
    store: await load('\0store'),
    inner: await load('/src/services/messages/inner.ts'),
  };
}

let pass = 0, fail = 0;
async function ok(label, fn) {
  if (process.env.ONLY && !new RegExp(`community|turn on$|marker|${process.env.ONLY}`).test(label)) return;
  try { await fn(); pass++; console.log('  ok  ', label); }
  catch (e) { fail++; console.log('  FAIL', label, e.message, e.stack?.split('\n').slice(1, 4).join(' | ')); }
}
const eq = (a, b, l = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${l} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, ms = 15000) { const end = Date.now() + ms; for (;;) { if (await fn()) return; if (Date.now() > end) throw new Error('never: ' + label); await wait(400); } }

async function person(name, node) {
  const key = await newP256Key();
  const ibc = await Ibc.connect(node, { agent: addressOf(key.publicKey), root: p256Signer(key) });
  await ibc.register();
  const p = { name, node, ibc, writes: new Map(), agent: checksum(ibc.agent) };
  p.b = await browser(p);
  const { DIGITAL_AGENT } = p.b.sources;
  const compiled = await ibc.compile(DIGITAL_AGENT.source, 'DigitalAgent');
  p.profile = await ibc.deploy({ name: 'unique-gloki-engage-digital-agent-contract', ...compiled, source: DIGITAL_AGENT.source,
    constructor: { display_name: name, photo: '', country: '', languages: ['en'], account_kind: '' } });
  await ibc.setPublic(p.profile, true);
  return p;
}

console.log('Setting up three people');
export const A = await person('Ada', 'http://localhost:2611');
export const B = await person('Ben', 'http://localhost:2612');
export const C = await person('Cyn', 'http://localhost:2613');
export let com;
await ok('a members-only community with all three', async () => {
  com = await A.b.community.createCommunityOnChain({ serverUrl: A.node, name: 'Closed', description: '', profile: A.profile, membersOnly: true });
  for (const p of [B, C]) {
    await A.b.community.letIn(com, p.agent);
    await p.b.community.joinCommunity({ contractId: com, host: { server: A.node, agent: A.agent }, serverUrl: p.node, profile: p.profile, edition: 2 });
  }
});

const turn = async (p, copy = false) => { const t = await p.b.m.turnOn(); await t.finish({ copy }); p.code = t.code; eq(await p.b.m.status(), 'on'); };
await ok('turn on', async () => { await turn(A); await turn(B, true); await turn(C); });
await ok('the marker is in the profile, after what was there', async () => {
  const languages = (await A.ibc.read(A.profile, 'get_profile')).languages;
  eq(languages.length, 2); eq(languages[0], 'en'); if (!languages[1].startsWith('x-gloki-card:1:0x')) throw new Error(languages[1]);
});

const texts = async (x, peer) => (await x.b.m.readConversation(peer.agent)).lines.map((l) => (l.kind === 'message' ? l.text + (l.delivery === 'sent' ? '' : ` (${l.delivery})`) : l.kind));
const nothingWaiting = (x, peer) => until(async () => !(await texts(x, peer)).some((t) => t.includes('(')), 'delivered');
const byAddress = (x, y) => [x, y].sort((p, q) => (p.agent.toLowerCase() < q.agent.toLowerCase() ? -1 : 1));
/** A new member of the community, with messages on. */
async function member(name, node, copy = false) {
  const p = await person(name, node);
  await A.b.community.letIn(com, p.agent);
  await p.b.community.joinCommunity({ contractId: com, host: { server: A.node, agent: A.agent }, serverUrl: p.node, profile: p.profile, edition: 2 });
  await turn(p, copy);
  return p;
}
async function done() {
  console.log(`\n${pass} passed, ${fail} failed`);
  for (const s of servers) await s.close().catch(() => {});
  process.exit(fail ? 1 : 0);
}
export { browser, person, member, ok, eq, wait, until, turn, texts, nothingWaiting, byAddress, done };
