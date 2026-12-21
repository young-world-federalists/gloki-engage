// The pilot round's demo layer (W3). The pilot facade (src/services/pilot/index.ts)
// is its only caller; nothing here goes through the demo router or the demo
// contract registry, so the seeded demo communities are not disturbed. Demo
// ids start with `demo-`.
export * as round from './round';
export * as twoBallots from './twoBallots';
export * as record from './record';
