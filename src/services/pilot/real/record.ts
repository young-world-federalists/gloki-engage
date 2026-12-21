// The published record of a finished round on the real network (W1): an open
// issue holding the frozen texts and the credits people chose (docs/PILOT.md,
// decision 10). The two reads are unsigned and work with no session; they
// never take or send the community's reader pass. Implements `RecordApi`.
import type { PublicRecord, PublicResult, RecordRef, RoundRef } from '../types';
import { notBuilt } from '../notBuilt';

export async function publishRecord(ref: RoundRef): Promise<RecordRef> {
  return notBuilt('publishRecord', ref);
}

export async function readPublicRecord(ref: RecordRef): Promise<PublicRecord> {
  return notBuilt('readPublicRecord', ref);
}

export async function readPublicResult(ref: RecordRef): Promise<PublicResult> {
  return notBuilt('readPublicResult', ref);
}
