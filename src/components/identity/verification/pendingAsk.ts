import { agentToAsk } from '../../../utils/vouchRequest';

// A person who opens a verified person's link before they have a profile is
// sent to the welcome steps first. The id they came to ask is kept for this
// tab only, so the welcome's last step can bring them back to the same request.
const KEY = 'gloki.pendingAsk';

/** Remember who the person came to ask. Only a well-formed agent id is kept. */
export function rememberPendingAsk(text: string): void {
  const agent = agentToAsk(text);
  if (!agent) return;
  try {
    sessionStorage.setItem(KEY, agent);
  } catch {
    // Storage is closed (private mode): the person pastes the link again.
  }
}

/** The agent id the person came to ask, or '' when there is none. */
export function pendingAsk(): string {
  try {
    return agentToAsk(sessionStorage.getItem(KEY) ?? '') ?? '';
  } catch {
    return '';
  }
}

export function clearPendingAsk(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
