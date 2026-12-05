/**
 * Why an operation failed.
 *
 * `decrypt-failed` is deliberately one code for every way a ciphertext can be
 * wrong (wrong key, wrong context, changed bytes, bad padding), so a caller
 * can't be turned into an oracle that tells an attacker which check failed.
 */
export type CryptoErrorCode =
  | 'invalid-argument'
  | 'malformed'
  | 'unsupported-version'
  | 'unsupported-suite'
  | 'wrong-kind'
  | 'unknown-epoch'
  | 'key-check-failed'
  | 'not-continuous'
  | 'decrypt-failed';

export class CryptoError extends Error {
  readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CryptoError';
    this.code = code;
  }
}
