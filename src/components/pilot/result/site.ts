import { moments, paths, type RecordRef } from '../../../services/pilot';
import { DEMO_RECORD } from '../../../services/demo/pilot';

// What the people who run this site set for its result pages, at build time.
// All four are optional. A result's address names its server and publisher, so
// anyone can make this page show a record of their own: nothing here is said of
// a record unless its publisher is on the list.
//
// VITE_PILOT_PUBLISHERS   Who publishes here in the site's name, comma-separated
//                         `<server origin>|<agent id>` pairs, for example
//                         https://node1.example.org|0x1234…. Empty: every result
//                         is shown as its publisher's claim, with no document.
// VITE_PILOT_CREDIT_LINE  One sentence on who ran the round, printed as it is, in
//                         the words the organizations named in it agreed to.
//                         Shown for a listed publisher only.
// VITE_PILOT_CONTACT      An email address or an https link, for questions and for
//                         asking to have a name removed.
// VITE_PILOT_SOURCE_URL   The https address of the source code this site is built from.

/** Whether this site knows the publisher: `listed`, `other`, or `unknown` when it has no list. */
export type Standing = ReturnType<typeof paths.publisherStanding>;

/** How this site stands to the publisher of a record. In the demo layer the sample round's organizer is the list. */
export function standingOf(record: RecordRef, demo: boolean): Standing {
  const list = demo ? publisherLine(DEMO_RECORD) : import.meta.env.VITE_PILOT_PUBLISHERS;
  return paths.publisherStanding(list, record);
}

/** A publisher as the list names it. */
export const publisherLine = ({ server, agent }: Pick<RecordRef, 'server' | 'agent'>): string => `${server.replace(/\/+$/, '')}|${agent}`;

export const creditLine = (standing: Standing): string =>
  (standing === 'listed' && import.meta.env.VITE_PILOT_CREDIT_LINE?.trim()) || '';

/** Where to write to: the words to show, and a link when it is an address or a web page. */
export function contact(): { text: string; href?: string } | null {
  const text = import.meta.env.VITE_PILOT_CONTACT?.trim();
  if (!text) return null;
  if (/^[^\s@/:?&]+@[^\s@/:?&]+$/.test(text)) return { text, href: `mailto:${text}` };
  return { text, href: moments.httpsLink(text) || undefined };
}

export const sourceUrl = (): string => moments.httpsLink(import.meta.env.VITE_PILOT_SOURCE_URL?.trim());
