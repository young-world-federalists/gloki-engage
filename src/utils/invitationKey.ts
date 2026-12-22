// The key an invitation to a members-only community carries in its link
// (GlokiEngageCommunity.sol, "Invitations"). It is made for one invitation
// and signs one thing: the agent id of the person who uses it. The community
// knows only its address, the ticket.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

const TITLE = 'Gloki community invitation';

/** A new key: 32 bytes as 64 hex digits, with no 0x. */
export function newInvitationKey(): string {
  return bytesToHex(secp256k1.utils.randomSecretKey());
}

/** The address the community knows this key by. */
export function ticketOf(key: string): string {
  const point = secp256k1.getPublicKey(hexToBytes(key), false).slice(1);
  return `0x${bytesToHex(keccak_256(point).slice(-20))}`;
}

const word = (value: number | bigint): string => value.toString(16).padStart(64, '0');

/** What the contract's invitation_message(who) hashes: abi.encode(TITLE, who). */
function message(who: string): Uint8Array {
  const title = utf8ToBytes(TITLE);
  const encoded = word(64) + who.slice(2).toLowerCase().padStart(64, '0') + word(title.length) + bytesToHex(title).padEnd(64, '0');
  return keccak_256(hexToBytes(encoded));
}

/** The key's signature for `who`, as accept_invitation takes it. */
export function signInvitation(key: string, who: string): { v: number; r: string; s: string } {
  const signed = secp256k1.sign(message(who), hexToBytes(key), { prehash: false, format: 'recovered' });
  return { v: 27 + signed[0], r: `0x${bytesToHex(signed.slice(1, 33))}`, s: `0x${bytesToHex(signed.slice(33, 65))}` };
}
