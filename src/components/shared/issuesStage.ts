// The stage the Issues page showed last in this browser tab, so the Issues tab of the
// main bar (StageFooter) goes back to it. Kept for the tab only, never sent.

/** The stage the Issues page showed last in this tab, so the Issues tab goes back to it. */
const LAST_STAGE_KEY = 'gloki.issuesStage';
const STAGES = ['problem', 'proposals', 'vote', 'mandate'] as const;

export function rememberIssuesStage(stage: string): void {
  try {
    if ((STAGES as readonly string[]).includes(stage)) sessionStorage.setItem(LAST_STAGE_KEY, stage);
  } catch {
    // A browser that keeps no session storage opens the first stage.
  }
}

export function issuesPath(): string {
  try {
    const stage = sessionStorage.getItem(LAST_STAGE_KEY);
    if (stage && (STAGES as readonly string[]).includes(stage)) return `/stage/${stage}`;
  } catch {
    // As above.
  }
  return '/stage/problem';
}
