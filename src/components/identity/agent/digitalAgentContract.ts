// The Digital Agent's own profile contract (DigitalAgent.sol): each person
// deploys one on their own node (silently, under the trust given at sign-in),
// and it is made public, so that others can show their name and country.
import { deploy, myContracts, publicRead, read, write } from '../../../services/ibc';
import { cardMarker, visibleLanguages, withMarkers } from '../../../services/people/marker';
import { DIGITAL_AGENT } from '../../../services/contractSources';
import type { AccountKind, IContract } from '../../../services/interfaces';
import { ACCOUNT_KINDS } from '../../onboarding/accountKinds';
import { safePhoto } from '../../../utils/safePhoto';

// The deploy's label: how this app tells its profile from other apps' contracts of the same source.
const DIGITAL_AGENT_CONTRACT_NAME = 'unique-gloki-engage-digital-agent-contract';

export interface DigitalAgentProfileFields {
  displayName: string;
  photo: string;
  country: string;
  languages: string[];
  // Omit the key (never set it to undefined) when unknown, so it can't mask
  // the local cache's value in useDigitalAgent's merge.
  accountKind?: AccountKind;
}

// The profile's languages also hold the app's own notes, entries that begin with
// "x-" (services/people/marker.ts). No screen is given them, and a save keeps them.

/** The signed-in person's profile contract, if they have one. */
export async function findOwnProfileId(): Promise<string | null> {
  return (await myContracts()).find((c) => c.name === DIGITAL_AGENT_CONTRACT_NAME)?.id ?? null;
}

/** A profile's languages as stored, the app's own entries included. */
export async function readProfileLanguages(contractId: string, host?: { server: string; agent: string }): Promise<string[]> {
  const result = (await read(contractId, 'get_profile', {}, { host })) as { languages?: unknown } | null;
  return Array.isArray(result?.languages) ? result.languages.filter((l): l is string => typeof l === 'string') : [];
}

/** Writes the card's marker into the signed-in person's profile, unless it is there. */
export async function setProfileMarker(profileId: string, cardId: string, { quiet = false }: { quiet?: boolean } = {}): Promise<void> {
  const current = (await read(profileId, 'get_profile')) as Record<string, unknown>;
  const languages = Array.isArray(current.languages) ? (current.languages as string[]) : [];
  if (languages.includes(cardMarker(cardId))) return;
  await write(profileId, 'set_profile', {
    display_name: String(current.displayName ?? ''),
    photo: String(current.photo ?? ''),
    country: String(current.country ?? ''),
    languages: withMarkers(languages, cardId),
  }, { quiet });
}

export function findDigitalAgentContract(contracts: IContract[]): IContract | undefined {
  return contracts.find((c) => c.name === DIGITAL_AGENT_CONTRACT_NAME);
}

/**
 * Deploys the profile contract if this agent doesn't have one yet, or writes
 * to the existing one, so editing a profile never makes a second contract.
 * Returns the contract id either way.
 */
export async function saveDigitalAgentProfile({
  existingContractId,
  fields,
}: {
  existingContractId: string | null;
  fields: DigitalAgentProfileFields;
}): Promise<string> {
  const profile = {
    display_name: fields.displayName,
    photo: safePhoto(fields.photo),
    country: fields.country,
    languages: fields.languages,
  };
  if (!existingContractId) {
    return deploy({
      ...DIGITAL_AGENT,
      name: DIGITAL_AGENT_CONTRACT_NAME,
      args: { ...profile, account_kind: fields.accountKind ?? '' },
    });
  }
  const kept = (await readProfileLanguages(existingContractId)).filter((l) => l.startsWith('x-'));
  await write(existingContractId, 'set_profile', { ...profile, languages: [...visibleLanguages(profile.languages), ...kept] });
  if (fields.accountKind) await write(existingContractId, 'set_account_kind', { kind: fields.accountKind });
  return existingContractId;
}

/**
 * A profile: the signed-in person's own copy, or another person's public copy on their node.
 * `publicly`: the public copy in any case, which needs no approval from anyone.
 */
export async function readDigitalAgentProfile({
  serverUrl,
  publicKey,
  contractId,
  publicly = false,
  limitMs,
}: {
  serverUrl: string;
  publicKey: string;
  contractId: string;
  publicly?: boolean;
  /** How long the person's own node may take to answer (services/ibc.ts `read`). */
  limitMs?: number;
}): Promise<DigitalAgentProfileFields | null> {
  const host = { server: serverUrl, agent: publicKey };
  const result = (await (publicly
    ? publicRead(host, contractId, 'get_profile')
    : read(contractId, 'get_profile', {}, { host, limitMs }))) as Record<string, unknown> | null;
  if (!result) return null;
  const kind = result.accountKind as AccountKind;
  return {
    displayName: String(result.displayName ?? ''),
    // Another person's node answers this: only a picture is passed on (utils/safePhoto.ts).
    photo: safePhoto(result.photo),
    country: String(result.country ?? ''),
    languages: Array.isArray(result.languages) ? visibleLanguages(result.languages as string[]) : [],
    ...(ACCOUNT_KINDS.includes(kind) ? { accountKind: kind } : {}),
  };
}
