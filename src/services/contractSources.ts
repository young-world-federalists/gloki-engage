// Every contract source the app uses on the real network, in one place: the
// modules that deploy, join and call them import their source from here, and
// sign-in asks the user to trust the app with all of them at once (ibc.ts
// signIn), in one approval on their node.
//
// Trusting the app with a source lets it read, call every function, deploy
// the source, and join and leave its contracts, all without asking. `exclude`
// lists the functions the node still asks the user about each time, with their
// passkey: the acts that commit them (a ballot, a stake, a stage change, a
// vouch, a registration, replacing a ballot paper, letting a person into a
// members-only community or inviting one there), and the calls that would
// undo one of those (changing or withdrawing a stake, resetting a candidate).
// Since 22 Dec 2026 naming a co-author (`add_co_author`) and marking an issue
// merged (`mark_merged_into`) ask too: a co-author may change the stage, so a
// silent grant got around the stage prompt. The members' merge and suggestion
// flows that called them in a chain are off real pages. The list
// guards against a slip in this app, not against another app or the node: a
// person can change it on their node's page. Someone who trusted the app
// before a change here keeps the permissions they approved. `public` lets the
// app make the user's copies public, which others need to read them: profiles,
// communities, issues, verification.
import type { ContractSource } from './ibc';
import { hasPeople } from '../features';
import digitalAgentSol from '../assets/contracts/sol/DigitalAgent.sol?raw';
import settingsSol from '../assets/contracts/sol/ApplicationSettings.sol?raw';
import verificationSol from '../assets/contracts/sol/GlokiVerification.sol?raw';
import communitySol from '../assets/contracts/sol/GlokiEngageCommunity.sol?raw';
import communityBeforeSol from '../assets/contracts/sol/earlier/GlokiEngageCommunity.sol?raw';
import initiativeSol from '../assets/contracts/sol/GlokiEngageInitiative.sol?raw';
import forumSol from '../assets/contracts/sol/Forum.sol?raw';
import doorSol from '../assets/contracts/sol/CommunityDoor.sol?raw';
import personCardSol from '../assets/contracts/sol/PersonCard.sol?raw';
import inboxSol from '../assets/contracts/sol/Inbox.sol?raw';
import conversationSol from '../assets/contracts/sol/Conversation.sol?raw';
import backupSol from '../assets/contracts/sol/Backup.sol?raw';
import ballotSol from '../assets/contracts/sol/ballot/SecretBallot.sol?raw';
import ballotVerifierSol from '../assets/contracts/sol/ballot/vendor/SemaphoreVerifier.sol?raw';
import ballotVerifierKeysSol from '../assets/contracts/sol/ballot/vendor/SemaphoreVerifierKeyPts.sol?raw';
import ballotConstantsSol from '../assets/contracts/sol/ballot/vendor/Constants.sol?raw';
import ballotPoseidonSol from '../assets/contracts/sol/ballot/vendor/PoseidonT3.sol?raw';

export const DIGITAL_AGENT: ContractSource = {
  source: { 'DigitalAgent.sol': digitalAgentSol },
  contractName: 'DigitalAgent',
  isPublic: true,
};

export const SETTINGS: ContractSource = {
  source: { 'ApplicationSettings.sol': settingsSol },
  contractName: 'ApplicationSettings',
};

export const VERIFICATION: ContractSource = {
  source: { 'GlokiVerification.sol': verificationSol },
  contractName: 'GlokiVerification',
  isPublic: true,
  exclude: ['vouch', 'register', 'reset_candidate', 'free_place'],
};

// `let_in` opens a members-only community to a person, so the node asks its
// member about it each time; `invite` does the same ahead, for whoever holds
// the invitation, so making one is the approval. So it does for `replace_ballot_paper`: a new
// ballot paper takes the place of the one the member votes with. Their first
// one (`take_ballot_paper`) comes with joining, silently. A members-only community is deployed without
// making it public (glokiEngageCommunity.ts), whatever `isPublic` proposes.
export const COMMUNITY: ContractSource = {
  source: { 'GlokiEngageCommunity.sol': communitySol },
  contractName: 'GlokiEngageCommunity',
  isPublic: true,
  exclude: ['let_in', 'invite', 'replace_ballot_paper'],
};

// The community as it was before invitations could let a person in (deployed
// up to 22 Dec 2026). A node lets someone join a contract only with the very
// source it was deployed from, so the app keeps this one, unchanged, for as
// long as such communities take new members. New ones are never made from it.
export const COMMUNITY_BEFORE: ContractSource = {
  source: { 'GlokiEngageCommunity.sol': communityBeforeSol },
  contractName: 'GlokiEngageCommunity',
  isPublic: true,
  exclude: ['let_in', 'replace_ballot_paper'],
};

export const INITIATIVE: ContractSource = {
  source: { 'GlokiEngageInitiative.sol': initiativeSol },
  contractName: 'GlokiEngageInitiative',
  isPublic: true,
  // `add_co_author` and `mark_merged_into` (22 Dec 2026, CO_AUTHORS 'A' in
  // services/pathway/decisions.ts): naming a co-author gives them every move, for
  // good, so the node asks each time like the stage change itself.
  exclude: ['allocate', 'stake', 'update_stake', 'withdraw_stake', 'set_stage', 'add_co_author', 'mark_merged_into'],
};

export const FORUM: ContractSource = {
  source: { 'Forum.sol': forumSol },
  contractName: 'Forum',
};

// A person's door (services/contracts/communityDoor.ts): people they invited
// knock there, and only they read the knocks. Never made public. A knock lets
// no one in, so nothing here asks each time.
export const DOOR: ContractSource = {
  source: { 'CommunityDoor.sol': doorSol },
  contractName: 'CommunityDoor',
};

// A person's public card (PersonCard.sol): their page, the keys to write to
// them with, and their own locked notes. Made public: others read the card
// without signing in. `set_messages` does not ask each time: the node's page
// would show the key record as thousands of characters nobody can judge, and a
// passkey would not stop a dishonest node. Readers are protected by the key
// each device pins and the warning when it changes.
export const PERSON_CARD: ContractSource = {
  source: { 'PersonCard.sol': personCardSol },
  contractName: 'PersonCard',
  isPublic: true,
};

// Where requests to write reach a person (Inbox.sol). Never made public.
export const INBOX: ContractSource = {
  source: { 'Inbox.sol': inboxSol },
  contractName: 'Inbox',
};

// Two people's locked messages (Conversation.sol), on the accepter's node. Never made public.
export const CONVERSATION: ContractSource = {
  source: { 'Conversation.sol': conversationSol },
  contractName: 'Conversation',
};

// The locked copy of a person's own messages, if they chose one (Backup.sol). Never made public.
export const BACKUP: ContractSource = {
  source: { 'Backup.sol': backupSol },
  contractName: 'Backup',
};

/** What turning messages on asks the user to trust the app with, in one approval. */
export const PEOPLE_SOURCES: readonly ContractSource[] = [PERSON_CARD, INBOX, CONVERSATION, BACKUP];

// An issue's secret vote (services/contracts/secretBallot.ts). Its organizer
// writes the roll and opens the poll. A voter writes nothing here: the ballot
// is never signed by the member's node at all, a ballot box hands it in.
// `cast` is excluded for that reason: the app never calls it, and a ballot
// handed in under the member's own name would show whose it is, so the node
// must not sign one without asking. The files are named as the contract's imports name them, the
// same as tools/ballot-box/source.mjs sends them: a node only lets someone
// join a contract with the very source it was deployed from.
export const SECRET_BALLOT: ContractSource = {
  source: {
    'SecretBallot.sol': ballotSol,
    'vendor/SemaphoreVerifier.sol': ballotVerifierSol,
    'vendor/SemaphoreVerifierKeyPts.sol': ballotVerifierKeysSol,
    'vendor/Constants.sol': ballotConstantsSol,
    'vendor/PoseidonT3.sol': ballotPoseidonSol,
  },
  contractName: 'SecretBallot',
  isPublic: true,
  exclude: ['cast'],
};

/** What sign-in asks the user to trust the app with. */
// The secret ballot is asked for only in a build that knows ballot boxes
// (VITE_BALLOT_NETWORK): elsewhere the app never uses it.
export const TRUSTED_SOURCES: readonly ContractSource[] = [
  DIGITAL_AGENT,
  SETTINGS,
  VERIFICATION,
  COMMUNITY,
  COMMUNITY_BEFORE,
  INITIATIVE,
  FORUM,
  DOOR,
  // Only in a build that shows the part (features.ts).
  ...(hasPeople('profiles') || hasPeople('messages') ? [PERSON_CARD] : []),
  ...(hasPeople('messages') ? [INBOX, CONVERSATION, BACKUP] : []),
  ...(import.meta.env.VITE_BALLOT_NETWORK ? [SECRET_BALLOT] : []),
];
