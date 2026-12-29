// The round's live moments (W7; docs/PILOT.md, decision 14): a calendar file
// per moment, and the organizer's reminder kit. Pure: no network, no storage,
// no i18n import. Words come in as phrases (English, French and Swahili are at
// the end of this file) or through `say`, the same shape as the app's `t`.
//
// Also the two checks every date and every link of a round goes through
// (`parseIsoTime`, `httpsLink`): rules.ts and invite.ts use them too.
import type { Moment, Round } from './types.ts';

/** The app's `t`, passed in. */
export type Say = (key: string, fallback: string, vars?: Record<string, string | number>) => string;

/** A ready message for the organizer to send by WhatsApp or email. */
export interface ReminderMessage {
  /** Which moment or deadline it is for (`kickoff`, `joinBy`, `voteOpens`, `lastDay`, `reveal`, …). */
  key: string;
  /** When to send it, ISO; empty when that is the moment the organizer opens voting. */
  sendAt: string;
  /** A short title for the organizer's list. */
  title: string;
  /** The message, with its link, ready to paste. */
  text: string;
}

// ─── Dates and links ────────────────────────────────────────────────────────

const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * An ISO 8601 date and time as milliseconds, or null. It must name its zone
 * (`Z` or `+02:00`): without one every phone reads its own local time, and a
 * deadline would fall at a different moment in each country. (An
 * `<input type="datetime-local">` gives no zone: use `new Date(value).toISOString()`.)
 * A day that does not exist (31 February) is refused; browsers disagree on it.
 */
export function parseIsoTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const found = ISO.exec(value);
  if (!found) return null;
  const [year, month, day, hour] = found.slice(1, 5).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || hour > 23) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

/** Longest link a round's settings may hold. */
export const LINK_LIMIT = 500;

/** The link if it is a plain https address a person may be sent to, else an empty string. */
export function httpsLink(value: unknown): string {
  // Quotes, spaces and control characters never belong in a written link, and URL() would drop some silently.
  if (typeof value !== 'string' || value.length > LINK_LIMIT || !/^https:\/\/[^\s\p{Cc}"<>\\]+$/iu.test(value)) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? value : '';
  } catch {
    return '';
  }
}

// ─── The moments ────────────────────────────────────────────────────────────

/** How long a moment lasts when its settings do not say, in minutes. */
export const MOMENT_MINUTES = 45;

/** The organizer's moments in time order. The deadlines (`joinBy`, `voteCloses`) are not among them. */
export function momentsOf(round: Pick<Round, 'settings'>): Moment[] {
  return [...round.settings.moments].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** The next moment from `now` (one that is running counts), or null. */
export function nextMoment(round: Pick<Round, 'settings'>, now: number): Moment | null {
  return momentsOf(round).find((m) => Date.parse(m.at) + (m.minutes ?? MOMENT_MINUTES) * 60_000 > now) ?? null;
}

/** The dates that lead up to the vote. */
const BEFORE_VOTING: readonly string[] = ['clinic', 'joinBy', 'voteOpens'];

/**
 * A round's moments or messages without the ones that lead up to the vote,
 * once it has its ballot. The organizer may open voting before the dates in
 * the settings, which are then fixed: writing is over, whatever they say.
 */
export function stillToCome<T extends { key: string }>(round: Pick<Round, 'ballot'>, list: readonly T[]): T[] {
  return list.filter((m) => !round.ballot || !BEFORE_VOTING.includes(m.key));
}

// ─── Words ──────────────────────────────────────────────────────────────────

/** Every phrase this file writes. `{tokens}` are filled in; keep them in a translation. */
export interface MomentPhrases {
  /** Names of the moments and deadlines. */
  kickoff: string;
  clinic: string;
  joinBy: string;
  voteOpens: string;
  lastDay: string;
  reveal: string;
  resultOut: string;
  votingOpen: string;
  chooseName: string;
  /** Messages: `{title}` is the round's question, `{when}` the date, `{name}` an organizer's own moment. */
  kickoffText: string;
  clinicText: string;
  joinByText: string;
  voteOpensText: string;
  lastDayText: string;
  revealText: string;
  resultOutText: string;
  votingOpenText: string;
  chooseNameText: string;
  otherText: string;
  localTime: string;
  call: string;
  round: string;
  /** For an iPhone, where the home screen icon keeps its own sign-in and ballot paper and a link opens the browser. */
  homeScreen: string;
  result: string;
  /** `{weekday} {day} {month} {year} {time}`; the time is UTC. */
  when: string;
  /** Sunday first, comma separated. */
  weekdays: string;
  /** January first, comma separated. */
  months: string;
}

/** Fills `{tokens}`, as the app's `t` does. */
const fill: Say = (_key, text, vars = {}) => text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));

/** Given phrases win over `say`, so a kit can be written in another language than the app's. */
function wordsFrom(say: Say | undefined, phrases: MomentPhrases | undefined) {
  return (key: keyof MomentPhrases, vars?: Record<string, string | number>): string =>
    phrases || !say ? fill(key, (phrases ?? ENGLISH)[key], vars) : say(['pilot', 'moments', key].join('.'), ENGLISH[key], vars);
}
type Words = ReturnType<typeof wordsFrom>;

const NAMED = ['kickoff', 'clinic', 'joinBy', 'voteOpens', 'lastDay', 'reveal'] as const;
const isNamed = (key: string): key is (typeof NAMED)[number] => (NAMED as readonly string[]).includes(key);

/** One line of text: line breaks and control characters become spaces. */
const oneLine = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

/** A moment's name: a known key's phrase, or the organizer's own key as it is. */
export function momentTitle(key: string, phrases: MomentPhrases = ENGLISH): string {
  return isNamed(key) ? phrases[key] : oneLine(key);
}

function whenInWords(at: number, words: Words): string {
  const d = new Date(at);
  return words('when', {
    weekday: words('weekdays').split(',')[d.getUTCDay()],
    day: d.getUTCDate(),
    month: words('months').split(',')[d.getUTCMonth()],
    year: d.getUTCFullYear(),
    time: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
  });
}

// ─── The calendar file ──────────────────────────────────────────────────────

const utcStamp = (at: number): string => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');

/** RFC 5545, 3.3.11: backslash, semicolon, comma and line breaks are escaped; other control characters go. */
const icsText = (text: string): string =>
  text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

const utf8 = new TextEncoder();

/** RFC 5545, 3.1: no line over 75 octets; a continuation starts with one space. Never cuts a character. */
function fold(line: string): string {
  const out: string[] = [];
  let current = '';
  let octets = 0;
  for (const char of line) {
    const size = utf8.encode(char).length;
    if (octets + size > 75) {
      out.push(current);
      current = ' ';
      octets = 1;
    }
    current += char;
    octets += size;
  }
  return [...out, current].join('\r\n');
}

export interface IcsOptions {
  /** The words to use; English when left out and no `say` is given. */
  phrases?: MomentPhrases;
  /** When the file is made, in milliseconds (DTSTAMP). A calendar takes the newer of two files. Default: now. */
  stamp?: number;
}

/** One moment as the lines of a VEVENT; none when it has no valid time. */
function eventLines(moment: Moment, round: Pick<Round, 'title' | 'ref'>, link: string, words: Words, stamp: number): string[] {
  const at = parseIsoTime(moment.at);
  if (at === null) return [];
  const name = isNamed(moment.key) ? words(moment.key) : oneLine(moment.key);
  const title = oneLine(round.title);
  const call = httpsLink(moment.link);
  const page = httpsLink(link);
  const summary = `${name}: ${title}`;
  const description = [title, call && words('call', { call }), link && words('round', { link })].filter(Boolean).join('\n');
  const id = (text: string) => encodeURIComponent(text).replace(/[^\w.-]/g, '_');
  return [
    'BEGIN:VEVENT',
    `UID:${id(moment.key)}.${id(round.ref.round)}@gloki`,
    `DTSTAMP:${utcStamp(stamp)}`,
    `DTSTART:${utcStamp(at)}`,
    `DTEND:${utcStamp(at + (moment.minutes ?? MOMENT_MINUTES) * 60_000)}`,
    `SUMMARY:${icsText(summary)}`,
    `DESCRIPTION:${icsText(description)}`,
    ...(call ? [`LOCATION:${icsText(call)}`] : []),
    ...(call || page ? [`URL:${call || page}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(summary)}`,
    'TRIGGER:-PT30M',
    'END:VALARM',
    'END:VEVENT',
  ];
}

/** A calendar file around its events' lines; an empty string when there are none. */
function calendarFile(events: string[]): string {
  if (events.length === 0) return '';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gloki//Pilot round//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
  ].map((line) => `${fold(line)}\r\n`).join('');
}

/**
 * An iCalendar file (RFC 5545, text/calendar) for one moment, in UTC, with an
 * alarm 30 minutes before. `link` is the round's page. The UID is made of the
 * round and the moment's key, so a file downloaded again after a change of
 * time moves the entry instead of adding one (which also means two moments of
 * one round need different keys). An empty string when the moment has no valid time.
 */
export function icsFor(moment: Moment, round: Pick<Round, 'title' | 'ref'>, link = '', say?: Say, options: IcsOptions = {}): string {
  return calendarFile(eventLines(moment, round, link, wordsFrom(say, options.phrases), options.stamp ?? Date.now()));
}

/** A deadline's place in a calendar, in minutes: it is a moment, not a call. */
export const DEADLINE_MINUTES = 15;

/**
 * Every date of a round in time order: its moments and its two deadlines
 * (`joinBy`, and `lastDay` for the close of voting). A key comes once: two
 * entries with one key would be one entry in a calendar.
 */
export function datesOf(round: Pick<Round, 'settings'>): Moment[] {
  const { joinBy, voteCloses, moments } = round.settings;
  const all: Moment[] = [
    { key: 'joinBy', at: joinBy, minutes: DEADLINE_MINUTES },
    { key: 'lastDay', at: voteCloses, minutes: DEADLINE_MINUTES },
    ...moments,
  ];
  return all
    .filter((m, i) => parseIsoTime(m.at) !== null && all.findIndex((other) => other.key === m.key) === i)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * One calendar file with every moment and both deadlines of a round, without
 * what is over once voting is open (`stillToCome`); '' when none can be read. Each entry has the UID `icsFor` gives it, so a person who
 * adds both files has each date once.
 */
export function icsForAll(round: Pick<Round, 'title' | 'ref' | 'settings' | 'ballot'>, link: string, say?: Say, options: IcsOptions = {}): string {
  const words = wordsFrom(say, options.phrases);
  const stamp = options.stamp ?? Date.now();
  return calendarFile(stillToCome(round, datesOf(round)).flatMap((moment) => eventLines(moment, round, link, words, stamp)));
}

// ─── The reminder kit ───────────────────────────────────────────────────────

/**
 * Every message is shorter than this, as long as its link is under about 300
 * characters. The line for iPhones (`homeScreen`) comes on top, so that it
 * takes nothing from the question or the call's link.
 */
export const REMINDER_LIMIT = 500;

const HOUR = 3_600_000;

/** Cuts to a number of UTF-16 units without cutting a character, with an ellipsis. */
function shorten(text: string, most: number): string {
  if (text.length <= most) return text;
  let out = '';
  for (const char of text) {
    if (out.length + char.length > most - 1) break;
    out += char;
  }
  return `${out.trimEnd()}…`;
}

/**
 * The organizer's reminder kit in one language: a message for each live moment
 * and for the two deadlines (`joinBy`: joining and writing end; `lastDay`:
 * voting ends), in the order to send them. A long question is cut to keep a
 * message under `REMINDER_LIMIT`, and the call's link is left out when it does
 * not fit (it is in the calendar file and on the round's page); the round's
 * link is never cut.
 */
export function reminderKit(round: Pick<Round, 'title' | 'settings'>, link: string, say?: Say, options: { phrases?: MomentPhrases } = {}): ReminderMessage[] {
  const words = wordsFrom(say, options.phrases);
  const limit = REMINDER_LIMIT + words('homeScreen').length + 1;
  const { joinBy, voteCloses } = round.settings;
  const entries: { moment: Moment; hoursBefore: number }[] = [
    ...round.settings.moments.map((moment) => ({ moment, hoursBefore: 24 })),
    { moment: { key: 'joinBy', at: joinBy }, hoursBefore: 48 },
    { moment: { key: 'lastDay', at: voteCloses }, hoursBefore: 24 },
  ];
  const messages: ReminderMessage[] = [];
  for (const { moment, hoursBefore } of entries) {
    const at = parseIsoTime(moment.at);
    if (at === null) continue;
    const name = isNamed(moment.key) ? words(moment.key) : oneLine(moment.key);
    const when = whenInWords(at, words);
    const call = httpsLink(moment.link);
    const write = (title: string, withCall: boolean) => [
      isNamed(moment.key) ? words(`${moment.key}Text`, { title, when }) : words('otherText', { name, title, when }),
      words('localTime'),
      withCall && call ? words('call', { call }) : '',
      words('homeScreen'),
      words('round', { link }),
    ].filter(Boolean).join('\n');
    const title = oneLine(round.title);
    const withCall = write(shorten(title, 60), true).length < limit;
    const room = limit - 1 - write('', withCall).length;
    messages.push({
      key: moment.key,
      sendAt: new Date(at - hoursBefore * HOUR).toISOString(),
      title: name,
      text: write(shorten(title, Math.max(room, 20)), withCall),
    });
  }
  return messages.sort((a, b) => Date.parse(a.sendAt) - Date.parse(b.sendAt));
}

/**
 * The kit's two messages that no date of the round sets off:
 * - `votingOpen`, for when the organizer opens voting. That has no fixed time,
 *   so `sendAt` is empty.
 * - `chooseName`, for when voting closes: the choice of a name opens then and
 *   not before (`creditProblem`, rules.ts). It ends when the organizer
 *   publishes, which has no fixed time either, so the message names none.
 * The same text for every member, as in the rest of the kit.
 */
export function momentlessReminders(round: Pick<Round, 'title' | 'settings'>, link: string, say?: Say, options: { phrases?: MomentPhrases } = {}): ReminderMessage[] {
  const closes = parseIsoTime(round.settings.voteCloses);
  if (closes === null) return [];
  const words = wordsFrom(say, options.phrases);
  const limit = REMINDER_LIMIT + words('homeScreen').length + 1;
  const when = whenInWords(closes, words);
  return (['votingOpen', 'chooseName'] as const).map((key) => {
    const write = (title: string) => [words(`${key}Text`, { title, when }), words('homeScreen'), words('round', { link })].join('\n');
    const room = limit - 1 - write('').length;
    return {
      key,
      sendAt: key === 'votingOpen' ? '' : new Date(closes).toISOString(),
      title: words(key),
      text: write(shorten(oneLine(round.title), Math.max(room, 20))),
    };
  });
}

/** Every message of the kit in the order to send them: `reminderKit` with the two above in their places. */
export function wholeKit(round: Pick<Round, 'title' | 'settings'>, link: string, say?: Say, options: { phrases?: MomentPhrases } = {}): ReminderMessage[] {
  // The organizer opens voting once writing has ended.
  const place = (m: ReminderMessage) => Date.parse(m.sendAt || round.settings.joinBy);
  return [...reminderKit(round, link, say, options), ...momentlessReminders(round, link, say, options)].sort((a, b) => place(a) - place(b));
}

/**
 * The message for when the result is public, with the public page's link. It
 * is no moment of the round: there is nothing to put in a calendar, and it is
 * sent once the record is published.
 */
export function resultMessage(round: Pick<Round, 'title'>, link: string, say?: Say, options: { phrases?: MomentPhrases } = {}): Omit<ReminderMessage, 'sendAt'> {
  const words = wordsFrom(say, options.phrases);
  const write = (title: string) => [words('resultOutText', { title }), words('result', { link })].join('\n');
  const room = REMINDER_LIMIT - 1 - write('').length;
  return { key: 'resultOut', title: words('resultOut'), text: write(shorten(oneLine(round.title), Math.max(room, 20))) };
}

// ─── The phrases ────────────────────────────────────────────────────────────
// French and Swahili are model-made drafts: a native reader checks them first.

export const ENGLISH: MomentPhrases = {
  kickoff: 'Kickoff call',
  clinic: 'Draft clinic',
  joinBy: 'Writing ends',
  voteOpens: 'Voting opens',
  lastDay: 'Voting ends',
  reveal: 'The result opens',
  resultOut: 'The result is out',
  votingOpen: 'Voting is open',
  chooseName: 'Choose your name on the result',
  kickoffText: 'Our round is starting: “{title}”. The kickoff call is on {when}.',
  clinicText: 'Draft clinic for “{title}”: bring a draft, or help with someone else’s. It is on {when}.',
  joinByText: 'Joining and writing for “{title}” end on {when}. Please write or co-sign a draft before then.',
  voteOpensText: 'Voting on “{title}” opens on {when}. Please vote on the phone or computer you joined with.',
  lastDayText: 'Voting on “{title}” ends on {when}. If you have not voted yet, please do it well before the end.',
  revealText: 'The result of “{title}” opens on {when}. Come and see it with us.',
  resultOutText: 'The result of “{title}” is out. Anyone can read it, without an account. Please pass it on.',
  votingOpenText: 'Voting is open: “{title}”. Two ballots, sealed until voting closes on {when}.',
  chooseNameText: 'Before the result of “{title}” is published, choose how you are named on it. You can do it on the round’s page.',
  otherText: '{name}, for “{title}”: {when}.',
  localTime: 'The calendar file shows this in your local time.',
  call: 'Call: {call}',
  round: 'Round: {link}',
  homeScreen: 'If you joined from the Gloki icon on your iPhone, open Gloki from that icon, not from a link.',
  result: 'Result: {link}',
  when: '{weekday} {day} {month} {year}, {time} UTC',
  weekdays: 'Sunday,Monday,Tuesday,Wednesday,Thursday,Friday,Saturday',
  months: 'January,February,March,April,May,June,July,August,September,October,November,December',
};

export const FRENCH: MomentPhrases = {
  kickoff: 'Réunion de lancement',
  clinic: 'Atelier d’écriture',
  joinBy: 'Fin de l’écriture',
  voteOpens: 'Ouverture du vote',
  lastDay: 'Fin du vote',
  reveal: 'Résultat dévoilé',
  resultOut: 'Le résultat est public',
  votingOpen: 'Le vote est ouvert',
  chooseName: 'Votre nom sur le résultat',
  kickoffText: 'Notre tour commence : « {title} ». La réunion de lancement a lieu le {when}.',
  clinicText: 'Atelier d’écriture pour « {title} », le {when}. Apportez un projet, ou aidez à en améliorer un.',
  joinByText: 'Les inscriptions et l’écriture pour « {title} » se terminent le {when}. Écrivez ou cosignez un projet avant.',
  voteOpensText: 'Le vote sur « {title} » ouvre le {when}. Votez sur le téléphone ou l’ordinateur utilisé pour rejoindre le tour.',
  lastDayText: 'Le vote sur « {title} » se termine le {when}. Si vous n’avez pas encore voté, faites-le bien avant la fin.',
  revealText: 'Le résultat de « {title} » est dévoilé le {when}. Venez le découvrir avec nous.',
  resultOutText: 'Le résultat de « {title} » est public. Tout le monde peut le lire, sans compte. Faites-le circuler.',
  votingOpenText: 'Le vote est ouvert : « {title} ». Deux bulletins, scellés jusqu’à la fin du vote, le {when}.',
  chooseNameText: 'Avant la publication du résultat de « {title} », choisissez comment y figurer. Vous pouvez le faire sur la page du tour.',
  otherText: '{name}, pour « {title} » : {when}.',
  localTime: 'Le fichier de calendrier l’indique à votre heure locale.',
  call: 'Réunion : {call}',
  round: 'Tour : {link}',
  homeScreen: 'Si vous avez rejoint le tour depuis l’icône Gloki de votre iPhone, ouvrez Gloki depuis cette icône, pas depuis un lien.',
  result: 'Résultat : {link}',
  when: '{weekday} {day} {month} {year}, {time} UTC',
  weekdays: 'dimanche,lundi,mardi,mercredi,jeudi,vendredi,samedi',
  months: 'janvier,février,mars,avril,mai,juin,juillet,août,septembre,octobre,novembre,décembre',
};

export const SWAHILI: MomentPhrases = {
  kickoff: 'Mkutano wa uzinduzi',
  clinic: 'Warsha ya rasimu',
  joinBy: 'Mwisho wa kuandika',
  voteOpens: 'Upigaji kura unafunguliwa',
  lastDay: 'Mwisho wa kupiga kura',
  reveal: 'Matokeo yanatangazwa',
  resultOut: 'Matokeo yametoka',
  votingOpen: 'Upigaji kura umefunguliwa',
  chooseName: 'Jina lako kwenye matokeo',
  kickoffText: 'Raundi yetu inaanza: “{title}”. Mkutano wa uzinduzi ni {when}.',
  clinicText: 'Warsha ya rasimu ya “{title}”: leta rasimu, au msaidie mwingine na rasimu yake. Ni {when}.',
  joinByText: 'Kujiunga na kuandika kwa “{title}” kunaisha {when}. Tafadhali andika rasimu au utie saini moja kabla ya hapo.',
  voteOpensText: 'Upigaji kura wa “{title}” unafunguliwa {when}. Tafadhali piga kura kwa simu au kompyuta uliyotumia kujiunga.',
  lastDayText: 'Upigaji kura wa “{title}” unaisha {when}. Kama bado hujapiga kura, tafadhali piga mapema, kabla ya muda kuisha.',
  revealText: 'Matokeo ya “{title}” yanatangazwa {when}. Karibu tuyaone pamoja.',
  resultOutText: 'Matokeo ya “{title}” yametoka. Yeyote anaweza kuyasoma bila akaunti. Tafadhali washirikishe wengine.',
  votingOpenText: 'Upigaji kura umefunguliwa: “{title}”. Kura mbili, zimefungwa hadi upigaji kura uishe {when}.',
  chooseNameText: 'Kabla ya matokeo ya “{title}” kuchapishwa, chagua jinsi utakavyotajwa. Unaweza kufanya hivyo kwenye ukurasa wa raundi.',
  otherText: '{name}, kwa “{title}”: {when}.',
  localTime: 'Faili ya kalenda inaonyesha saa za mahali ulipo.',
  call: 'Mkutano: {call}',
  round: 'Raundi: {link}',
  homeScreen: 'Kama ulijiunga kupitia aikoni ya Gloki kwenye iPhone yako, fungua Gloki kutoka kwenye aikoni hiyo, si kutoka kwenye kiungo.',
  result: 'Matokeo: {link}',
  when: '{weekday} {day} {month} {year}, saa {time} UTC',
  weekdays: 'Jumapili,Jumatatu,Jumanne,Jumatano,Alhamisi,Ijumaa,Jumamosi',
  months: 'Januari,Februari,Machi,Aprili,Mei,Juni,Julai,Agosti,Septemba,Oktoba,Novemba,Desemba',
};

/** The phrases by the app's language code. */
export const PHRASES: Record<'en' | 'fr' | 'sw', MomentPhrases> = { en: ENGLISH, fr: FRENCH, sw: SWAHILI };
