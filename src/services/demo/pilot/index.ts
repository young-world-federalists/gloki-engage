// The pilot round's demo layer (W3). The pilot facade (src/services/pilot/index.ts)
// is its only caller for data; the demo's phase switch
// (src/components/pilot/demo/DemoPhaseSwitch.tsx) uses the phase functions.
// Nothing here goes through the demo router or the demo contract registry, so
// the seeded demo communities are not disturbed. Demo ids start with `demo-`.
//
// people.ts and content.ts are the sample round's words, model.ts makes its
// ballots, sampleRound.ts is the whole of it as data, state.ts keeps it.
export * as round from './round.ts';
export * as twoBallots from './twoBallots.ts';
export * as record from './record.ts';
export { DEMO_PHASES, DEMO_RECORD, DEMO_ROUND, getDemoPhase, jumpToPhase, resetDemoRound, setDemoPhase, setDemoVisitor } from './state.ts';
export { VIEWER_NAME } from './people.ts';
export { VISITOR_USER } from './visitor.ts';
export type { DemoPhase } from './state.ts';
