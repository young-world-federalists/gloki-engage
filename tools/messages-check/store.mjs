// The browser's store (services/messages/store.ts) kept in memory, as the source of a module: each "browser" gets its own.
export const FAKE_STORE = `
export const emptyState = () => ({ root: null, device: null, alarm: null, pins: {}, peers: {}, threads: {}, requests: {}, asked: {}, outbox: [],
  notesVersion: 0, notes: null, copy: { contract: null, index: 0, cursor: 0 }, restored: null,
  toRestore: false, wantCopy: null, unpublished: null, olderHeld: [], names: {}, rows: 0 });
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
  const at = (r) => [r.thread.toLowerCase(), r.mine, r.seq].join(' ');
  for (const [i, row] of added.entries()) {
    // One row a place, as in the browser: a number is used up only by the first of a step.
    if (added.findIndex((r) => at(r) === at(row)) !== i) continue;
    const n = ++s.rows;
    if (!all.some((r) => at(r) === at(row))) all.push({ ...structuredClone(row), n });
  }
  held.set(a.toLowerCase(), JSON.parse(JSON.stringify(s)));
  return get(a);
};
export const readRows = async (a, thread, mine, from, to) => rows(a).filter((r) => r.thread === thread && r.mine === mine && r.seq >= from && r.seq <= to);
export const rowsAfter = async (a, n, limit) => rows(a).filter((r) => r.n > n).slice(0, limit);
export const forgetState = async (a) => { held.delete(a.toLowerCase()); texts.delete(a.toLowerCase()); };
export const snapshot = (a) => structuredClone([get(a), rows(a)]);
export const putBack = (a, [state, list]) => { held.set(a.toLowerCase(), structuredClone(state)); texts.set(a.toLowerCase(), structuredClone(list)); };
`;
