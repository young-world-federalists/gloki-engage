// Asking a person again moves the request to the newest of those that wait on
// them (GlokiVerification.sol). They read the newest 100, so a request that
// others have buried is seen again. Offered once a request has waited an hour.
const HOUR_MS = 60 * 60 * 1000;

/** Whether a request sent at `at` (ms) and still waiting may be sent once more. */
export function mayAskAgain(at: number, now: number = Date.now()): boolean {
  return at > 0 && now - at > HOUR_MS;
}
