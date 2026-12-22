// The people of the sample round (docs/PILOT.md). All invented. Six come from
// the shared demo personas (fixtures/identity.ts); the rest live here, so no
// other demo community changes. Pure: `.ts` imports only, no browser APIs.
//
// A person's place in this list is their number in the sample dataset
// (sampleRound.ts). Number 0 is the signed-in viewer, who is also the organizer
// in the demo, so the organizer's page can be shown.
import { getPersona } from '../fixtures/identity.ts';
import type { CreditChoice } from '../../pilot/types.ts';

export interface SamplePerson {
  /** Demo id. The viewer's is swapped for the signed-in id when it is shown (state.ts). */
  key: string;
  firstName: string;
  lastName: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** How they asked to be named on the result; null: they never said, so they are not listed. */
  credit: CreditChoice | null;
}

/** The viewer's id inside the stored round. */
export const VIEWER = 'demo-pilot-viewer';

function persona(key: string, credit: CreditChoice | null): SamplePerson {
  const p = getPersona(key);
  if (!p) throw new Error(`pilot demo: no persona ${key}`);
  return { key, firstName: p.firstName, lastName: p.lastName, country: p.country, credit };
}

const person = (id: string, firstName: string, lastName: string, country: string, credit: CreditChoice | null): SamplePerson =>
  ({ key: `demo-user-pilot-${id}`, firstName, lastName, country, credit });

export const PEOPLE: readonly SamplePerson[] = [
  { key: VIEWER, firstName: 'Sam', lastName: 'Holm', country: 'DK', credit: null }, // 0, chooses in the app
  persona('demo-user-ng-amina', 'full'), // 1
  persona('demo-user-de-anika', 'first'), // 2
  persona('demo-user-in-priya', 'full'), // 3
  persona('demo-user-br-lucas', 'full'), // 4
  persona('demo-user-it-sofia', 'full'), // 5
  person('wanjiru', 'Wanjiru', 'Kamau', 'KE', 'full'), // 6
  person('brian', 'Brian', 'Otieno', 'KE', 'first'), // 7
  person('faith', 'Faith', 'Chebet', 'KE', 'full'), // 8
  person('chidi', 'Chidi', 'Okafor', 'NG', 'full'), // 9
  person('tunde', 'Tunde', 'Adeyemi', 'NG', 'country'), // 10
  person('chikondi', 'Chikondi', 'Banda', 'MW', 'first'), // 11
  person('thoko', 'Thoko', 'Phiri', 'MW', null), // 12
  person('patrick', 'Patrick', 'Ilunga', 'CD', 'country'), // 13
  person('grace', 'Grâce', 'Mbuyi', 'CD', 'full'), // 14
  person('jonas', 'Jonas', 'Weber', 'DE', 'none'), // 15
  person('leyla', 'Leyla', 'Demir', 'DE', 'full'), // 16
  person('freja', 'Freja', 'Lund', 'DK', 'first'), // 17
  person('arjun', 'Arjun', 'Mehta', 'IN', 'none'), // 18
  person('kavya', 'Kavya', 'Reddy', 'IN', 'full'), // 19
  person('camila', 'Camila', 'Souza', 'BR', 'country'), // 20
];

const byKey = new Map(PEOPLE.map((p) => [p.key, p]));

export const personOf = (key: string): SamplePerson | undefined => byKey.get(key);
export const keyOf = (index: number): string => PEOPLE[index].key;
export const nameOf = (p: SamplePerson): string => `${p.firstName} ${p.lastName}`;

/** The name of the member the demo is seen as. */
export const VIEWER_NAME = nameOf(PEOPLE[0]);
