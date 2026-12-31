// Several people and browsers in one process, with no node: the real engine.ts, card.ts, copy.ts and Olm module over
// the four contracts written again here in JavaScript, after sol/*.sol. A person's node can be `down`: every call to
// it then fails as it does through services/ibc.ts, and a browser can be `offline`. For src/services/messages/engine.test.ts.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { FAKE_STORE } from './store.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
export const net = (globalThis.__gm = { contracts: new Map(), down: new Set(), people: new Map(), browsers: {}, unread: new Set(), fail: null, before: null, after: null, slow: null, n: 1 });

const now = () => Math.floor(Date.now() / 1000);
const refuse = (message = 'Refused') => { throw Object.assign(new Error(message), { code: 'refused' }); };
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

const CONTRACTS = {
  PersonCard: (owner) => {
    const s = { about: '', links: [], key: '0x', inbox: '', notesVersion: 0, notes: '0x', device: '0x', deviceVersion: 0, since: 0 };
    const setDevice = (next, record) => {
      if (next !== s.deviceVersion + 1) refuse('The device has changed');
      if (record !== '0x' && s.device.slice(16, 80) !== record.slice(16, 80)) s.since = now();
      s.deviceVersion = next; s.device = record;
    };
    return {
      s,
      set_page: (_, a) => { s.about = a.text; s.links = a.urls; },
      set_messages: (_, a) => { setDevice(a.next, a.deviceRecord); s.key = a.record; s.inbox = a.box; },
      set_device: (_, a) => { if (s.key === '0x') refuse('Not a device record'); setDevice(a.next, a.deviceRecord); },
      put_notes: (_, a) => { if (a.next !== s.notesVersion + 1) refuse('The notes have changed'); s.notesVersion = a.next; s.notes = a.sealedNotes; },
      get_card: () => [owner, s.about, s.links, s.key, s.inbox, s.device],
      get_device: () => [s.deviceVersion, s.since],
      get_notes: () => [s.notesVersion, s.notes],
    };
  },
  Inbox: (owner) => {
    const s = { open: true, serial: 0, slots: [] };
    return {
      s,
      introduce: (who, a) => {
        if (!s.open || same(who, owner) || (a.data.length - 2) / 2 > 8192) return;
        const entry = { from: who, at: now(), serial: ++s.serial, data: a.data };
        const i = s.slots.findIndex((x) => same(x.from, who));
        if (i < 0) s.slots.push(entry); else s.slots[i] = entry;
      },
      set_open: (_, a) => { s.open = a.on; },
      get_state: () => [s.serial, s.slots.length, s.open],
      get_intros: (_, a) => s.slots.slice(a.from, a.from + a.limit),
    };
  },
  Conversation: (host, { peer, thread, epoch1, first }) => {
    const s = { epochs: [epoch1], messages: [], counts: {} };
    const add = (who, seq, envelope) => {
      const k = who.toLowerCase();
      if (seq !== (s.counts[k] ?? 0) + 1 || parseInt(envelope.slice(14, 22), 16) !== s.epochs.length) refuse();
      s.counts[k] = seq;
      s.messages.push({ sender: who, seq, at: now(), envelope });
    };
    add(peer, 1, first);
    return {
      s,
      send: (who, a) => add(who, a.seq, a.envelope),
      new_epoch: (_, a) => { if (a.n !== s.epochs.length + 1) refuse(); s.epochs.push(a.record); },
      get_state: () => [host, peer, thread, s.epochs.length, s.counts[host.toLowerCase()] ?? 0, s.counts[peer.toLowerCase()] ?? 0, s.messages.length],
      get_epochs: (_, a) => s.epochs.slice(a.from, a.from + a.limit),
      get_messages: (_, a) => s.messages.slice(a.from, a.from + a.limit),
    };
  },
  Backup: (_owner, { key }) => {
    const s = { open: true, chunks: [] };
    return {
      s,
      set_open: (_, a) => { s.open = a.on; },
      add: (_, a) => { if (!s.open || a.index !== s.chunks.length) refuse(); s.chunks.push(a.chunk); },
      get_state: () => [key, s.chunks.length, s.open],
      get_chunks: (_, a) => s.chunks.slice(a.from, a.from + a.limit),
    };
  },
};

/** A call to a node that is down: the caller's own fails in the browser, another's is told of by the caller's node. */
net.up = (me, owner) => {
  if (net.down.has(me)) throw Object.assign(new Error('timed out'), { code: 'unreachable' });
  if (net.down.has(owner)) throw new Error('no host answered: host http://localhost:1: connect: connection refused');
};
net.call = (me, id, method, values) => {
  const c = net.contracts.get(id);
  if (!c) throw Object.assign(new Error('no such contract'), { code: 'not-found' });
  net.up(me, c.owner);
  net.fail?.(me, method, values);
  return structuredClone(c.api[method](me, values));
};
net.deploy = (me, name, args) => {
  net.up(me, me);
  const id = `0x${(0xabc000 + net.n++).toString(16).padStart(64, '0')}`;
  net.contracts.set(id, { owner: me, name, api: CONTRACTS[name](me, args) });
  net.people.get(me).held.set(id, 'partner');
  return id;
};
net.tell = (id) => {
  for (const b of Object.values(net.browsers)) {
    // Whoever is offline does not hear of it.
    if (!net.people.get(b.me).held.has(id) || net.down.has(b.me) || b.offline) continue;
    b.writes.set(id, (b.writes.get(id) ?? 0) + 1);
    b.onEvent.forEach((l) => l({ action: 'contract_write', contract: id }));
  }
};

const IBC = (who) => `
const net = globalThis.__gm; const b = () => net.browsers['${who}'];
const online = () => { if (b().offline) throw Object.assign(new Error('Failed to fetch'), { code: 'unreachable' }); };
export const checksum = (x) => x;
export const currentAgent = () => b().me;
export const myContracts = async () => [...net.people.get(b().me).held].map(([id, role]) => ({ id, role, contract: 'x:' + net.contracts.get(id).name }));
export const writesSeen = (id) => b().writes.get(id) ?? 0;
export const onEvent = (l) => { b().onEvent.push(l); return () => {}; };
export const onStreamStatus = (l) => { b().onStatus.push(l); l('open'); return () => {}; };
export const trustSources = async () => {};
export const needsTrust = () => false;
export const read = async (id, method, values = {}) => { online(); await net.slow?.(b().me, net.contracts.get(id).owner); return net.call(b().me, id, method, values); };
export const join = async (id) => { online(); net.up(b().me, net.contracts.get(id).owner); net.people.get(b().me).held.set(id, 'guest'); };
export const leave = async (id) => { net.people.get(b().me).held.delete(id); };
export const write = async (id, method, values = {}, { guest } = {}) => {
  online();
  if (guest && !net.people.get(b().me).held.has(id)) await join(id);
  await net.before?.(b().me, method);
  const reply = net.call(b().me, id, method, values);
  net.tell(id);
  net.after?.(b().me, method, values);
  return reply;
};
export const deploy = async ({ contractName, args }) => { online(); const id = net.deploy(b().me, contractName, args); net.after?.(b().me, 'deploy ' + contractName, args); return id; };
`;
const COMMUNITY = `
const net = globalThis.__gm;
const asked = (id) => { if (net.unread.has(id)) throw Object.assign(new Error('timed out'), { code: 'unreachable' }); };
export const isGlokiEngageCommunityContract = (c) => c.contract === 'x:Community';
export const communityAccess = async (id) => { asked(id); return { membersOnly: true }; };
export const getCommunityDetails = async () => ({ name: 'Closed' });
export const getCommunityMembers = async (id) => { asked(id); return net.contracts.get(id).members.map((me) => ({ agent: me, address: 'node of ' + me, profile: 'p' + me })); };
`;
const PROFILE = (who) => `
const net = globalThis.__gm; const me = () => net.browsers['${who}'].me;
export const findOwnProfileId = async () => 'p' + me();
export const readProfileLanguages = async (id) => { if (net.browsers['${who}'].offline) throw Object.assign(new Error('Failed to fetch'), { code: 'unreachable' }); net.up(me(), id.slice(1)); return net.people.get(id.slice(1)).languages; };
export const setProfileMarker = async (id, card) => { net.fail?.(me(), 'set_profile', { card }); net.people.get(id.slice(1)).languages = ['x-gloki-card:1:' + card]; };
`;

/** The members-only community of these people. */
export function community(id, members) {
  net.contracts.set(id, { owner: null, name: 'Community', members, api: {} });
  for (const me of members) {
    if (!net.people.has(me)) net.people.set(me, { held: new Map(), languages: [] });
    net.people.get(me).held.set(id, 'partner');
  }
}

const servers = [];
export async function browser(me) {
  const who = `b${servers.length}`;
  net.browsers[who] = { me, writes: new Map(), onEvent: [], onStatus: [], offline: false };
  const fakes = {
    '\0ibc': IBC(who), '\0store': FAKE_STORE, '\0community': COMMUNITY, '\0profile': PROFILE(who),
    '\0mode': 'export const isDemoDataMode = () => false;',
  };
  const server = await createServer({
    root: REPO, configFile: false, logLevel: 'silent', appType: 'custom', optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    plugins: [{
      name: 'fakes', enforce: 'pre',
      resolveId(source, importer) {
        if (!importer?.includes('/src/')) return null;
        if (source === '@ouripoupko/ibc' || (source.startsWith('.') && /\/ibc$/.test(source))) return '\0ibc';
        if (source === './store') return '\0store';
        if (/\/dataMode$/.test(source)) return '\0mode';
        if (/\/glokiEngageCommunity$/.test(source)) return '\0community';
        if (/\/digitalAgentContract$/.test(source)) return '\0profile';
        return null;
      },
      load: (id) => fakes[id] ?? null,
    }],
  });
  servers.push(server);
  const load = (path) => server.ssrLoadModule(path);
  await (await load('/src/services/messages/olm.ts')).loadOlm(readFileSync(`${REPO}/src/services/messages/olm/gloki_olm_bg.wasm`));
  return {
    me,
    at: net.browsers[who],
    m: await load('/src/services/messages/engine.ts'),
    card: await load('/src/services/people/card.ts'),
    store: await load('\0store'),
  };
}
export const closeAll = () => Promise.all(servers.map((s) => s.close()));
