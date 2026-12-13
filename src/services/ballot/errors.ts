/** Why a ballot operation failed. */
export type BallotErrorCode =
  | 'invalid-argument'
  | 'malformed'
  | 'not-on-roll'
  | 'invalid-choices'
  | 'poll-closed'
  | 'poll-not-open'
  | 'roll-too-small'
  | 'unsafe-timelock'
  | 'bad-beacon'
  | 'too-early'
  | 'network';

export class BallotError extends Error {
  readonly code: BallotErrorCode;

  constructor(code: BallotErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'BallotError';
    this.code = code;
  }
}
