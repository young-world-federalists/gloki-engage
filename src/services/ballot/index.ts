// Secret ballots for Gloki: what a voter's device, a ballot box and whoever
// counts do, around the SecretBallot contract.
//
// Not audited. See README.md in this folder. The app reaches it through
// services/contracts/secretBallot.ts.
export { BallotError, type BallotErrorCode } from './errors.ts';
export { fromHex, toHex } from './encoding.ts';
export { commitmentOf, newVoterSecret, voterIdentityFor, type VoterIdentity } from './identity.ts';
export { TREE_DEPTH, rollOf, type Roll } from './roll.ts';
export { proveMembership, shutdownProver, verifyMembership, type MembershipProof, type ProofArtifacts } from './proof.ts';
export {
  BEACON_SCHEME,
  DRAND_QUICKNET,
  beaconChainOf,
  chainHashOf,
  checkRoundSignature,
  firstRoundFrom,
  isConsistentChain,
  roundTime,
  type BeaconChain,
  type BeaconChainInfo,
  type BeaconSchedule,
} from './beacon.ts';
export {
  MIN_OPENING_SECONDS,
  SEAL_MARGIN_SECONDS,
  assertSafeToSeal,
  parseTimelock,
  seal,
  sealedTo,
  unseal,
  type SealRules,
  type Timelock,
} from './timelock.ts';
export {
  ballotMessage,
  choicesProblem,
  decodeBallotCode,
  encodeBallotCode,
  makeBallot,
  openingCommitment,
  opensAt,
  votingIsOpen,
  VOTING_MARGIN_SECONDS,
  type Ballot,
  type BallotReceipt,
  type Poll,
  type PollKind,
} from './ballot.ts';
export { countOpenings, openBallots, openingArguments, type CastBallot, type Opening } from './tally.ts';
export { castBallotsOf, castValues, enrolValues, openValues, pollOf, type PollRecord } from './contractValues.ts';
export { fetchRoundSignature, passBallot, submitBallotCode, type BoxAnswer } from './network.ts';
export {
  HANDIN_RULES,
  collectionFor,
  decodePassCode,
  encodePassCode,
  handinPublicKey,
  isHandinKey,
  isPassCode,
  isPassedBallot,
  lastCollection,
  newHandinKey,
  onLedgerBy,
  openPassed,
  openerTurn,
  sealForBox,
  shuffled,
  trimBoxUrl,
  type HandinRules,
  type PassedBallot,
} from './handin.ts';
