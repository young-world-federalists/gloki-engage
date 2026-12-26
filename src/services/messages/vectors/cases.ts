// The fixed inputs of vectors/dm1.json and what the module makes of them.
// After a deliberate change of format (which needs new v2 labels):
// node src/services/messages/vectors/generate.ts
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { toHex, utf8 } from '../../crypto/index.ts';
import {
  createEpoch, encodeEpoch, formatRecoveryCode, packPointer, packRequest, parseKeyRecord, personKeys,
  safetyDigits, sealMessage, sealNotes,
} from '../crypto.ts';

/** Repeatable bytes in place of the platform's random source. */
export function seeded(seed: string): (length: number) => Uint8Array {
  let block = 0;
  return (length) => {
    const out = new Uint8Array(length);
    for (let at = 0; at < length; at += 32) out.set(sha256(utf8(`${seed}/${block++}`)).subarray(0, length - at), at);
    return out;
  };
}

export const ALICE = `0x${'11'.repeat(20)}`;
export const BOB = `0x${'ee'.repeat(20)}`;
export const THREAD = `0x${'7a'.repeat(32)}`;
export const CARD = `0x${'c4'.repeat(32)}`;
export const ROOT_A = Uint8Array.from({ length: 20 }, (_, i) => i);
export const ROOT_B = Uint8Array.from({ length: 20 }, (_, i) => 255 - i);

export async function build() {
  const [a, b] = [await personKeys(ROOT_A), await personKeys(ROOT_B)];
  const bPublic = parseKeyRecord(b.record);
  const c = { thread: THREAD, me: ALICE, peer: BOB };
  const { record, open } = await createEpoch(c, 1, a, bPublic, seeded('epoch'));
  const epoch = encodeEpoch(record);
  const envelope = toHex(sealMessage(c, open, { seq: 1, sentAt: 1_790_000_000, got: 0, text: 'Habari, Bob. Ça va ? 👋' }, seeded('message')));
  return {
    codeA: formatRecoveryCode(ROOT_A),
    codeB: formatRecoveryCode(ROOT_B),
    keyIdA: toHex(a.keyId),
    keyIdB: toHex(b.keyId),
    safetyA: safetyDigits(ALICE, a.record),
    safetyB: safetyDigits(BOB, b.record),
    epochHash: toHex(keccak_256(utf8(epoch))),
    keyCheck: record.keyCheck,
    signature: record.signature,
    envelope,
    notes: toHex(keccak_256(utf8(sealNotes(ROOT_A, CARD, 3, '{"blocked":[]}', seeded('notes'))))),
    request: toHex(keccak_256(utf8(packRequest({ thread: THREAD, keyRecord: toHex(a.record), epoch1: epoch, envelope })))),
    pointer: packPointer({ thread: THREAD, contract: CARD }),
  };
}
