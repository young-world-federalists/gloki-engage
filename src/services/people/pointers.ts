// Where a person can be read: their node and their profile contract. An agent
// id alone does not say. Whatever reads a list that names both (a community's
// members, the forum's participants) notes them here, for this page's life only:
// signing out reloads the page.

export interface Pointer {
  node: string;
  profile: string;
}

const known = new Map<string, Pointer>();

export function rememberPerson(agent: string, pointer: Pointer): void {
  if (!agent || !pointer.node || !pointer.profile) return;
  known.set(agent.toLowerCase(), { node: pointer.node, profile: pointer.profile });
}

export function pointerOf(agent: string): Pointer | null {
  return known.get(agent.toLowerCase()) ?? null;
}
