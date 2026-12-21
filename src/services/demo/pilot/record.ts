// The published record in the demo layer (W3). Its reads work signed out, as
// the real ones do. Implements `RecordApi`.
import type { PublicRecord, PublicResult, RecordRef, RoundRef } from '../../pilot/types';
import { notBuilt } from '../../pilot/notBuilt';

export async function publishRecord(ref: RoundRef): Promise<RecordRef> {
  return notBuilt('publishRecord', ref);
}

export async function readPublicRecord(ref: RecordRef): Promise<PublicRecord> {
  return notBuilt('readPublicRecord', ref);
}

export async function readPublicResult(ref: RecordRef): Promise<PublicResult> {
  return notBuilt('readPublicResult', ref);
}
