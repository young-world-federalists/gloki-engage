import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

interface PreferencesState {
  /** Whose they are; null while no one is signed in. */
  agent: string | null;
  starred: string[];
  hidden: string[];
}

// Before 29 Dec 2026 one entry served everyone on this browser. It goes to the first person who signs in.
// On a shared device that may be someone else than the one who made it. Chosen on purpose: moving it only for
// a kept session would lose the stars of everyone who is signed out at the update. It happens once.
const SHARED_KEY = 'communityPreferences';
const keyFor = (agent: string) => `${SHARED_KEY}:${agent.toLowerCase()}`;

const idsIn = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);

function loadFromStorage(agent: string | null): PreferencesState {
  if (!agent) return { agent: null, starred: [], hidden: [] };
  try {
    let raw = localStorage.getItem(keyFor(agent));
    const shared = localStorage.getItem(SHARED_KEY);
    if (shared !== null) {
      if (raw === null) {
        localStorage.setItem(keyFor(agent), shared);
        raw = shared;
      }
      localStorage.removeItem(SHARED_KEY);
    }
    const parsed = JSON.parse(raw ?? '{}') as { starred?: unknown; hidden?: unknown } | null;
    return { agent, starred: idsIn(parsed?.starred), hidden: idsIn(parsed?.hidden) };
  } catch {
    // corrupted data, or storage blocked
    return { agent, starred: [], hidden: [] };
  }
}

function saveToStorage(state: PreferencesState) {
  if (!state.agent) return;
  try {
    localStorage.setItem(keyFor(state.agent), JSON.stringify({ starred: state.starred, hidden: state.hidden }));
  } catch {
    // storage blocked or full: kept until the page is closed
  }
}

const preferencesSlice = createSlice({
  name: 'preferences',
  initialState: loadFromStorage(null),
  reducers: {
    /** Another person, or no one, is signed in: their own stars and hidden communities. */
    hydratePreferences: (_state, action: PayloadAction<{ agent: string | null }>) => loadFromStorage(action.payload.agent),
    toggleStar(state, action: PayloadAction<string>) {
      const id = action.payload;
      const idx = state.starred.indexOf(id);
      if (idx >= 0) {
        state.starred.splice(idx, 1);
      } else {
        state.starred.push(id);
      }
      saveToStorage(state);
    },
    toggleHide(state, action: PayloadAction<string>) {
      const id = action.payload;
      const idx = state.hidden.indexOf(id);
      if (idx >= 0) {
        state.hidden.splice(idx, 1);
      } else {
        state.hidden.push(id);
      }
      saveToStorage(state);
    },
    unhide(state, action: PayloadAction<string>) {
      const id = action.payload;
      const idx = state.hidden.indexOf(id);
      if (idx >= 0) {
        state.hidden.splice(idx, 1);
        saveToStorage(state);
      }
    },
  },
});

export const { hydratePreferences, toggleStar, toggleHide, unhide } = preferencesSlice.actions;
export default preferencesSlice.reducer;
