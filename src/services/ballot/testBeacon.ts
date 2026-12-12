// A stand-in beacon for tests and local checks: one key signs every round, in
// drand's format. NEVER for a real vote: whoever holds the key reads every
// ballot at once. A real chain's key is split between the boxes' drand
// daemons, and no program ever holds it whole.
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { bytesToHex, randomBytes } from '@noble/hashes/utils.js';
import { beaconChainOf, roundPoint, type BeaconChain, type BeaconSchedule } from './beacon.ts';

const sig = bls.shortSignatures;

export interface TestBeacon {
  chain: BeaconChain;
  /** The signature of a round, whether or not it is due. */
  sign(round: number): string;
  /** What drand's HTTP API answers for `/<hash>/public/<round>`. */
  roundReply(round: number): { round: number; signature: string };
}

export function newTestBeacon(schedule: BeaconSchedule, beaconId = 'gloki-ballot-test'): TestBeacon {
  const secret = bls.utils.randomSecretKey();
  const chain = beaconChainOf({
    ...schedule,
    public_key: bytesToHex(sig.getPublicKey(secret).toBytes()),
    group_hash: bytesToHex(randomBytes(32)),
    beacon_id: beaconId,
  });
  const sign = (round: number) => bytesToHex(sig.sign(roundPoint(round), secret).toBytes());
  return { chain, sign, roundReply: (round) => ({ round, signature: sign(round) }) };
}
