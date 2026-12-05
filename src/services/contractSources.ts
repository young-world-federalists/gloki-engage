// Every contract source the app uses on the real network, in one place: the
// modules that deploy, join and call them import their source from here, and
// sign-in asks the user to trust the app with all of them at once (ibc.ts
// signIn), in one approval on their node.
//
// Trusting the app with a source lets it read, call every function, deploy
// the source, and join and leave its contracts, all without asking. `exclude`
// lists the functions the node still asks the user about each time, with their
// passkey: the acts that commit them (a ballot, a stake, a stage change, a
// vouch, a registration). `public` lets the app make the user's copies public,
// which others need to read them: profiles, communities, issues, verification.
import type { ContractSource } from './ibc';
import digitalAgentSol from '../assets/contracts/sol/DigitalAgent.sol?raw';
import settingsSol from '../assets/contracts/sol/ApplicationSettings.sol?raw';
import verificationSol from '../assets/contracts/sol/GlokiVerification.sol?raw';
import communitySol from '../assets/contracts/sol/GlokiEngageCommunity.sol?raw';
import initiativeSol from '../assets/contracts/sol/GlokiEngageInitiative.sol?raw';
import forumSol from '../assets/contracts/sol/Forum.sol?raw';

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
  exclude: ['vouch', 'register'],
};

export const COMMUNITY: ContractSource = {
  source: { 'GlokiEngageCommunity.sol': communitySol },
  contractName: 'GlokiEngageCommunity',
  isPublic: true,
};

export const INITIATIVE: ContractSource = {
  source: { 'GlokiEngageInitiative.sol': initiativeSol },
  contractName: 'GlokiEngageInitiative',
  isPublic: true,
  exclude: ['allocate', 'stake', 'set_stage'],
};

export const FORUM: ContractSource = {
  source: { 'Forum.sol': forumSol },
  contractName: 'Forum',
};

/** What sign-in asks the user to trust the app with. */
export const TRUSTED_SOURCES: readonly ContractSource[] = [DIGITAL_AGENT, SETTINGS, VERIFICATION, COMMUNITY, INITIATIVE, FORUM];
