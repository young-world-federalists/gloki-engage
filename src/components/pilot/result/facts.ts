import type { TFunction } from '../../../i18n';
import { rules, type BallotKind, type MethodResult, type PublicRecord, type PublishedCredit, type RoundResult } from '../../../services/pilot';
import { getCountryName } from '../../../utils/countries';
import { regionOf, type RegionId } from '../../../utils/regions';
import { ballotCheckText } from '../shared/ballotCheck';

// The sentences of a result, said the same way on the member page, the public
// page and in the resolution document. Each claims only what the count and the
// record hold.

/** Two orders at least this alike (Kendall's tau-b) are called "almost the same", and "similar". */
const ALMOST_SAME = 0.8;
const SIMILAR = 0.4;
/** Groups smaller than this are never shown by place, whatever the record says. */
const SMALLEST_GROUP = 3;

// ─── Methods ────────────────────────────────────────────────────────────────

/** The method as a column heading. */
export const methodName = (t: TFunction, kind: BallotKind): string =>
  kind === 'approval' ? t('pilot.result.method.approval', 'Approval') : t('pilot.result.method.quadratic', 'Quadratic');

/** Beside a number of ballots of both methods together: why it is not the number of voters. */
export const twoEachText = (t: TFunction): string =>
  t('pilot.result.ballots.twoEach', 'Each voter could send two ballots, one of each kind.');

/** The method inside a sentence. */
const methodInSentence = (t: TFunction, kind: BallotKind): string =>
  kind === 'approval' ? t('pilot.result.method.approvalLong', 'approval voting') : t('pilot.result.method.quadraticLong', 'quadratic voting');

export function totalText(t: TFunction, kind: BallotKind, n: number): string {
  if (kind === 'approval' && n === 0) return t('pilot.result.approvalsNone', '0 approvals');
  if (kind === 'approval') return n === 1 ? t('pilot.result.approval', '1 approval') : t('pilot.result.approvals', '{n} approvals', { n });
  return n === 1 ? t('pilot.result.vote', '1 vote') : t('pilot.result.votes', '{n} votes', { n });
}

/** What the winner got under one method: "10 of 19 approved it." */
export function supportText(t: TFunction, method: MethodResult, id: number): string {
  const n = method.totals[id] ?? 0;
  if (method.kind === 'quadratic') return t('pilot.result.support.quadratic', 'It got {total} in quadratic voting.', { total: totalText(t, 'quadratic', n) });
  // The ballots that were read are the ones that can approve; mostly all of them.
  return method.counted === method.cast
    ? t('pilot.result.support.approval', '{n} of {v} voters approved it.', { n, v: method.cast })
    : t('pilot.result.support.approvalCounted', 'It was approved on {n} of the {v} ballots that were counted.', { n, v: method.counted });
}

/** The winner's support under both methods, the deciding one before the other. */
export const bothSupportText = (t: TFunction, result: RoundResult): string =>
  [result.deciding, result.comparison]
    .map((m) => (m && result.winner !== null ? supportText(t, m, result.winner) : ''))
    .filter(Boolean).join(' ');

export const turnoutText = (t: TFunction, method: MethodResult, eligible: number): string =>
  t('pilot.result.turnout', '{v} of {e} members voted', { v: method.cast, e: eligible });

export const decidedText = (t: TFunction, result: RoundResult): string =>
  t('pilot.result.decided', 'Decided by {method}, as set before voting opened.', { method: methodInSentence(t, result.deciding.kind) });

/** Said when some ballots of a method are missing from its totals; null when all are in. */
export function uncountedText(t: TFunction, method: MethodResult): string | null {
  if (method.counted >= method.cast) return null;
  return t('pilot.result.uncounted', '{method}: {n} of {cast} ballots were counted. The others could not be opened or read.', {
    method: methodName(t, method.kind), n: method.counted, cast: method.cast,
  });
}

/** How a tie at the top was settled; null without one. */
export function tieText(t: TFunction, result: RoundResult): string | null {
  const { tied, brokenBy } = result.tie;
  if (brokenBy === 'none') return null;
  const vars = { n: tied.length, method: methodInSentence(t, result.deciding.kind) };
  if (brokenBy === 'comparison') {
    return t('pilot.result.tie.comparison', '{n} drafts tied for the top place under {method}. The other method decided between them. This rule was set before voting opened.', vars);
  }
  return result.comparison
    ? t('pilot.result.tie.earlier', '{n} drafts tied for the top place under {method}, and the other method did not settle it. The draft written earlier was chosen. This rule was set before voting opened.', vars)
    : t('pilot.result.tie.earlierAlone', '{n} drafts tied for the top place under {method}. The draft written earlier was chosen. This rule was set before voting opened.', vars);
}

// ─── Comparing the two methods ──────────────────────────────────────────────

/** Whether the other method would have ended the same; null when that cannot be said. */
export function otherWinnerText(t: TFunction, result: RoundResult, titleOf: (id: number) => string): string | null {
  const { agreement, comparison, deciding } = result;
  // Without a rank correlation a method gave every draft the same total: its winner is the tie rule's, not the voters'.
  if (!agreement || !comparison || agreement.rankCorrelation === null) return null;
  if (agreement.sameWinner) return t('pilot.result.other.same', 'The other method would have chosen the same draft.');
  const other = rules.resultOf(comparison, deciding, result.eligible).winner;
  return t('pilot.result.other.different', 'The other method would have chosen a different draft: {title}.', { title: other === null ? '' : titleOf(other) });
}

/** How alike the two orders are, in words; null without a comparison. */
export function orderText(t: TFunction, result: RoundResult): string | null {
  const { agreement, deciding } = result;
  if (!agreement) return null;
  const drafts = deciding.order.length;
  if (drafts < 2) return t('pilot.result.order.one', 'There was only one draft, so there is no order to compare.');
  const alike = agreement.rankCorrelation;
  if (alike === null) return t('pilot.result.order.flat', 'One of the methods gave every draft the same total, so the two orders cannot be compared.');
  const order = alike > 0.999
    ? t('pilot.result.order.same', 'The two methods put the drafts in the same order.')
    : alike >= ALMOST_SAME
      ? t('pilot.result.order.almost', 'The two methods put the drafts in almost the same order.')
      : alike >= SIMILAR
        ? t('pilot.result.order.similar', 'The two methods put the drafts in a similar order.')
        : t('pilot.result.order.different', 'The two methods put the drafts in a different order.');
  // With three drafts or fewer the top threes are always the same drafts.
  if (drafts <= 3) return order;
  const n = agreement.top3Overlap;
  const shared = n === 3
    ? t('pilot.result.top3.all', 'Both have the same three drafts at the top.')
    : n === 0
      ? t('pilot.result.top3.none', 'No draft is in the top three of both.')
      : n === 1
        ? t('pilot.result.top3.one', 'One draft is in the top three of both.')
        : t('pilot.result.top3.two', 'Two drafts are in the top three of both.');
  return `${order} ${shared}`;
}

// ─── The record ─────────────────────────────────────────────────────────────

/** A moment of the record, the same for every reader: with its year, in UTC. */
export function recordDate(ms: number, lang: string): string {
  if (!ms) return '';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC', timeZoneName: 'short',
  }).format(ms);
}

/** What the page is a record of and who stands behind it. `credit` is this site's own sentence, or empty. */
export const aboutTexts = (t: TFunction, record: PublicRecord, credit: string): string[] => [
  credit,
  t('pilot.result.about.what', 'Members of {community} wrote draft resolutions together and then voted on them. This is the record of that vote.', { community: record.communityName }),
  t('pilot.result.about.limits', 'It shows what these members chose, and speaks for nobody else.'),
].filter(Boolean);

/** Said when some ballots could be opened by their voters alone (`RecountVerdict.byHand`): the check does not see into them. */
export const byHandText = (t: TFunction, n: number): string =>
  n === 1
    ? t('pilot.result.check.byHandOne', '1 ballot could only be opened by the person who cast it, so this check cannot see what it says. The totals fit all the others.')
    : t('pilot.result.check.byHand', '{n} ballots could only be opened by the people who cast them, so this check cannot see what they say. The totals fit all the others.', { n });

/** What a count that matched has checked, no more than it did. Not "just now": a finished check is kept, so it may be an earlier one. */
export const checkedText = (t: TFunction, ballots: number, byHand = 0): string => byHand > 0
  ? `${t('pilot.result.check.proofs', 'Your browser checked the {n} ballots served here: each has a valid proof against the voters’ list, and none counts twice.', { n: ballots })} ${byHandText(t, byHand)}`
  : t('pilot.result.check.ballots', 'Your browser checked the {n} ballots served here: each has a valid proof against the voters’ list, none counts twice, and they add up to the totals shown.', { n: ballots });

/** What a count made in this browser cannot tell. Always shown beside the count. */
export const cannotTellText = (t: TFunction): string =>
  t('pilot.result.check.cannot', 'It cannot tell who was on the voters’ list, or whether every ballot sent is here.');

/** The limits of the vote itself. The two boxes are known only of the rounds this site stands behind. */
export const limitTexts = (t: TFunction, listed: boolean): string[] => [
  ballotCheckText(t),
  listed ? t('pilot.result.limits.boxes', 'Ballots were sent through two ballot boxes, run by two people. Together those two could have opened ballots before the vote closed.') : '',
  t('pilot.result.limits.people', 'Members are let in by other members. Nothing here proves that each member is a different person.'),
].filter(Boolean);

/** The region the record folds a country into (rules.ts, `placeCounts`: South Africa counts with Africa). */
const regionFor = (code: string): RegionId => (code === 'ZA' ? 'africa' : regionOf(code));

const memberCount = (record: PublicRecord): number => record.credits.length + record.unlisted;

/** The record's places that may be shown. */
const shownPlaces = (record: PublicRecord) => record.places.filter((p) => p.count >= SMALLEST_GROUP);

/**
 * How many countries the members come from, as far as the record tells. It
 * folds small countries into regions, so this is mostly the least it can be:
 * a region of n people holds at least n/2 countries, since a country with
 * three or more is listed on its own.
 */
export function countryCount(record: PublicRecord): { n: number; exact: boolean } {
  const places = shownPlaces(record);
  const listed = new Set(places.filter((p) => p.kind === 'country').map((p) => p.code));
  const named = new Set(record.credits.map((c) => c.country).filter((c): c is string => !!c && !listed.has(c)));
  let n = listed.size;
  for (const region of places.filter((p) => p.kind === 'region' && p.code !== 'other')) {
    const here = [...named].filter((c) => regionFor(c) === region.code);
    here.forEach((c) => named.delete(c));
    n += Math.max(here.length, Math.ceil(region.count / (SMALLEST_GROUP - 1)));
  }
  n += named.size;
  const counted = places.reduce((sum, p) => sum + p.count, 0);
  return { n, exact: places.every((p) => p.kind === 'country') && counted === memberCount(record) };
}

/** "19 of 21 members voted. They chose:". */
export const headlineText = (t: TFunction, result: RoundResult): string =>
  t('pilot.result.headline.voted', '{v} of {e} members voted. They chose:', { v: result.deciding.cast, e: result.eligible });

/**
 * "The 21 members live in at least 9 countries." Said of the members, never of
 * the voters: no record tells where those who voted live. Null when it is one
 * country at the least, or when the places are not those of the voting list
 * (someone joined or left after it was made).
 */
export function countriesText(t: TFunction, record: PublicRecord, eligible: number): string | null {
  const { n, exact } = countryCount(record);
  if (n < 2 || memberCount(record) !== eligible) return null;
  return exact
    ? t('pilot.result.countries.exact', 'The {e} members live in {n} countries.', { e: eligible, n })
    : t('pilot.result.countries.atLeast', 'The {e} members live in at least {n} countries.', { e: eligible, n });
}

function regionName(t: TFunction, code: string): string {
  const names: Record<RegionId, () => string> = {
    africa: () => t('pilot.result.region.africa', 'Africa'),
    asiaPacific: () => t('pilot.result.region.asiaPacific', 'Asia and the Pacific'),
    europe: () => t('pilot.result.region.europe', 'Europe'),
    latam: () => t('pilot.result.region.latam', 'Latin America and the Caribbean'),
    northAmerica: () => t('pilot.result.region.northAmerica', 'North America'),
    mena: () => t('pilot.result.region.mena', 'the Middle East and North Africa'),
    other: () => t('pilot.result.region.other', 'elsewhere'),
  };
  return (names[code as RegionId] ?? names.other)();
}

/** "Kenya 3, Africa (other countries) 8"; empty when the record gives no places. */
export function placesText(t: TFunction, record: PublicRecord, lang: string): string {
  const places = shownPlaces(record);
  const apart = new Set<string>(places.filter((p) => p.kind === 'country').map((p) => regionFor(p.code)));
  return places.map(({ kind, code, count }) => {
    if (kind === 'country') return `${getCountryName(code, lang)} ${count}`;
    const name = regionName(t, code);
    return apart.has(code)
      ? t('pilot.result.places.rest', '{region} (other countries) {n}', { region: name, n: count })
      : `${name} ${count}`;
  }).join(', ');
}

// ─── Credits ────────────────────────────────────────────────────────────────

export interface CreditGroup {
  /** People who gave a name. */
  named: PublishedCredit[];
  /** People who did not, as phrases: "2 members from Kenya". */
  unnamed: string[];
}

/** People listed without a name, as a phrase: by their country, else their region, else no place. */
export function unnamedText(t: TFunction, { country, region }: Pick<PublishedCredit, 'country' | 'region'>, n: number, lang: string): string {
  if (country) {
    const vars = { n, country: getCountryName(country, lang) };
    return n === 1
      ? t('pilot.result.credits.from', 'a member from {country}', vars)
      : t('pilot.result.credits.fromMany', '{n} members from {country}', vars);
  }
  if (region) {
    const vars = { n, region: regionName(t, region) };
    return n === 1
      ? t('pilot.result.credits.fromRegion', 'a member from {region}', vars)
      : t('pilot.result.credits.fromRegionMany', '{n} members from {region}', vars);
  }
  return n === 1
    ? t('pilot.result.credits.unnamed', 'a member who is not named')
    : t('pilot.result.credits.unnamedMany', '{n} members who are not named', { n });
}

/** Why somebody on the list stands there without their country; null when nobody does. */
export function noCountryText(t: TFunction, record: PublicRecord): string | null {
  if (!record.credits.some((c) => !c.name && !c.country)) return null;
  return t('pilot.result.credits.noCountry', 'Someone who asked to be listed by country only stands under it when at least three members come from there. Otherwise the list gives their region, or no place.');
}

/** The credits of the people who wrote (or of those who did not), as published. */
export function creditGroup(t: TFunction, record: PublicRecord, wrote: boolean, lang: string): CreditGroup {
  const people = record.credits.filter((c) => c.wrote === wrote);
  const byPlace = new Map<string, { credit: PublishedCredit; n: number }>();
  for (const credit of people) {
    if (credit.name) continue;
    const place = credit.country ?? credit.region ?? '';
    byPlace.set(place, { credit, n: (byPlace.get(place)?.n ?? 0) + 1 });
  }
  return {
    named: people.filter((c) => c.name),
    unnamed: [...byPlace.values()].map(({ credit, n }) => unnamedText(t, credit, n, lang)),
  };
}

export const wroteLabel = (t: TFunction): string => t('pilot.result.credits.wrote', 'Wrote one or more of the drafts on the ballot:');
export const tookPartLabel = (t: TFunction): string => t('pilot.result.credits.tookPart', 'Also took part:');

/** A record says who wrote drafts, not which: nobody is called the author of the chosen text. */
export const whoWroteText = (t: TFunction): string =>
  t('pilot.result.credits.notWhich', 'The organizer published each name the way the person asked. The result does not say who wrote which draft.');

export function unlistedText(t: TFunction, record: PublicRecord): string | null {
  if (record.unlisted === 0) return null;
  return record.unlisted === 1
    ? t('pilot.result.credits.unlisted', 'And 1 who is not listed.')
    : t('pilot.result.credits.unlistedMany', 'And {n} who are not listed.', { n: record.unlisted });
}

/** The credits as lines of plain text, for the document. */
export function creditLines(t: TFunction, record: PublicRecord, lang: string): string[] {
  const line = (label: string, wrote: boolean) => {
    const { named, unnamed } = creditGroup(t, record, wrote, lang);
    const all = [...named.map((c) => (c.country ? `${c.name} (${getCountryName(c.country, lang)})` : c.name)), ...unnamed];
    return all.length > 0 ? [`${label} ${all.join(', ')}.`] : [];
  };
  const unlisted = unlistedText(t, record);
  return [...line(wroteLabel(t), true), ...line(tookPartLabel(t), false), ...(unlisted ? [unlisted] : [])];
}
