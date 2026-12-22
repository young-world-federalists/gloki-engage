// The person a signed-out visitor is in the sample round (docs/DEMO_MODE.md):
// VIEWER, the invented Sam Holm. Only the demo's screens ever see this user.
// It is never put into the app's own store, never written to the browser's
// storage, and has no node, so nothing that asks a server can use it: every
// real call takes the signed-in person from the app's own store or the node
// session, and both stay empty. Pure.
import type { RootState } from '../../../store';
import { VIEWER } from './people.ts';

export const VISITOR_USER: Readonly<RootState['user']> = Object.freeze({
  publicKey: VIEWER,
  serverUrl: null,
  digitalAgentProfile: null,
  digitalAgentContractId: null,
  digitalAgentProfileChecked: true,
  contracts: [],
  loading: false,
  error: null,
});
