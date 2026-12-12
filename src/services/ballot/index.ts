// Secret ballots for Gloki: what a voter's device, a ballot box and whoever
// counts do, around the SecretBallot contract.
//
// PROTOTYPE. Not audited, not for real votes. Nothing in the app imports this
// yet. See README.md in this folder.
export { BallotError, type BallotErrorCode } from './errors.ts';
export { fromHex, toHex } from './encoding.ts';
export { commitmentOf, newVoterSecret, voterIdentityFor, type VoterIdentity } from './identity.ts';
export { TREE_DEPTH, rollOf, type Roll } from './roll.ts';
export { proveMembership, shutdownProver, verifyMembership, type MembershipProof, type ProofArtifacts } from './proof.ts';
export {
  BEACON_SCHEME,
  DRAND_QUICKNET,
  beaconOf,
  boxShareOf,
  checkBoxShare,
  checkRoundShare,
  checkRoundSignature,
  combineRoundShares,
  firstRoundFrom,
  newBoxSecret,
  roundTime,
  signRoundShare,
  type BeaconChain,
  type BeaconSchedule,
  type BoxShare,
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
  type Ballot,
  type BallotReceipt,
  type Poll,
  type PollKind,
} from './ballot.ts';
export { countOpenings, openBallots, openingArguments, type CastBallot, type Opening } from './tally.ts';
export { castBallotsOf, castValues, openValues, pollOf, type PollRecord } from './contractValues.ts';
export { fetchRoundSignature, submitBallotCode, type BoxAnswer } from './network.ts';
