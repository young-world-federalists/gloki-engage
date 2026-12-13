// Shared by the tests: a stand-in beacon whose rounds are already due, and the
// Semaphore files the app serves (public/ballot).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Poll } from './ballot.ts';
import { BallotError, type BallotErrorCode } from './errors.ts';
import type { ProofArtifacts } from './proof.ts';
import { newTestBeacon } from './testBeacon.ts';
import type { SealRules, Timelock } from './timelock.ts';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export const artifacts: ProofArtifacts = {
  wasm: file('../../../public/ballot/semaphore-16.wasm'),
  zkey: file('../../../public/ballot/semaphore-16.zkey'),
};

export const verificationKey: unknown = JSON.parse(readFileSync(file('./semaphore-16.json'), 'utf8'));

export const NOW = Math.floor(Date.now() / 1000);

/** A beacon and a timelock on it; round 10 was due long ago, so tlock will open what is sealed to it. */
export function testNetwork(round = 10) {
  const schedule = { genesis_time: NOW - 100_000, period: 30 };
  const beacon = newTestBeacon(schedule);
  const { chain } = beacon;
  const rules: SealRules = { trustedBeacons: [chain.hash] };
  const boxes = ['https://box-1.example', 'https://box-2.example'];
  const timelock: Timelock = { chain, round, sources: [...boxes], boxes };
  return { schedule, chain, timelock, rules, signature: (r = round) => beacon.sign(r) };
}

/** A poll that closed before the timelock's round, as a device sees it while it is still open (`now` is passed to makeBallot). */
export function pollWith(timelock: Timelock, over: Partial<Poll> = {}): Poll {
  return { id: 1, kind: 'approval', labels: ['a', 'b', 'c'], options: 3, credits: 0, min_roll: 2, voting_opens_at: 0, closes_at: NOW - 99_900, opening_ends_at: NOW + 86_400, scope: 123456789n, timelock, ...over };
}

/** The time to hand makeBallot so that `pollWith` polls are still open. */
export const WHILE_OPEN = NOW - 99_950;

export async function failsWith(code: BallotErrorCode, fn: () => unknown): Promise<void> {
  await assert.rejects(async () => fn(), (err: unknown) => err instanceof BallotError && err.code === code, `expected a BallotError "${code}"`);
}
