import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';
import {
  getPartners,
  getAllPeople,
  getProperties,
  getCollaborations,
  getActiveMembers,
  type Collaboration,
} from '../../services/contracts/community';
import { contractRead, type ContractResult } from '../../services/api';
import type { IMethod, IContract } from '../../services/interfaces';
import type { IProfile, IPartner } from '../../services/interfaces';
import { getProfile } from '../../services/contracts/gloki';
import {
  getCommunityDetails,
  getCommunityMembers,
  getInitiativeRefs,
  isGlokiEngageCommunityContract,
} from '../../services/contracts/glokiEngageCommunity';
import { registerInitiativeHost } from '../../services/contracts/glokiEngageInitiative';
import { readDigitalAgentProfile } from '../../components/identity/agent/digitalAgentContract';
import { isDemoDataMode } from '../../services/dataMode';
import { timetableOf, type Timetable } from '../../services/pathway/shortPath';
import { lookForDatesIn, orLater, stageAndClose, type VoteClose } from '../../services/issueReads';
import { safePhoto } from '../../utils/safePhoto';
import type { RootState } from '../index';
import { rememberPerson } from '../../services/people/pointers';

// Gloki's `timestamp()` returns a packed digit string: YYYYMMDDHHMMSS +
// fractional digits. Parsed only far enough to sort correctly, not for
// true epoch-ms precision.
function parseGlokiTimestamp(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string' || !/^\d{14,}$/.test(raw)) return 0;
  const parsed = Number(raw.slice(0, 14));
  return Number.isNaN(parsed) ? 0 : parsed;
}

// Communities state
interface CommunitiesState {
  error: string | null;
  communityProperties: Record<string, ContractResult>;
  communityMembers: Record<string, string[]>; // contractId -> array of member public keys
  communityActiveMembers: Record<string, number>; // contractId -> active member count (last N days)
  initiativeStages: Record<string, string>; // initiativeContractId -> stage ('problem' | 'discussion' | 'proposals' | 'vote' | 'mandate' | '_unknown')
  initiativeShort: Record<string, boolean>; // initiativeContractId -> it carries a timetable (three steps, not five); absent until its properties were read
  initiativeTimetables: Record<string, Timetable>; // initiativeContractId -> a short issue's dates, as last read with its stage
  initiativeCloses: Record<string, VoteClose | null>; // initiativeContractId -> an open vote's closing time, as last read with its stage
  initiativeTallies: Record<string, { up: number; down: number; total: number }>; // initiativeContractId -> problem-vote tally
  communityTasks: Record<string, Record<string, boolean>>; // contractId -> agentId -> approval status
  communityNominates: Record<string, string[]>; // contractId -> array of candidate public keys
  communityCollaborations: Record<string, Collaboration[]>; // contractId -> collaborations list (real gloki-engage communities populate this too — see fetchCollaborations)
  collaborationsMissing: Record<string, string[]>; // contractId -> issues the community lists that did not load, and are not in its collaborations
  profiles: Record<string, IProfile>; // memberPublicKey -> IProfile (across all communities)
  loading: boolean;
  membersLoading: Record<string, boolean>; // contractId -> loading status for members
  collaborationsLoading: Record<string, boolean>; // contractId -> loading status for collaborations
}

const initialState: CommunitiesState = {
  error: null,
  communityProperties: {},
  communityMembers: {},
  communityActiveMembers: {},
  initiativeStages: {},
  initiativeShort: {},
  initiativeTimetables: {},
  initiativeCloses: {},
  initiativeTallies: {},
  communityTasks: {},
  communityNominates: {},
  communityCollaborations: {},
  collaborationsMissing: {},
  profiles: {},
  loading: false,
  membersLoading: {},
  collaborationsLoading: {},
};

// Async thunks for community data (will be used in community pages)
export const fetchCommunityProperties = createAsyncThunk(
  'communities/fetchCommunityProperties',
  async (args: { serverUrl: string; publicKey: string; contractId: string }) => {
    const result = await getProperties(
      args.serverUrl,
      args.publicKey,
      args.contractId,
    );
    return { contractId: args.contractId, properties: result };
  }
);

// Real counterpart to fetchCommunityProperties, for communities deployed
// through glokiEngageCommunity.ts (contract === GLOKI_ENGAGE_COMMUNITY_CONTRACT).
// Writes into the SAME communityProperties[contractId] slot so consumers
// (Communities.tsx) don't need to know which kind of community they're
// reading — `description`/`createdAt` just show up either way.
export const fetchGlokiEngageCommunityDetails = createAsyncThunk(
  'communities/fetchGlokiEngageCommunityDetails',
  async (args: { serverUrl: string; publicKey: string; contractId: string }) => {
    const details = await getCommunityDetails(args);
    return { contractId: args.contractId, properties: details ?? {} };
  }
);

const NO_PROFILE: IProfile = { firstName: '', lastName: '', userPhoto: '', userBio: '', country: '' };

export const fetchMemberProfile = createAsyncThunk(
  'communities/fetchMemberProfile',
  async (args: { memberServerUrl: string; memberPublicKey: string; memberContractId: string; memberAgent: string }) => {
    const { memberServerUrl, memberPublicKey, memberContractId, memberAgent } = args;
    rememberPerson(memberAgent, { node: memberServerUrl, profile: memberContractId });

    if (!isDemoDataMode()) {
      // A member's Digital Agent profile: their public copy, on their own node.
      const real = await readDigitalAgentProfile({
        serverUrl: memberServerUrl,
        publicKey: memberPublicKey,
        contractId: memberContractId,
      });
      const profile: IProfile = real
        ? { ...NO_PROFILE, displayName: real.displayName, userPhoto: safePhoto(real.photo), country: real.country, ...(real.accountKind ? { accountKind: real.accountKind } : {}) }
        : NO_PROFILE;
      return { memberAgent, profile };
    }

    const profile = await getProfile(
      memberServerUrl,
      memberPublicKey,
      memberContractId,
    );

    // The same photo rule on the demo layer: a picture held in the profile, never a web address.
    const shown = (profile ?? NO_PROFILE) as IProfile;
    return { memberAgent, profile: { ...shown, userPhoto: safePhoto(shown.userPhoto) } };
  }
);

// For a real gloki-engage community, reads its own list of initiative refs
// ({address, agent, contract}) and each ref's details+roles — an initiative
// may live on a different member's server than the community itself, so
// every ref is read in parallel rather than one at a time. Mapped into the
// same Collaboration shape the demo path already produces, so ActivityCard
// and everything downstream of it need no changes at all.
// An issue the community lists but that does not answer this time keeps the
// entry `previous` holds for it: a re-read (any community write triggers one)
// must not take a card away from under someone typing in it. One with no such
// entry is named in `missing`, so the page can say so; one whose node is only slow
// (services/issueReads.ts) is handed to `late` when it answers.
async function fetchGlokiEngageCollaborations(
  contractId: string,
  previous: () => Collaboration[] | undefined,
  late: (issue: Collaboration) => void,
): Promise<{ collaborations: Collaboration[]; missing: string[] }> {
  const refs = await getInitiativeRefs(contractId);
  // An initiative lives on its creator's node: reads go to the creator's
  // public copy, and a member's first write joins it as a guest.
  refs.forEach((ref) => registerInitiativeHost(ref.contract, ref.address, ref.agent, contractId));

  const readIssue = async (ref: (typeof refs)[number]): Promise<Collaboration | null> => {
    const [details, roles] = await Promise.all([
      contractRead({
        serverUrl: ref.address,
        publicKey: ref.agent,
        contractId: ref.contract,
        method: { name: 'get_details', values: {} } as IMethod,
      }),
      contractRead({
        serverUrl: ref.address,
        publicKey: ref.agent,
        contractId: ref.contract,
        method: { name: 'get_roles', values: {} } as IMethod,
      }),
    ]);
    if (!details) return null;
    // "title"/"description" here are the Collaboration/ActivityCard
    // field names — they map onto the contract's own description
    // (short label) / explanation (long body), matching the field
    // mapping already established in CreateInitiativePage.tsx.
    return {
      id: ref.contract,
      type: 'initiative',
      title: details.description ?? '',
      description: details.explanation ?? '',
      author: (roles && roles.author) || details.author || '',
      coAuthors: Array.isArray(roles?.coAuthors) ? roles.coAuthors.filter((id: unknown): id is string => typeof id === 'string') : [],
      createdAt: parseGlokiTimestamp(details.createdAt),
      hostServer: ref.address,
      hostAgent: ref.agent,
    };
  };

  const items = await Promise.all(
    refs.map(async (ref): Promise<Collaboration | null> => {
      const answer = await orLater(readIssue(ref), (issue) => {
        if (issue) late(issue);
      }).catch(() => null);
      return answer?.value ?? previous()?.find((c) => c.id === ref.contract) ?? null;
    }),
  );

  return {
    collaborations: items.filter((item): item is Collaboration => item !== null),
    missing: refs.filter((_, i) => items[i] === null).map((ref) => ref.contract),
  };
}

export const fetchCollaborations = createAsyncThunk(
  'communities/fetchCollaborations',
  async (args: { serverUrl: string; publicKey: string; contractId: string }, { getState, dispatch }) => {
    const { serverUrl, publicKey, contractId } = args;
    const community = (getState() as RootState).user.contracts.find((c: IContract) => c.id === contractId);

    let collaborations: Collaboration[];
    let missing: string[] = [];
    if (community && isGlokiEngageCommunityContract(community)) {
      ({ collaborations, missing } = await fetchGlokiEngageCollaborations(
        contractId,
        () => (getState() as RootState).communities.communityCollaborations[contractId],
        (issue) => dispatch(lateCollaboration({ contractId, issue })),
      ));
    } else {
      const result = await getCollaborations(serverUrl, publicKey, contractId);
      collaborations = Array.isArray(result) ? result : [];
    }

    return { contractId, collaborations, missing };
  },
);

interface StageRead {
  initiativeId: string;
  stage: string;
  short?: boolean;
  timetable?: Timetable | null;
  close?: VoteClose | null;
}

async function readStage(args: { serverUrl: string; publicKey: string; initiativeId: string }): Promise<StageRead> {
  const ask = (name: string) =>
    contractRead({
      serverUrl: args.serverUrl,
      publicKey: args.publicKey,
      contractId: args.initiativeId,
      method: { name, values: {} } as IMethod,
    });
  // Asked in one moment: on a real issue the two are one overview read. Either may fail alone.
  const [stageRead, properties] = await Promise.allSettled([ask('get_stage'), ask('get_properties')]);
  const held: unknown = properties.status === 'fulfilled' ? properties.value : null;
  const known = !!held && typeof held === 'object' && !Array.isArray(held);
  const timetable = known ? timetableOf(held as Record<string, unknown>) : null;
  const stage = stageRead.status === 'fulfilled' && typeof stageRead.value === 'string' ? stageRead.value : '_unknown';
  return {
    initiativeId: args.initiativeId,
    stage,
    // Properties that did not arrive say nothing about a timetable: left out, never "five steps".
    ...(known ? { short: timetable !== null, timetable, ...stageAndClose(stage, held as Record<string, string>) } : {}),
  };
}

// Which read of an issue's stage was asked last: a slow answer never undoes a newer one.
const lastStageAsk = new Map<string, number>();
// New issues looked at again for their dates: how often, and whether a look is waiting.
const datesLooks = new Map<string, { tries: number; waiting: boolean }>();

export const fetchInitiativeStage = createAsyncThunk(
  'communities/fetchInitiativeStage',
  async (args: { serverUrl: string; publicKey: string; initiativeId: string }, { dispatch, getState }): Promise<StageRead> => {
    const { initiativeId } = args;
    const demo = isDemoDataMode();
    const mine = (lastStageAsk.get(initiativeId) ?? 0) + 1;
    lastStageAsk.set(initiativeId, mine);

    // A new issue is listed a moment before its starter's app writes its dates, and only a node that
    // holds the issue is told of that write: other readers would keep "step 1 of 5" for an issue of
    // three steps. So a new issue without dates is read again, a few times, the same for every reader.
    const lookForDates = (read: StageRead) => {
      if (demo || read.stage !== 'problem' || read.short !== false) return;
      const look = datesLooks.get(initiativeId) ?? { tries: 0, waiting: false };
      if (look.waiting) return;
      const lists = Object.values((getState() as RootState).communities.communityCollaborations);
      const createdAt = lists.flat().find((c) => c.id === initiativeId)?.createdAt;
      const wait = lookForDatesIn(createdAt, look.tries, Date.now());
      if (wait === null) return;
      datesLooks.set(initiativeId, { tries: look.tries + 1, waiting: true });
      setTimeout(() => {
        datesLooks.set(initiativeId, { tries: look.tries + 1, waiting: false });
        // Left for a demo page, or signed in as someone else since: not this read's any more.
        if (!isDemoDataMode() && (getState() as RootState).user.publicKey === args.publicKey) void dispatch(fetchInitiativeStage(args));
      }, wait);
    };

    const answer = await orLater(readStage(args), (read) => {
      if (lastStageAsk.get(initiativeId) !== mine) return;
      dispatch(lateInitiativeStage(read));
      lookForDates(read);
    });
    if (!answer) return { initiativeId, stage: '_unknown' };
    lookForDates(answer.value);
    return answer.value;
  },
);

export const fetchCommunityActiveMembers = createAsyncThunk(
  'communities/fetchCommunityActiveMembers',
  async (args: { serverUrl: string; publicKey: string; contractId: string; days?: number }) => {
    const days = args.days ?? 30;
    // On old communities without get_active_members this throws; the rejection is
    // intentionally unhandled in the slice so state keeps the seed from
    // fetchCommunityMembers.fulfilled (raw member count).
    const active = await getActiveMembers(args.serverUrl, args.publicKey, args.contractId, days);
    return { contractId: args.contractId, count: active.length };
  },
);

// Real counterpart to fetchCommunityMembers's get_partners+get_all_people call,
// for communities deployed through glokiEngageCommunity.ts: the community's own
// member list (each member enrolls after joining, as a partner or a guest),
// with the node and profile contract that show each member's name.
async function fetchGlokiEngageCommunityMembers(
  contractId: string,
  existingProfiles: Record<string, IProfile>,
  dispatch: (action: ReturnType<typeof fetchMemberProfile>) => unknown,
): Promise<{ members: string[]; tasks: Record<string, boolean>; nominates: string[] }> {
  const partners = await getCommunityMembers(contractId);
  const members = partners.map((partner) => partner.agent);

  for (const partner of partners) {
    if (existingProfiles[partner.agent]) continue;
    if (partner.address && partner.agent && partner.profile) {
      dispatch(fetchMemberProfile({
        memberServerUrl: partner.address,
        memberPublicKey: partner.agent,
        memberContractId: partner.profile,
        memberAgent: partner.agent,
      }));
    }
  }

  // `tasks` (pending join-approval queue) and `nominates` (join candidates)
  // belong to a fuller membership-governance mechanism — approvals separate
  // from replication partnership — that isn't implemented for real
  // communities yet. Left empty (not omitted) so the result shape still
  // matches what the reducer expects from the demo path.
  return { members, tasks: {}, nominates: [] };
}

export const fetchCommunityMembers = createAsyncThunk(
  'communities/fetchCommunityMembers',
  async (args: { serverUrl: string; publicKey: string; contractId: string }, { getState, dispatch }) => {
    const { serverUrl, publicKey, contractId } = args;
    const state = getState() as RootState;
    const existingProfiles = state.communities.profiles;

    const community = state.user.contracts.find((c: IContract) => c.id === contractId);
    if (community && isGlokiEngageCommunityContract(community)) {
      const { members, tasks, nominates } = await fetchGlokiEngageCommunityMembers(
        contractId,
        existingProfiles,
        dispatch,
      );
      return { contractId, members, tasks, nominates, newProfiles: {} };
    }

    // Step 1 & 2: Call get_partners and get_all_people in parallel
    const [partnersResult, allPeopleResult] = await Promise.all([
      getPartners(serverUrl, publicKey, contractId ),
      getAllPeople(serverUrl, publicKey, contractId )
    ]);

    const partners = partnersResult as IPartner[];
    const allPeople = allPeopleResult as { tasks: Record<string, boolean>; members: Record<string, unknown>; nominates: string[] };
    const members = Object.keys(allPeople.members) as string[];
    const taskAgents = Object.keys(allPeople.tasks) as string[];
    const nominates = Array.isArray(allPeople.nominates) ? allPeople.nominates : [];
    
    // Step 3: For each member and task agent, fetch their profile in parallel
    // Create a map of agent to partner info for quick lookup
    const partnerMap = new Map<string, IPartner>();
    partners.forEach(partner => {
      partnerMap.set(partner.agent, partner);
    });

    // Combine members and task agents for profile fetching (nominates don't need profiles - they're just used to check if user has requested to join)
    const allAgents = [...members, ...taskAgents];

    // Return members data immediately, don't wait for profiles
    const result = { 
      contractId, 
      members: members, // Just the array of member public keys
      tasks: allPeople.tasks, // Tasks dictionary
      nominates: nominates, // Array of candidate public keys
      newProfiles: {} // No profiles yet, they'll be loaded individually
    };

    // Fetch all profiles in parallel (fire-and-forget)
    for (const memberAgent of allAgents) {
      if (existingProfiles[memberAgent]) continue;

      const partner = partnerMap.get(memberAgent);
      if (!partner) {
        console.warn(`No partner found for member ${memberAgent}`);
        continue;
      }

      if (partner.address && partner.agent && partner.profile) {
        dispatch(fetchMemberProfile({
          memberServerUrl: partner.address,
          memberPublicKey: partner.agent,
          memberContractId: partner.profile,
          memberAgent: memberAgent,
        }));
      }
    }

    return result;
  }
);

/** Keeps what one read of an issue's stage brought. */
function takeStage(state: CommunitiesState, { initiativeId, stage, short, timetable, close }: StageRead): void {
  // With the stage, in one step: no list shows five steps and then three.
  if (short !== undefined) state.initiativeShort[initiativeId] = short;
  if (timetable) state.initiativeTimetables[initiativeId] = timetable;
  const known = state.initiativeStages[initiativeId];
  // A read that failed says nothing about the stage: keep the one already known.
  if (stage === '_unknown' && known && known !== '_unknown') return;
  if (close !== undefined) state.initiativeCloses[initiativeId] = close;
  state.initiativeStages[initiativeId] = stage;
}

const communitiesSlice = createSlice({
  name: 'communities',
  initialState,
  reducers: {
    // Local-only stage update — call after a successful `set_stage` write so
    // Communities mandate counts refresh without a round-trip. Does not fix
    // cross-tab staleness (other tabs still see cached data until their next
    // fetchInitiativeStage).
    setInitiativeStage: (state, action: PayloadAction<{ initiativeId: string; stage: string }>) => {
      state.initiativeStages[action.payload.initiativeId] = action.payload.stage;
    },
    // Local-only tally update — ProblemVoteFlow calls this with whatever it
    // just fetched/computed (on mount and after every vote) so every OTHER
    // reader of the same initiative's tally (useInitiativePost's readiness
    // banner + advance-bar gate) updates immediately too, instead of staying
    // stuck at whatever it read on its own one-time mount fetch.
    setInitiativeTally: (
      state,
      action: PayloadAction<{ initiativeId: string; tally: { up: number; down: number; total: number } }>,
    ) => {
      state.initiativeTallies[action.payload.initiativeId] = action.payload.tally;
    },
    // An issue whose node answered after its list had gone on without it.
    lateCollaboration: (state, action: PayloadAction<{ contractId: string; issue: Collaboration }>) => {
      const { contractId, issue } = action.payload;
      const missing = state.collaborationsMissing[contractId];
      if (!missing?.includes(issue.id)) return;
      state.collaborationsMissing[contractId] = missing.filter((id) => id !== issue.id);
      state.communityCollaborations[contractId]?.push(issue);
    },
    lateInitiativeStage: (state, action: PayloadAction<StageRead>) => takeStage(state, action.payload),
  },
  extraReducers: (builder) => {
    // Fetch community properties
    builder
      .addCase(fetchCommunityProperties.fulfilled, (state, action) => {
        state.communityProperties[action.payload.contractId] = action.payload.properties;
      })
      .addCase(fetchCommunityProperties.rejected, (state, action) => {
        state.error = action.error.message || 'Failed to fetch community properties';
      })
      .addCase(fetchGlokiEngageCommunityDetails.fulfilled, (state, action) => {
        state.communityProperties[action.payload.contractId] = action.payload.properties;
      })
      .addCase(fetchGlokiEngageCommunityDetails.rejected, (state, action) => {
        state.error = action.error.message || 'Failed to fetch community details';
      });

    // Fetch community members with profiles
    builder
      .addCase(fetchCommunityMembers.pending, (state, action) => {
        state.loading = true;
        state.error = null;
        // Set loading flag for this specific community
        state.membersLoading[action.meta.arg.contractId] = true;
      })
      .addCase(fetchCommunityMembers.fulfilled, (state, action) => {
        state.loading = false;
        // Clear loading flag for this specific community
        state.membersLoading[action.payload.contractId] = false;
        // Store the array of member public keys for this community
        state.communityMembers[action.payload.contractId] = action.payload.members;
        // Seed activeMemberCount to raw count if not yet set — gives UI a sensible
        // default before fetchCommunityActiveMembers resolves.
        if (state.communityActiveMembers[action.payload.contractId] === undefined) {
          state.communityActiveMembers[action.payload.contractId] = action.payload.members.length;
        }
        // Store the tasks dictionary for this community
        state.communityTasks[action.payload.contractId] = action.payload.tasks;
        // Store the array of candidate public keys for this community
        state.communityNominates[action.payload.contractId] = action.payload.nominates;
        // Merge new profiles into the global profiles dictionary
        Object.assign(state.profiles, action.payload.newProfiles);
      })
      .addCase(fetchCommunityMembers.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message || 'Failed to fetch community members';
        // Clear loading flag for this specific community on error
        if (action.meta.arg) {
          state.membersLoading[action.meta.arg.contractId] = false;
        }
      });

    // Fetch collaborations
    builder
      .addCase(fetchCollaborations.pending, (state, action) => {
        state.collaborationsLoading[action.meta.arg.contractId] = true;
      })
      .addCase(fetchCollaborations.fulfilled, (state, action) => {
        state.collaborationsLoading[action.payload.contractId] = false;
        state.communityCollaborations[action.payload.contractId] =
          action.payload.collaborations;
        state.collaborationsMissing[action.payload.contractId] = action.payload.missing;
      })
      .addCase(fetchCollaborations.rejected, (state, action) => {
        if (action.meta.arg) {
          state.collaborationsLoading[action.meta.arg.contractId] = false;
        }
      });

    // Fetch active member count
    builder
      .addCase(fetchCommunityActiveMembers.fulfilled, (state, action) => {
        state.communityActiveMembers[action.payload.contractId] = action.payload.count;
      });

    // Fetch initiative stage
    builder
      .addCase(fetchInitiativeStage.fulfilled, (state, action) => {
        takeStage(state, action.payload);
      });

    // Fetch individual member profile
    builder
      .addCase(fetchMemberProfile.fulfilled, (state, action) => {
        const { memberAgent, profile } = action.payload;
        state.profiles[memberAgent] = profile;
      })
      .addCase(fetchMemberProfile.rejected, (_, action) => {
        console.warn(`Failed to fetch profile for member ${action.meta.arg?.memberAgent}:`, action.error);
      });
  },
});

export const { setInitiativeStage, setInitiativeTally } = communitiesSlice.actions;
const { lateCollaboration, lateInitiativeStage } = communitiesSlice.actions;
export default communitiesSlice.reducer;
