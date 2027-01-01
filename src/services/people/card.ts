// A person's card (PersonCard.sol, on their own node): the few lines they show
// about themselves, and what someone needs to write to them. Their profile
// names it (marker.ts). Another person's card is read from their node, unsigned;
// what it answers is a stranger's data and is checked here.
import { PERSON_CARD } from '../contractSources';
import { currentAgent, deploy, myContracts, read, write } from '../ibc';
import { coded, errorCode } from '../errorText';
import { isDemoDataMode } from '../dataMode';
import { hasPeople } from '../../features';
import { getCommunityMembers, isGlokiEngageCommunityContract } from '../contracts/glokiEngageCommunity';
import { findOwnProfileId, readProfileLanguages, setProfileMarker } from '../../components/identity/agent/digitalAgentContract';
import { cardIdFrom } from './marker';
import { pointerOf, rememberPerson, type Pointer } from './pointers';

export interface PersonCardView {
  id: string;
  owner: string;
  about: string;
  links: string[];
  keyRecord: string;
  inbox: string;
  /** The device that reads their messages, as signed by them: checked in messages/inner.ts. */
  device: string;
}

const KEY_RECORD_HEX = 2 + 1258 * 2;
const DEVICE_RECORD_HEX = 2 + 135 * 2;
const ID = /^0x[0-9a-f]{64}$/i;

const text = (value: unknown, max: number): string => (typeof value === 'string' && value.length <= max ? value : '');

/** What get_card answered, held to what the contract should allow. Null when it is not this person's. */
function cardFrom(id: string, owner: string, answer: unknown): PersonCardView | null {
  if (!answer || typeof answer !== 'object') return null;
  const named = answer as Record<string, unknown>;
  // Several results come as a list; named fields are read too.
  const [cardOwner, about, links, keyRecord, inbox, device] = Array.isArray(answer)
    ? (answer as unknown[])
    : [named.cardOwner, named.text, named.urls, named.record, named.box, named.deviceRecord];
  if (typeof cardOwner !== 'string' || cardOwner.toLowerCase() !== owner.toLowerCase()) return null;
  return {
    id,
    owner: cardOwner,
    about: text(about, 1200),
    links: (Array.isArray(links) ? links : [])
      .filter((l): l is string => typeof l === 'string' && l.length <= 200 && l.startsWith('https://'))
      .slice(0, 3),
    keyRecord: typeof keyRecord === 'string' && keyRecord.length === KEY_RECORD_HEX ? keyRecord.toLowerCase() : '',
    inbox: typeof inbox === 'string' && ID.test(inbox) ? inbox : '',
    device: typeof device === 'string' && device.length === DEVICE_RECORD_HEX ? device.toLowerCase() : '',
  };
}

/**
 * A person's node and profile, from what was read before or from the reader's
 * own community copies. Null: they are in none of them. Throws with the code
 * `unreachable` when one could not be read and the others do not name them.
 */
export async function findPointer(agent: string): Promise<Pointer | null> {
  const known = pointerOf(agent);
  if (known) return known;
  let failure: unknown;
  const mine = await myContracts().catch((err) => {
    throw errorCode(err) ? err : coded('Your node did not answer', 'unreachable', err);
  });
  for (const c of mine) {
    if (c.role !== 'partner' || !isGlokiEngageCommunityContract({ contract: c.contract ?? '' })) continue;
    // One community that cannot be read says nothing about the others.
    const members = await getCommunityMembers(c.id).catch((err: unknown) => {
      failure = err ?? true;
      return [];
    });
    for (const m of members) {
      rememberPerson(m.agent, { node: m.address, profile: m.profile ?? '' });
    }
    const found = pointerOf(agent);
    if (found) return found;
  }
  if (failure) throw coded('A community could not be read', 'unreachable', failure);
  return null;
}

/**
 * Another person's card, from their node: null when they have none. Throws with
 * the code `unreachable` when their node gave no answer, which is not the same.
 */
export async function readCard(agent: string): Promise<PersonCardView | null> {
  const me = currentAgent();
  if (me && me.toLowerCase() === agent.toLowerCase()) return myCard();
  const pointer = await findPointer(agent);
  if (!pointer) return null;
  const host = { server: pointer.node, agent };
  try {
    const id = cardIdFrom(await readProfileLanguages(pointer.profile, host));
    if (!id) return null;
    return cardFrom(id, agent, await read(id, 'get_card', {}, { host }));
  } catch (err) {
    const code = errorCode(err);
    // The node answered that there is nothing there to read.
    if (code === 'not-found' || /no public contract|no such contract/i.test(err instanceof Error ? err.message : '')) return null;
    throw coded('Their node did not answer', 'unreachable', err);
  }
}

/** The signed-in person's card contract: the one their profile names, else the first of them. `orMake`: the caller makes one when there is none. */
async function myCardId(orMake = false): Promise<string | null> {
  const mine = (await myContracts(false, orMake ? PERSON_CARD.contractName : undefined))
    .filter((c) => c.role === 'partner' && (c.contract ?? '').split(':').pop() === PERSON_CARD.contractName)
    .map((c) => c.id)
    .sort();
  if (mine.length < 2) return mine[0] ?? null;
  const profile = await findOwnProfileId();
  const named = profile ? cardIdFrom(await readProfileLanguages(profile)) : null;
  return named && mine.includes(named) ? named : mine[0];
}

/** Writes the marker again where it went missing. Never asks the person, never fails the caller. */
async function healMarker(cardId: string): Promise<void> {
  const profile = await findOwnProfileId();
  if (profile) await setProfileMarker(profile, cardId, { quiet: true });
}

const healed = new Set<string>();

/** The signed-in person's own card, or null. */
export async function myCard(): Promise<PersonCardView | null> {
  const me = currentAgent();
  if (!me || isDemoDataMode()) return null;
  const id = await myCardId();
  if (!id) return null;
  const card = cardFrom(id, me, await read(id, 'get_card'));
  if (card && (hasPeople('messages') || hasPeople('profiles')) && !healed.has(me)) {
    healed.add(me);
    void healMarker(id).catch(() => healed.delete(me));
  }
  return card;
}

let making: { agent: string; id: Promise<string> } | null = null;

/** The person's card, made now if they have none. */
export async function ensureCard({ quiet }: { quiet: boolean }): Promise<string> {
  const me = currentAgent();
  if (!me || isDemoDataMode()) throw coded('Not signed in to a node', 'signed-out');
  const found = await myCardId(true);
  if (found) return found;
  if (making?.agent !== me) {
    const id = deploy({ ...PERSON_CARD, name: 'Person card', args: {}, quiet }).finally(() => {
      making = null;
    });
    making = { agent: me, id };
  }
  return making.id;
}

/** From a click: saves the public page, making the card and writing the marker when absent. */
export async function savePage(about: string, links: string[]): Promise<void> {
  const profile = await findOwnProfileId();
  if (!profile) throw coded('Set up your profile first', 'not-found');
  const id = await ensureCard({ quiet: false });
  // The link first: to a card with nothing on it, it shows nothing. So whichever step fails, the page is as it was.
  await setProfileMarker(profile, id);
  await write(id, 'set_page', { text: about, urls: links });
}
