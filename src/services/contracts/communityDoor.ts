// A person's door (CommunityDoor.sol, on their own node): someone they invited
// to a members-only community knocks there when the community refuses them,
// and the inviter's app shows the knock and asks them to let the person in.
// The newcomer sends nothing by hand (Eston, 22 Dec 2026: "Should be a click
// to join"). A knock lets no one in: only a member's let_in does.
//
// Each person has one door for all their invitations, made the first time
// they copy an invitation to a members-only community. It is found again on
// any device from the contracts their node holds.
import { DOOR } from '../contractSources';
import { currentAgent, deploy, myContracts, onEvent, read, write, type ContractHost } from '../ibc';
import { isDemoDataMode } from '../dataMode';

export interface Knock {
  agent: string;
  community: string;
  node: string;
  profile: string;
  name: string;
  at: number;
}

let door: { agent: string; id: Promise<string | null> } | null = null;

/** The signed-in person's door, if they have one. Throws when their node did not say. */
function findMyDoor(): Promise<string | null> {
  const agent = currentAgent();
  if (!agent || isDemoDataMode()) return Promise.resolve(null);
  if (door?.agent === agent) return door.id;
  const id = myContracts(false, DOOR.contractName)
    // The node names a contract "<file>:<name>"; the door is the one this person deployed (a partner of it).
    .then((list) => list.find((c) => (c.contract ?? '').split(':').pop() === DOOR.contractName && c.role === 'partner')?.id ?? null);
  door = { agent, id };
  void id.catch(() => null).then((found) => {
    if (!found && door?.id === id) door = null; // not there yet, or not known: look again next time
  });
  return id;
}

let making: Promise<string> | null = null;

/**
 * The person's door, made now if they have none. `quiet`: never opens the
 * node's page (a person who trusted the app before doors existed approves the
 * first one there), and throws instead.
 */
export async function ensureMyDoor({ quiet = false }: { quiet?: boolean } = {}): Promise<string> {
  const found = await findMyDoor();
  if (found) return found;
  if (!making) {
    making = deploy({ ...DOOR, name: 'Door', args: {}, quiet })
      .then((id) => {
        const agent = currentAgent();
        if (agent) door = { agent, id: Promise.resolve(id) };
        return id;
      })
      .finally(() => {
        making = null;
      });
  }
  return making;
}

/**
 * Knocks at the inviter's door: tells them this person wants to join
 * `community`. Joins the door as a guest first, through the inviter's node.
 * `quiet`: never opens the node's page (a knock with no click behind it), and throws instead.
 */
export async function knock(
  { door: doorId, host, community }: { door: string; host: ContractHost; community: string },
  me: { node: string; profile: string; name: string },
  { quiet = false }: { quiet?: boolean } = {},
): Promise<void> {
  await write(doorId, 'knock', { community, node: me.node, profile: me.profile, name: me.name.slice(0, 60) }, { guest: { host, ...DOOR }, quiet });
}

/** Every knock at the person's own door, newest first; none without a door. */
export async function knocksAtMyDoor(): Promise<Knock[]> {
  const id = await findMyDoor().catch(() => null);
  if (!id) return [];
  const list = (await read(id, 'get_knocks')) as Record<string, unknown>[] | null;
  return (list ?? [])
    .map((k) => ({
      agent: String(k.agent ?? ''),
      community: String(k.community ?? ''),
      node: String(k.node ?? ''),
      profile: String(k.profile ?? ''),
      name: String(k.name ?? ''),
      at: Number(k.at ?? 0) * 1000,
    }))
    .sort((a, b) => b.at - a.at);
}

/** Calls `listener` when someone knocks at the person's door (their node holds it, so its events reach them). */
export function onKnock(listener: () => void): () => void {
  return onEvent((event) => {
    if (!event.contract || event.action !== 'contract_write') return;
    void findMyDoor().then((id) => {
      if (id && id === event.contract) listener();
    }, () => undefined);
  });
}
