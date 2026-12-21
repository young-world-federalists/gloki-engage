// The published record of a finished round on the real network (W1): an open
// issue holding the frozen texts and the credits people chose (docs/PILOT.md,
// decision 10). The two reads are unsigned and work with no session; they
// never take or send the community's reader pass. Implements `RecordApi`.
//
// What others can do to a record. It is an open issue, so anyone may become a
// guest and add proposals, comments and likes of their own. Only its author
// can change its text, properties or stage, and an issue deployed open can
// never become members-only. A reader therefore takes the author's property
// `pilot_public` and the proposals it names, checks that the author wrote
// them, and looks at nothing else. A proposal's text cannot be changed by
// anyone; the property can, by the author: the record is the organizer's word
// for everything but the texts and the count, which the reader checks.
import { deploy, publicRead, read, write } from '../../ibc';
import { INITIATIVE } from '../../contractSources';
import { NO_PASS } from '../../contracts/glokiEngageCommunity';
import { checkLabel, draftIdOfLabel, joinDraftText, placeCounts, sameAgent, splitDraftText } from '../rules';
import type {
  CreditChoice, PlaceCount, PublicRecord, PublicResult, PublishedCredit, PublishedText, RecordRef, RecountVerdict, RoundRef,
} from '../types';
import {
  RECORD_PROPERTY, ballotLinkOf, coded, listCredits, listDrafts, peopleOf, pilotError, readRound, roundIssue, signedIn, myNode,
  type Person,
} from './round';
import { publicCount, publicLabels, publicRecount } from './twoBallots';

const PUBLIC_PROPERTY = 'pilot_public';
/** A country shown beside a listed name is shared by at least this many listed people. */
const SMALLEST_COUNTRY = 3;
/** Ballots can be opened for a day after the boxes' round; past this a count is as complete as it gets. */
const OPENING_ENDS_MS = 25 * 3600_000;

// ─── Publishing ─────────────────────────────────────────────────────────────

/** The credits as each person chose. Someone who chose nothing is not listed. */
function creditsOf(people: Person[], choices: Map<string, CreditChoice>, authors: string[]): { credits: PublishedCredit[]; unlisted: number } {
  const listed = people.flatMap((p) => {
    const choice = choices.get(p.agent.toLowerCase()) ?? 'none';
    if (choice === 'none') return [];
    const name = choice === 'full' ? p.name : choice === 'first' ? p.name.split(/\s+/)[0] : '';
    return [{ name: name || null, country: p.country || null, wrote: authors.some((a) => sameAgent(a, p.agent)) }];
  });
  const sharing = new Map<string, number>();
  for (const { country } of listed) if (country) sharing.set(country, (sharing.get(country) ?? 0) + 1);
  const credits = listed.map((c) => ({ ...c, country: c.country && sharing.get(c.country)! >= SMALLEST_COUNTRY ? c.country : null }));
  // By name, not in the order people joined, which would tell who the unnamed ones are.
  const order = (c: PublishedCredit) => `${c.wrote ? 0 : 1}${c.name === null ? 1 : 0}${c.name ?? c.country ?? ''}`;
  credits.sort((a, b) => order(a).localeCompare(order(b)));
  return { credits, unlisted: people.length - listed.length };
}

export function publishRecord(ref: RoundRef): Promise<RecordRef> {
  return coded(async () => {
    const me = signedIn();
    const round = await readRound(ref);
    if (!sameAgent(round.organizer, me)) throw pilotError('not-organizer', 'only the organizer can publish the record');
    if (round.record) return round.record;
    if (!round.ballot) throw pilotError('no-ballot', 'the round has no ballot this app can read');
    const closedAt = Date.parse(round.settings.voteCloses);
    if (Date.now() < closedAt) throw pilotError('not-counted', 'voting is still open');
    const { ballot, settings: { decides } } = round;
    const { deciding } = await publicCount(ballot, decides);
    if (deciding.counted + deciding.spoiled < deciding.cast && Date.now() < closedAt + OPENING_ENDS_MS) {
      throw pilotError('not-counted', 'the ballots are not all counted yet');
    }

    const [labels, drafts, credits, people] = await Promise.all([publicLabels(ballot), listDrafts(ref), listCredits(ref), peopleOf(ref.community)]);
    if (labels.length === 0) throw pilotError('no-ballot', 'the ballot lists no drafts');
    const frozen = labels.map((label) => {
      const draft = drafts.find((d) => d.id === draftIdOfLabel(label));
      if (!draft || !checkLabel(label, draft)) throw pilotError('text-mismatch', 'a draft is not the text people voted on');
      return draft;
    });
    const choices = new Map(credits.map((c) => [c.agent.toLowerCase(), c.choice]));
    // A name or a country that could not be read just now must not be printed as if the person had none.
    const unread = people.filter((p) => !p.known).length;
    if (unread > 0) throw pilotError('names-unread', `the profiles of ${unread} members could not be read; try again in a minute`);

    const record = await deploy({
      ...INITIATIVE,
      name: round.title,
      args: { description: round.title, explanation: round.brief, links: [], countries: [], members_only: false },
    });
    const [solutions] = (await read(record, 'get_parts')) as [string, string];
    const texts: [number, number][] = [];
    for (const draft of frozen) {
      const written = await write(record, 'add_proposal', {
        text: joinDraftText(draft), co_authors: [], commitments: [], sources: '[]', metrics: [], cause_id: String(draft.id),
      }, { at: solutions });
      texts.push([draft.id, Number(written)]);
    }
    const value = {
      v: 1, title: round.title, brief: round.brief, communityName: round.communityName, ballot, decides, closedAt,
      publishedAt: Date.now(), texts, places: placeCounts(people.map((p) => p.country)),
      ...creditsOf(people, choices, frozen.map((d) => d.author)),
    };
    await write(record, 'set_property', { key: PUBLIC_PROPERTY, value: JSON.stringify(value) });

    // The round points to the record only once a stranger can read it, whole.
    const at: RecordRef = { server: myNode(), agent: me, record };
    const seen = await readPublicRecord(at);
    if (!labels.every((label, i) => seen.texts[i] && checkLabel(label, seen.texts[i]))) {
      throw pilotError('text-mismatch', 'the published texts are not the ones people voted on');
    }
    await (await roundIssue(ref)).write({ name: 'set_property', values: { key: RECORD_PROPERTY, value: JSON.stringify({ v: 1, ...at }) } });
    return at;
  });
}

// ─── Reading, by anyone ─────────────────────────────────────────────────────

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const count = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object') : [];
const isCountry = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{2}$/.test(v);

const placeOf = (p: Record<string, unknown>): PlaceCount[] =>
  p.kind === 'region' || (p.kind === 'country' && isCountry(p.code)) ? [{ kind: p.kind, code: text(p.code), count: count(p.count) }] : [];

function publishedProperty(properties: { key: string; value: string }[]): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(properties.find((p) => p.key === PUBLIC_PROPERTY)?.value ?? 'null');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The proposals the record names, when its author wrote them for that draft. */
function textsOf(named: unknown, proposals: { id: string; text: string; author: string; causeId: string }[], author: string): PublishedText[] {
  if (!Array.isArray(named) || named.length === 0) throw pilotError('not-a-record', 'the record holds no texts');
  return named.map((pair: unknown) => {
    const [id, at] = Array.isArray(pair) ? (pair as unknown[]).map(Number) : [];
    const found = proposals.find((p) => Number(p.id) === at && p.causeId === String(id) && sameAgent(p.author, author));
    if (!found) throw pilotError('not-a-record', 'a text of the record is missing');
    return { id, ...splitDraftText(found.text) };
  });
}

export function readPublicRecord(ref: RecordRef): Promise<PublicRecord> {
  return coded(async () => {
    const host = { server: ref.server, agent: ref.agent };
    // An open issue takes any pass: the empty one, never a community's.
    const ask = (method: string, at?: string) => publicRead(host, ref.record, method, { pass: NO_PASS }, at ? { at } : {});
    const refuse = (err: unknown): never => {
      const message = err instanceof Error ? err.message : String(err);
      if (/members only|no public contract|unknown method/i.test(message)) throw pilotError('not-a-record', 'this address is not a published record', err);
      throw err;
    };
    const [details, properties, proposals] = (await Promise.all([
      ask('get_details'),
      ask('get_properties'),
      (publicRead(host, ref.record, 'get_parts') as Promise<[string, string]>).then(([solutions]) => ask('get_proposals', solutions)),
    ]).catch(refuse)) as [{ author: string }, { key: string; value: string }[], Parameters<typeof textsOf>[1]];
    const v = publishedProperty(properties);
    const ballot = ballotLinkOf((v?.ballot ?? null) as Record<string, unknown> | null);
    // The address says who published it: another person's issue is not their record.
    if (!v || v.v !== 1 || !ballot || !sameAgent(details.author, ref.agent) || (v.decides !== 'approval' && v.decides !== 'quadratic')) {
      throw pilotError('not-a-record', 'this address is not a published record');
    }
    return {
      v: 1,
      ref,
      title: text(v.title),
      brief: text(v.brief),
      communityName: text(v.communityName),
      ballot,
      decides: v.decides,
      closedAt: count(v.closedAt),
      publishedAt: count(v.publishedAt),
      texts: textsOf(v.texts, proposals, ref.agent),
      credits: list(v.credits).map((c) => ({ name: text(c.name) || null, country: isCountry(c.country) ? c.country : null, wrote: c.wrote === true })),
      places: list(v.places).flatMap(placeOf),
      unlisted: count(v.unlisted),
    };
  });
}

export function readPublicResult(ref: RecordRef): Promise<PublicResult> {
  return coded(async () => {
    const record = await readPublicRecord(ref);
    const [result, labels, recount] = await Promise.all([
      publicCount(record.ballot, record.decides),
      publicLabels(record.ballot),
      // A recount this browser cannot make does not hide the result; the page says it is missing.
      publicRecount(record.ballot).catch((err: unknown): RecountVerdict => ({ state: 'unavailable', detail: err instanceof Error ? err.message : String(err) })),
    ]);
    const textMatches: Record<number, boolean> = {};
    // Every draft on the ballot is answered for, also one the record leaves out; and none the ballot does not hold passes.
    for (const { id } of record.texts) textMatches[id] = false;
    for (const label of labels) {
      const id = draftIdOfLabel(label);
      if (id === null) continue;
      const published = record.texts.find((d) => d.id === id);
      textMatches[id] = !!published && checkLabel(label, published);
    }
    return { record, result, textMatches, recount };
  });
}
