import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';
import { getContracts } from '../../services/api';
import type { IContract } from '../../services/interfaces';
import { isUnreachable } from '../../services/errorText';
import { withTimeLimit } from '../../utils/timeLimit';
import type { RootState } from '../index';
import {
  findDigitalAgentContract,
  readDigitalAgentProfile,
  type DigitalAgentProfileFields,
} from '../../components/identity/agent/digitalAgentContract';

// Interfaces from contractsSlice

// Complete user state
interface UserState {
  // Authentication
  publicKey: string | null;
  serverUrl: string | null;
  
  // User data
  // The gloki-engage Digital Agent's own profile, read fresh from its real
  // contract on every login (see fetchContracts); nothing about it is cached in
  // localStorage. Once checked, a null profile means that the node answered and
  // the agent has not onboarded yet. A read that failed never looks like that.
  digitalAgentProfile: DigitalAgentProfileFields | null;
  digitalAgentContractId: string | null;
  // False until the server has said (found or not found) at least once for the CURRENT identity. App.tsx's RootRoute
  // shows a spinner while this is false, rather than guessing — onboarding
  // vs. skip is a server-driven decision, never shown before it's known.
  digitalAgentProfileChecked: boolean;

  // Contracts
  contracts: IContract[];

  // UI state
  loading: boolean;
  error: string | null;
}

const initialState: UserState = {
  // Authentication
  publicKey: null,
  serverUrl: null,

  // User data
  digitalAgentProfile: null,
  digitalAgentContractId: null,
  digitalAgentProfileChecked: false,

  // Contracts
  contracts: [],

  // UI state
  loading: false,
  error: null,
};

// Loads the signed-in agent's contracts and profile. The node already knows
// the agent: it registered on the node's own page when it signed in.
export const initializeUser = createAsyncThunk(
  'user/initializeUser',
  async (_, { dispatch, rejectWithValue }) => {
    const result = await dispatch(fetchContracts());
    if (fetchContracts.rejected.match(result)) return rejectWithValue(result.payload);
    return null;
  }
);

/** How long the node may take to answer with the person's profile: the loading screen waits for it. */
const PROFILE_ANSWERS_WITHIN_MS = 20_000;

// Fetch contracts (for refreshing)
export const fetchContracts = createAsyncThunk(
  'user/fetchContracts',
  async (_, { dispatch, getState, rejectWithValue }) => {
    const { publicKey, serverUrl } = (getState() as RootState).user;

    if (!publicKey || !serverUrl) {
      return rejectWithValue('Missing publicKey or serverUrl');
    }
    // An answer that comes after the person changed is not about the one here now.
    const stillThem = () => (getState() as RootState).user.publicKey === publicKey;

    try {
      const contracts = (await getContracts({ publicKey })) || [];
      if (!stillThem()) return rejectWithValue('Signed out meanwhile');

      // Store contracts in Redux state first
      dispatch(userSlice.actions.setContracts(contracts));

      // Check the real server, every login, for this agent's own profile
      // contract. RootRoute, the join page and the pilot's invite page send a
      // person with no profile to the welcome steps, which make a new one. So
      // "has none" is said only when the list arrived and holds no profile
      // contract. "Could not read it" is something else: what was known stays,
      // and on the first load the whole load fails, as when the list does.
      const profileContract = findDigitalAgentContract(contracts);
      if (!profileContract) {
        dispatch(setDigitalAgentProfile({ profile: null, contractId: null }));
        return contracts;
      }
      const which = { serverUrl, publicKey, contractId: profileContract.id };
      try {
        // Their own copy, or else the public one, for a node that would have to ask them first.
        // A node that hangs is given up both times: "could not read it", never "has none".
        const profile = await readDigitalAgentProfile({ ...which, limitMs: PROFILE_ANSWERS_WITHIN_MS })
          .catch(() => withTimeLimit(readDigitalAgentProfile({ ...which, publicly: true }), PROFILE_ANSWERS_WITHIN_MS));
        if (stillThem()) dispatch(setDigitalAgentProfile({ profile, contractId: profileContract.id }));
      } catch (error) {
        console.error('[fetchContracts] Failed to read digital agent profile contract:', error);
        if (!stillThem()) return rejectWithValue('Signed out meanwhile');
        const known = (getState() as RootState).user;
        // The session is good, so it is kept (contexts/AuthContext.tsx): a reload tries again.
        if (!known.digitalAgentProfileChecked) return rejectWithValue(`unreachable: could not read the profile: ${String(error)}`);
        dispatch(setDigitalAgentProfile({ profile: known.digitalAgentProfile, contractId: profileContract.id }));
      }
      return contracts;
    } catch (error) {
      return rejectWithValue(isUnreachable(error) ? `unreachable: ${String(error)}` : String(error));
    }
  }
);

const userSlice = createSlice({
  name: 'user',
  initialState,
  reducers: {
    setCurrentUser: (state, action: PayloadAction<{ publicKey: string; serverUrl: string } | null>) => {
      if (action.payload) {
        state.publicKey = action.payload.publicKey;
        state.serverUrl = action.payload.serverUrl;
      } else {
        state.publicKey = null;
        state.serverUrl = null;
      }
      // A (re)set identity means whatever we knew about the PREVIOUS
      // identity's profile no longer applies — don't let RootRoute act on
      // stale data from a different agent while the new check is pending.
      state.digitalAgentProfile = null;
      state.digitalAgentContractId = null;
      state.digitalAgentProfileChecked = false;
    },
    setContracts: (state, action: PayloadAction<IContract[]>) => {
      state.contracts = action.payload;
    },
    setDigitalAgentProfile: (
      state,
      action: PayloadAction<{ profile: DigitalAgentProfileFields | null; contractId: string | null }>,
    ) => {
      state.digitalAgentProfile = action.payload.profile;
      state.digitalAgentContractId = action.payload.contractId;
      state.digitalAgentProfileChecked = true;
    },
    clearUser: (state) => {
      state.publicKey = null;
      state.serverUrl = null;
      state.digitalAgentProfile = null;
      state.digitalAgentContractId = null;
      state.digitalAgentProfileChecked = false;
      state.contracts = [];
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    // Initialize user
    builder
      .addCase(initializeUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(initializeUser.fulfilled, (state) => {
        state.loading = false;
        // initializeUser returns null, so no payload to process
      })
      .addCase(initializeUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      
      // Fetch contracts
      .addCase(fetchContracts.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchContracts.fulfilled, (state, action) => {
        state.loading = false;
        state.contracts = action.payload;
      })
      .addCase(fetchContracts.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
  },
});

export const { setCurrentUser, setDigitalAgentProfile, clearUser } = userSlice.actions;
export default userSlice.reducer;
