// The fixed inputs of vectors/dm1.json and what the module makes of them.
// After a deliberate change of format (which needs new v2 labels):
// node src/services/messages/vectors/generate.ts
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { toHex, utf8 } from '../../crypto/index.ts';
import {
  createEpoch, encodeEpoch, formatRecoveryCode, packPointer, packRequest, parseKeyRecord, personKeys,
  safetyDigits, sealChunk, sealMessage, sealNotes,
} from '../crypto.ts';
import { deviceRecord, packLetter, plainMessage } from '../inner.ts';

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
  // Olm draws its own randomness: a fixed body stands in for what it seals.
  const device = deviceRecord(ALICE, 3, seeded('identity')(32), seeded('fallback')(32), a);
  const plain = plainMessage(c, { seq: 1, sentAt: 1_790_000_000, got: 0, text: 'Habari, Bob. Ça va ? 👋' });
  const letter = packLetter(seeded('other identity')(32), 0, device, seeded('olm')(300), plain.length);
  const envelope = toHex(sealMessage(c, open, 1, letter, seeded('message')));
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
    device: toHex(device),
    plain: toHex(plain),
    envelope,
    chunk: toHex(keccak_256(utf8(sealChunk(ROOT_A, CARD, 3, utf8('[]'), seeded('chunk'))))),
    notes: toHex(keccak_256(utf8(sealNotes(ROOT_A, CARD, 3, '{"blocked":[]}', seeded('notes'))))),
    request: toHex(keccak_256(utf8(packRequest({ thread: THREAD, keyRecord: toHex(a.record), epoch1: epoch, envelope })))),
    pointer: packPointer({ thread: THREAD, contract: CARD }),
  };
}
