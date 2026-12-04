// Encrypting member content under a key ring's epoch secret.
//
//   content envelope = header(6) | epoch(4) | salt(32) | commitment(32) | ciphertext
//
// 90 bytes are added to the padded content. The construction is in sealed.ts.
//
// The context says where the content belongs. It is not stored in the
// envelope: the reader rebuilds it from what the contract records (who wrote
// this, in which contract, as what, attached to what), and decryption fails
// unless it matches. That stops a ciphertext from being re-filed under
// another author, another contract, another scope or another `ref`.
//
// What it cannot stop: the same envelope being stored again in the same
// place. An author's own node can make silent calls in the author's name, so
// it could repeat a post, or put back an older version of a profile. Make
// `ref` as specific as the contract allows (a thread and a slot or version
// number, not only a thread), and have the contract refuse an envelope it
// already holds.
import { concat, exactBytes, fromUtf8, lengthPrefixed, toBytes, utf8, wipe, type Rng, systemRng } from './bytes.ts';
import { DEFAULT_SUITE, Kind } from './envelope.ts';
import { CryptoError } from './errors.ts';
import { pad, unpad, type Padding } from './padding.ts';
import { open, seal, sealedEpoch } from './sealed.ts';

export const CONTENT_LABEL = 'gloki/v1/content';

export interface ContentContext {
  /** The id of the contract the ciphertext is stored in. Bytes or hex. */
  contract: Uint8Array | string;
  /** What the content is: a fixed name the app chooses, such as "post" or "profile". */
  scope: string;
  /** The agent who writes it, as the contract will record it (`msg.sender`). 20 bytes, or the `0x…` address. */
  author: Uint8Array | string;
  /**
   * What it is attached to: a thread, a proposal, a field, ideally with a slot
   * or version number the contract enforces. Required, so that leaving it empty
   * is a decision: with an empty `ref`, the envelope can be moved anywhere else
   * in the same contract and scope.
   */
  ref: Uint8Array;
}

/** Internal: the context as it enters the key derivation. Exported for the test vectors only. */
export function encodeContext(context: ContentContext): Uint8Array {
  if (context === null || typeof context !== 'object') {
    throw new CryptoError('invalid-argument', 'the content needs a context');
  }
  const contract = toBytes(context.contract, 'the contract id');
  if (contract.length === 0) throw new CryptoError('invalid-argument', 'the context needs a contract id');
  if (typeof context.scope !== 'string' || context.scope.length === 0) {
    throw new CryptoError('invalid-argument', 'the context needs a scope');
  }
  if (!(context.ref instanceof Uint8Array)) {
    throw new CryptoError('invalid-argument', 'the context ref must be bytes (empty bytes if there is nothing to attach to)');
  }
  return concat(
    lengthPrefixed(contract),
    lengthPrefixed(utf8(context.scope)),
    lengthPrefixed(exactBytes(context.author, 20, 'the author address')),
    lengthPrefixed(context.ref),
  );
}

export interface EncryptInput {
  /** The key ring's id. Bytes or hex. */
  ring: Uint8Array | string;
  epoch: number;
  secret: Uint8Array;
  context: ContentContext;
  plaintext: Uint8Array;
  /** Length hiding. Defaults to Padmé; "none" saves storage and reveals the exact length. */
  padding?: Padding;
  suite?: number;
}

/** Encrypts content. The result is what the contract stores. */
export function encryptContent(input: EncryptInput, rng: Rng = systemRng): Uint8Array {
  if (!(input.plaintext instanceof Uint8Array)) throw new CryptoError('invalid-argument', 'the content must be bytes');
  const padded = pad(input.plaintext, input.padding);
  try {
    return seal(
      {
        kind: Kind.Content,
        label: CONTENT_LABEL,
        suite: input.suite ?? DEFAULT_SUITE,
        ring: toBytes(input.ring, 'the key ring id'),
        epoch: input.epoch,
        secret: input.secret,
        context: encodeContext(input.context),
        plaintext: padded,
      },
      rng,
    );
  } finally {
    wipe(padded);
  }
}

/** The epoch a content envelope was encrypted in, so the caller can fetch that epoch's secret. */
export const contentEpoch = (envelope: Uint8Array | string): number => sealedEpoch(envelope, Kind.Content).epoch;

export interface DecryptInput {
  ring: Uint8Array | string;
  /** The secret of the envelope's epoch (see `contentEpoch`). */
  secret: Uint8Array;
  context: ContentContext;
  envelope: Uint8Array | string;
}

/** Decrypts content. Fails with `decrypt-failed` if the key, the context or any byte is wrong. */
export function decryptContent(input: DecryptInput): Uint8Array {
  const padded = open({
    kind: Kind.Content,
    label: CONTENT_LABEL,
    ring: toBytes(input.ring, 'the key ring id'),
    secret: input.secret,
    context: encodeContext(input.context),
    envelope: toBytes(input.envelope, 'the envelope'),
  });
  try {
    return unpad(padded);
  } finally {
    wipe(padded);
  }
}

/** `encryptContent` for text. */
export const encryptText = (input: Omit<EncryptInput, 'plaintext'> & { text: string }, rng: Rng = systemRng): Uint8Array =>
  encryptContent({ ...input, plaintext: utf8(input.text) }, rng);

/** `decryptContent` for text. Bytes that are not valid UTF-8 are refused. */
export const decryptText = (input: DecryptInput): string => fromUtf8(decryptContent(input));
