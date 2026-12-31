// The research part's logic (docs/PILOT.md, decisions 11 to 13), free of the
// app: everything it touches is handed in, so Node's test runner and the tools
// in tools/pilot-research/ use the very same code. `research.ts` gives it the
// browser's storage, the clock and the signed-in person.
//
// What a record may hold is written down once, in `checkRecord`: a key that is
// not on its list makes the whole record invalid, for the app and tools alike.
import { SCALES, surveyItems, type Phrase } from './survey.ts';
import type {
  BallotKind, BallotOrder, BallotReceipt, DurationBucket, ResearchConsent, ResearchRecord, RoundRef, SurveyAnswers,
  SurveyItem, TimingEvent,
} from './types.ts';

export type { Phrase } from './survey.ts';

const KINDS: BallotKind[] = ['approval', 'quadratic'];

// ─── The code ───────────────────────────────────────────────────────────────

/**
 * Letters and digits that are hard to confuse when read aloud or copied by
 * hand (no 0/O, 1/I/L, 2/Z, 5/S, 8/B), and no vowels, so no words appear and
 * no code reads as a number in scientific notation in a spreadsheet.
 */
export const CODE_ALPHABET = 'CDFGHJKMNPQRTVWXY34679';
export const CODE_LENGTH = 8;

/** A new random code. `random` answers that many random bytes. */
export function makeCode(random: (count: number) => Uint8Array): string {
  const fair = Math.floor(256 / CODE_ALPHABET.length) * CODE_ALPHABET.length;
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of random(CODE_LENGTH)) {
      if (byte < fair && code.length < CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
  }
  return code;
}

/** The code as people see it: two groups of four. */
export const showCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

/** A code as typed by a person (any case, with or without the gap), or null. */
export function readCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

// ─── Small measures ─────────────────────────────────────────────────────────

/** A length of time as the rough bucket the record holds. */
export function durationBucket(ms: number): DurationBucket {
  if (ms < 30_000) return 'under-30s';
  if (ms < 120_000) return '30s-2m';
  if (ms < 300_000) return '2m-5m';
  return 'over-5m';
}

const BUCKETS: DurationBucket[] = ['under-30s', '30s-2m', '2m-5m', 'over-5m'];

// ─── Survey answers ─────────────────────────────────────────────────────────

/** Every item of a survey version, both moments. */
export const allItems = (version: string): SurveyItem[] => [
  ...surveyItems(version, 'after-sending'),
  ...surveyItems(version, 'after-result'),
];

const answerFits = (item: SurveyItem, value: unknown): boolean => {
  if (item.type === 'scale') return isId(value) && (value as number) <= SCALES[item.scale!].length;
  return (item.options ?? []).some((o) => o.value === value) || (item.type === 'draft' && isId(value));
};

/** The answers that belong to `items` and are one of the offered answers. Nothing else passes, so no free text can. */
export function cleanAnswers(items: SurveyItem[], answers: SurveyAnswers): SurveyAnswers {
  const clean: SurveyAnswers = {};
  for (const item of items) if (Object.hasOwn(answers, item.id) && answerFits(item, answers[item.id])) clean[item.id] = answers[item.id];
  return clean;
}

// ─── What the device keeps ──────────────────────────────────────────────────

/** What was measured on the ballot screens, already rough. */
export interface Measured {
  time: Partial<Record<BallotKind, DurationBucket>>;
  /** Times the person came back to a ballot from the review step; there from the moment the ballot was shown. */
  returns: Partial<Record<BallotKind, number>>;
  /** Whether a choice changed on a ballot the person came back to after seeing both; there with `returns`. */
  edited: Partial<Record<BallotKind, boolean>>;
  explainerOpened: boolean;
  /** The ballots the person has left at least once. Not in the record. */
  left?: Partial<Record<BallotKind, true>>;
  /** The ballots are sent: later events are ignored. */
  done?: boolean;
}

const nothingMeasured = (): Measured => ({ time: {}, returns: {}, edited: {}, explainerOpened: false });

/** Everything kept for one person and round. */
interface Kept {
  order?: BallotOrder;
  consent?: ResearchConsent;
  measured?: Measured;
  answers?: SurveyAnswers;
  /** The parts of the survey the person has saved or skipped. */
  asked?: SurveyItem['moment'][];
  code?: string;
  /** The record exactly as handed over; from then on nothing changes any more. */
  handedOver?: ResearchRecord;
}

/** Exact times, in session storage only, and only until the ballots are sent. */
interface Clock {
  open?: { kind: BallotKind; since: number };
  spent: Partial<Record<BallotKind, number>>;
  /** The review step is the last thing that was shown. */
  atReview?: boolean;
}

export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** What the module needs from the world around it. */
export interface Surroundings {
  /** Lasting storage. */
  local: Store;
  /** Storage that ends with the tab. */
  session: Store;
  /** The demo layer is on. */
  demo(): boolean;
  /** The signed-in person, so that two people on one device never share anything. */
  person(): string;
  /** The device's clock, for how long things took. */
  now(): number;
  /** The vote's clock, for whether voting has closed; `now` when left out. */
  voteNow?(): number;
  random(count: number): Uint8Array;
  /** Whether this build carries an approved consent text of that version. */
  approved(version: string): boolean;
}

/** Why there is no record to hand over. */
export type RecordRefusal =
  /** Research is off for this round. */
  | 'off'
  /** The result is not known yet. */
  | 'no-result'
  /** Nothing was agreed to, or another version of the text was. */
  | 'no-consent'
  /** The questions after the result are neither answered nor skipped. */
  | 'questions-open'
  /** This device never showed the ballots, so the order they were shown in is not known. */
  | 'no-order';

export interface RecordRequest {
  /** The round's issue id. */
  round: string;
  ref: RoundRef;
  enabled: boolean;
  /** The page's word that the result is known. */
  counted: boolean;
  /** ISO, from the round's settings. */
  voteCloses: string;
  consentVersion: string;
  surveyVersion: string;
  receipts: BallotReceipt[];
  lang: string;
}

const NO_CONSENT: ResearchConsent = { version: '', ballots: false, survey: false, decidedAt: null };

export type ResearchDevice = ReturnType<typeof researchDevice>;

/** The research part of one device. */
export function researchDevice(around: Surroundings) {
  const keyOf = (ref: RoundRef) => `gloki.pilot.research.v2.${around.demo() ? 'demo' : 'real'}.${around.person()}.${ref.round}`;
  const clockKey = (ref: RoundRef) => `${keyOf(ref)}.clock`;

  function parse<T>(text: string | null): T | null {
    try {
      const value: unknown = JSON.parse(text ?? 'null');
      return value && typeof value === 'object' ? value as T : null;
    } catch {
      return null;
    }
  }
  const kept = (ref: RoundRef): Kept => parse<Kept>(around.local.get(keyOf(ref))) ?? {};
  const keep = (ref: RoundRef, value: Kept) => around.local.set(keyOf(ref), JSON.stringify(value));

  /** In the real layer nothing is kept unless an approved text was agreed to or declined. */
  const mayKeep = (consent: ResearchConsent | undefined) => around.demo() || (!!consent && around.approved(consent.version));

  function getConsent(ref: RoundRef): ResearchConsent {
    return { ...NO_CONSENT, ...kept(ref).consent };
  }

  function setConsent(ref: RoundRef, consent: ResearchConsent): boolean {
    const before = kept(ref);
    if (!consent.version || !mayKeep(consent) || before.handedOver) return false;
    const next: Kept = {
      ...before,
      consent: {
        version: consent.version,
        ballots: consent.ballots === true,
        survey: consent.survey === true,
        decidedAt: consent.decidedAt ?? around.now(),
      },
    };
    if (!next.consent?.ballots) {
      delete next.measured;
      around.session.remove(clockKey(ref));
    }
    if (before.consent?.survey && !next.consent?.survey) {
      delete next.answers;
      delete next.asked;
    }
    keep(ref, next);
    return true;
  }

  function ballotOrder(ref: RoundRef): BallotOrder {
    const now = kept(ref);
    if (now.order === 'approval-first' || now.order === 'quadratic-first') return now.order;
    const order: BallotOrder = around.random(1)[0] & 1 ? 'quadratic-first' : 'approval-first';
    keep(ref, { ...now, order });
    return order;
  }

  function noteTiming(ref: RoundRef, event: TimingEvent): void {
    const now = kept(ref);
    if (!now.consent?.ballots || !mayKeep(now.consent) || now.handedOver || now.measured?.done) return;
    const measured: Measured = now.measured ?? nothingMeasured();
    const clock = parse<Clock>(around.session.get(clockKey(ref))) ?? { spent: {} };

    // Adds the time since the open ballot was shown, and keeps the bucket.
    const stop = () => {
      if (!clock.open) return;
      const { kind, since } = clock.open;
      const spent = (clock.spent[kind] ?? 0) + Math.max(0, around.now() - since);
      clock.spent[kind] = spent;
      delete clock.open;
      measured.left = { ...measured.left, [kind]: true };
      // A new tab starts from nothing, so a shorter reading never replaces a longer one.
      const bucket = durationBucket(spent);
      const before = measured.time[kind];
      if (!before || BUCKETS.indexOf(bucket) > BUCKETS.indexOf(before)) measured.time[kind] = bucket;
    };

    if (event.what === 'ballot-shown' && event.kind && clock.open?.kind !== event.kind) {
      stop();
      clock.open = { kind: event.kind, since: around.now() };
      measured.returns[event.kind] = (measured.returns[event.kind] ?? 0) + (clock.atReview ? 1 : 0);
      measured.edited[event.kind] ??= false;
      clock.atReview = false;
    } else if (event.what === 'choice-changed' && event.kind) {
      // Taps are not counted. What counts is a change of mind: a choice changed on a ballot left before, with both seen.
      if (measured.left?.[event.kind] && KINDS.every((k) => measured.returns[k] !== undefined)) measured.edited[event.kind] = true;
    } else if (event.what === 'explainer-opened') {
      measured.explainerOpened = true;
    } else if (event.what === 'ballot-done') {
      if (!event.kind || clock.open?.kind === event.kind) stop();
    } else if (event.what === 'review-shown') {
      stop();
      clock.atReview = true;
    } else if (event.what === 'sent') {
      stop();
      measured.done = true;
    }
    keep(ref, { ...now, measured });
    if (measured.done) around.session.remove(clockKey(ref));
    else around.session.set(clockKey(ref), JSON.stringify(clock));
  }

  function saveSurveyAnswers(ref: RoundRef, answers: SurveyAnswers): boolean {
    const now = kept(ref);
    if (!mayKeep(now.consent) || now.handedOver) return false;
    const next = { ...now.answers };
    for (const [id, value] of Object.entries(answers)) {
      if (value === '') delete next[id];
      else next[id] = value;
    }
    keep(ref, { ...now, answers: next });
    return true;
  }

  function surveyAnswers(ref: RoundRef): SurveyAnswers {
    return { ...kept(ref).answers };
  }

  /** The person saved or skipped one part of the survey. */
  function closeSurvey(ref: RoundRef, moment: SurveyItem['moment']): boolean {
    const now = kept(ref);
    if (!mayKeep(now.consent) || now.handedOver) return false;
    if (!now.asked?.includes(moment)) keep(ref, { ...now, asked: [...(now.asked ?? []), moment] });
    return true;
  }

  function surveyClosed(ref: RoundRef, moment: SurveyItem['moment']): boolean {
    return kept(ref).asked?.includes(moment) === true;
  }

  function recordRefusal(request: RecordRequest): RecordRefusal | null {
    if (!request.enabled) return 'off';
    // The page says so, and in the real layer the clock must agree: a record
    // must not leave while results are hidden, even if a page is wrong.
    if (!request.counted) return 'no-result';
    if (!around.demo() && !((around.voteNow ?? around.now)() >= Date.parse(request.voteCloses))) return 'no-result';
    const { consent, order, asked } = kept(request.ref);
    if (!consent || consent.version !== request.consentVersion) return 'no-consent';
    if (!consent.ballots && !consent.survey) return 'no-consent';
    if (!order) return 'no-order';
    // Handing over locks the answers, so it waits for the questions about the result.
    const open = consent.survey && surveyItems(request.surveyVersion, 'after-result').length > 0 && !asked?.includes('after-result');
    return open ? 'questions-open' : null;
  }

  function buildRecord(request: RecordRequest): ResearchRecord | null {
    if (recordRefusal(request)) return null;
    const now = kept(request.ref);
    if (now.handedOver) return now.handedOver;
    const consent = now.consent!;
    const code = now.code ?? makeCode(around.random);
    if (!now.code) keep(request.ref, { ...now, code });

    const record: ResearchRecord = {
      v: 2,
      code,
      round: request.round,
      consentVersion: consent.version,
      surveyVersion: request.surveyVersion,
      lang: request.lang.slice(0, 2).toLowerCase(),
      order: now.order!,
    };
    if (consent.ballots) {
      const measured = now.measured ?? nothingMeasured();
      const of = (kind: BallotKind) => request.receipts.find((r) => r.kind === kind);
      const approval = of('approval')?.approval;
      const quadratic = of('quadratic')?.quadratic;
      record.ballots = {
        // Sorted, so the order in which a person tapped is not in it.
        approval: approval ? [...approval].sort((a, b) => a - b) : null,
        quadratic: quadratic
          ? Object.fromEntries(Object.entries(quadratic).filter(([, votes]) => votes > 0).map(([id, votes]) => [Number(id), votes]))
          : null,
        time: { ...measured.time },
        returns: { ...measured.returns },
        edited: { ...measured.edited },
        explainerOpened: measured.explainerOpened,
      };
    }
    if (consent.survey) record.survey = cleanAnswers(allItems(request.surveyVersion), now.answers ?? {});
    return checkRecord(record);
  }

  function markHandedOver(ref: RoundRef, record: ResearchRecord): void {
    keep(ref, { ...kept(ref), handedOver: record });
  }

  function handedOver(ref: RoundRef): ResearchRecord | null {
    return kept(ref).handedOver ?? null;
  }

  function forgetResearch(ref: RoundRef): void {
    around.local.remove(keyOf(ref));
    around.session.remove(clockKey(ref));
  }

  return {
    getConsent, setConsent, ballotOrder, noteTiming, saveSurveyAnswers, surveyAnswers, closeSurvey, surveyClosed, recordRefusal, buildRecord,
    markHandedOver, handedOver, forgetResearch,
  };
}

// ─── The record's shape ─────────────────────────────────────────────────────

const VERSION_RE = /^[A-Za-z0-9._-]{1,40}$/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every((k) => allowed.includes(k));
const isId = (v: unknown): boolean => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;
const isCount = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function ballotsFit(b: unknown): boolean {
  if (!isObject(b) || !onlyKeys(b, ['approval', 'quadratic', 'time', 'returns', 'edited', 'explainerOpened'])) return false;
  const { approval, quadratic, time, returns, edited, explainerOpened } = b;
  return (approval === null || (Array.isArray(approval) && approval.every(isId) && new Set(approval).size === approval.length))
    && (quadratic === null || (isObject(quadratic)
      && Object.entries(quadratic).every(([id, votes]) => /^[1-9]\d*$/.test(id) && isId(Number(id)) && isCount(votes))))
    && isObject(time) && onlyKeys(time, KINDS) && Object.values(time).every((t) => BUCKETS.includes(t as DurationBucket))
    && isObject(returns) && onlyKeys(returns, KINDS) && Object.values(returns).every(isCount)
    && isObject(edited) && onlyKeys(edited, KINDS) && Object.values(edited).every((e) => typeof e === 'boolean')
    && typeof explainerOpened === 'boolean';
}

function surveyFits(survey: unknown, version: string): boolean {
  if (!isObject(survey)) return false;
  const items = allItems(version);
  return Object.entries(survey).every(([id, value]) => {
    const item = items.find((i) => i.id === id);
    return !!item && answerFits(item, value);
  });
}

/** The value as a record when it is exactly one, with no other field anywhere; null otherwise. */
export function checkRecord(value: unknown): ResearchRecord | null {
  if (!isObject(value)) return null;
  const known = ['v', 'code', 'round', 'consentVersion', 'surveyVersion', 'lang', 'order', 'ballots', 'survey'];
  const { v, code, round, consentVersion, surveyVersion, lang, order, ballots, survey } = value;
  const fits = onlyKeys(value, known)
    && v === 2
    && typeof code === 'string' && readCode(code) === code
    && typeof round === 'string' && /^\S{1,200}$/.test(round)
    && typeof consentVersion === 'string' && VERSION_RE.test(consentVersion)
    && typeof surveyVersion === 'string' && VERSION_RE.test(surveyVersion)
    && typeof lang === 'string' && /^[a-z]{2}$/.test(lang)
    && (order === 'approval-first' || order === 'quadratic-first')
    && (ballots === undefined || ballotsFit(ballots))
    && (survey === undefined || surveyFits(survey, surveyVersion));
  return fits ? value as unknown as ResearchRecord : null;
}

// ─── The record as text ─────────────────────────────────────────────────────

const TEXT_PREFIX = 'GLOKI-RECORD';
/** Follows the record's own `v`. */
const TEXT_VERSION = 2;

/** CRC-32: catches a slip in copying. It is no protection against someone who changes a record on purpose. */
function crc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/** The record as one line to copy and paste: `GLOKI-RECORD.2.<content>.<checksum>`, safe inside a link. */
export function recordAsText(record: ResearchRecord): string {
  const checked = checkRecord(record);
  if (!checked) throw new Error('pilot research: this is not a valid record');
  const bytes = new TextEncoder().encode(JSON.stringify(checked));
  const content = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${TEXT_PREFIX}.${TEXT_VERSION}.${content}.${crc32(bytes)}`;
}

export type ParsedRecord =
  | { ok: true; record: ResearchRecord }
  /** `other`: not a record's text. `version`: another format than this one. `damaged`: a copying slip. `invalid`: whole, but not a record. */
  | { ok: false; reason: 'other' | 'version' | 'damaged' | 'invalid' };

/** Reads a record's text back. Spaces and line breaks that a mail program added are ignored. */
export function parseRecordText(text: string): ParsedRecord {
  const parts = text.replace(/\s+/g, '').split('.');
  if (parts[0] !== TEXT_PREFIX) return { ok: false, reason: 'other' };
  if (parts.length > 1 && /^\d+$/.test(parts[1]) && parts[1] !== String(TEXT_VERSION)) return { ok: false, reason: 'version' };
  if (parts.length !== 4) return { ok: false, reason: 'damaged' };
  let value: unknown;
  try {
    const bytes = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    if (crc32(bytes) !== parts[3]) return { ok: false, reason: 'damaged' };
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { ok: false, reason: 'damaged' };
  }
  const record = checkRecord(value);
  return record ? { ok: true, record } : { ok: false, reason: 'invalid' };
}

// ─── The record as readable lines ───────────────────────────────────────────

/** A value on the "this is exactly what you share" screen: a phrase to translate, or data to show as it is. */
export type RecordValue = Phrase | { raw: string };

export interface RecordLine {
  /** The field of the record it shows (`ballots.time.approval`, `survey.app_easy`, …). */
  id: string;
  label: Phrase;
  /** The ballot the line is about, for wording that is the same for both. */
  about?: Phrase;
  /** One or more values. */
  values: RecordValue[];
}

const YES: Phrase = { textKey: 'pilot.reflect.record.yes', text: 'Yes' };
const NO: Phrase = { textKey: 'pilot.reflect.record.no', text: 'No' };
const NOT_RECORDED: Phrase = { textKey: 'pilot.reflect.record.notRecorded', text: 'Not recorded' };
const NOT_SHARED: Phrase = { textKey: 'pilot.reflect.record.notShared', text: 'Not shared' };
const NOT_SENT: Phrase = { textKey: 'pilot.reflect.record.notSent', text: 'No ballot sent from this device' };
const NOTHING_CHOSEN: Phrase = { textKey: 'pilot.reflect.record.nothingChosen', text: 'Nothing chosen' };
const NO_ANSWERS: Phrase = { textKey: 'pilot.reflect.record.noAnswers', text: 'No answers given' };

const METHOD: Record<BallotKind, Phrase> = {
  approval: { textKey: 'pilot.reflect.record.approvalBallot', text: 'Approval ballot' },
  quadratic: { textKey: 'pilot.reflect.record.quadraticBallot', text: 'Quadratic ballot' },
};
const ORDER: Record<BallotOrder, Phrase> = {
  'approval-first': { textKey: 'pilot.reflect.record.approvalThenQuadratic', text: 'Approval, then quadratic' },
  'quadratic-first': { textKey: 'pilot.reflect.record.quadraticThenApproval', text: 'Quadratic, then approval' },
};
const BUCKET: Record<DurationBucket, Phrase> = {
  'under-30s': { textKey: 'pilot.reflect.record.under30s', text: 'Under 30 seconds' },
  '30s-2m': { textKey: 'pilot.reflect.record.to2m', text: '30 seconds to 2 minutes' },
  '2m-5m': { textKey: 'pilot.reflect.record.to5m', text: '2 to 5 minutes' },
  'over-5m': { textKey: 'pilot.reflect.record.over5m', text: 'Over 5 minutes' },
};

/** Every field of a record as a label and its values, in the record's own order. `titles` names the drafts. */
export function recordLines(record: ResearchRecord, titles: Record<number, string> = {}): RecordLine[] {
  const yesNo = (v: boolean) => (v ? YES : NO);
  const draft = (id: number): string => titles[id] || `#${id}`;
  const lines: RecordLine[] = [
    { id: 'code', label: { textKey: 'pilot.reflect.record.code', text: 'Your code' }, values: [{ raw: showCode(record.code) }] },
    { id: 'round', label: { textKey: 'pilot.reflect.record.round', text: 'This round’s address' }, values: [{ raw: record.round }] },
    { id: 'lang', label: { textKey: 'pilot.reflect.record.lang', text: 'Language of the app' }, values: [{ raw: record.lang }] },
    { id: 'order', label: { textKey: 'pilot.reflect.record.order', text: 'Order of your two ballots' }, values: [ORDER[record.order]] },
  ];
  const { ballots, survey } = record;
  if (!ballots) {
    lines.push({ id: 'ballots', label: { textKey: 'pilot.reflect.record.ballots', text: 'Your two ballots' }, values: [NOT_SHARED] });
  } else {
    const approved = ballots.approval?.map((id) => ({ raw: draft(id) }));
    const votes = ballots.quadratic && Object.entries(ballots.quadratic).map(([id, count]): RecordValue => (
      { textKey: 'pilot.reflect.record.votes', text: '{title}: votes given, {count}', vars: { title: draft(Number(id)), count } }
    ));
    lines.push(
      { id: 'ballots.approval', label: { textKey: 'pilot.reflect.record.approved', text: 'Drafts you approved' }, about: METHOD.approval, values: !approved ? [NOT_SENT] : approved.length ? approved : [NOTHING_CHOSEN] },
      { id: 'ballots.quadratic', label: { textKey: 'pilot.reflect.record.gave', text: 'Votes you gave' }, about: METHOD.quadratic, values: !votes ? [NOT_SENT] : votes.length ? votes : [NOTHING_CHOSEN] },
    );
    for (const kind of KINDS) {
      const time = ballots.time[kind];
      const returns = ballots.returns[kind];
      const edited = ballots.edited[kind];
      lines.push(
        { id: `ballots.time.${kind}`, label: { textKey: 'pilot.reflect.record.time', text: 'Rough time on this ballot' }, about: METHOD[kind], values: [time ? BUCKET[time] : NOT_RECORDED] },
        { id: `ballots.returns.${kind}`, label: { textKey: 'pilot.reflect.record.returns', text: 'Times you came back to this ballot from the check' }, about: METHOD[kind], values: [returns === undefined ? NOT_RECORDED : { raw: String(returns) }] },
        { id: `ballots.edited.${kind}`, label: { textKey: 'pilot.reflect.record.edited', text: 'You changed a choice after seeing both ballots' }, about: METHOD[kind], values: [edited === undefined ? NOT_RECORDED : yesNo(edited)] },
      );
    }
    lines.push({
      id: 'ballots.explainerOpened',
      label: { textKey: 'pilot.reflect.record.explainer', text: 'You opened the explanation of quadratic voting' },
      values: [ballots.returns.quadratic === undefined && !ballots.explainerOpened ? NOT_RECORDED : yesNo(ballots.explainerOpened)],
    });
  }
  const surveyLabel: Phrase = { textKey: 'pilot.reflect.record.survey', text: 'Your survey answers' };
  if (!survey) lines.push({ id: 'survey', label: surveyLabel, values: [NOT_SHARED] });
  else if (Object.keys(survey).length === 0) lines.push({ id: 'survey', label: surveyLabel, values: [NO_ANSWERS] });
  else {
    for (const item of allItems(record.surveyVersion)) {
      if (!Object.hasOwn(survey, item.id)) continue;
      const value = survey[item.id];
      const words = item.type === 'scale' ? SCALES[item.scale!][Number(value) - 1] : item.options?.find((o) => o.value === value);
      lines.push({
        id: `survey.${item.id}`,
        label: { textKey: item.textKey, text: item.text },
        ...(item.about ? { about: METHOD[item.about] } : {}),
        values: [words ? { textKey: words.textKey, text: words.text } : { raw: item.type === 'draft' ? draft(Number(value)) : String(value) }],
      });
    }
  }
  lines.push(
    { id: 'consentVersion', label: { textKey: 'pilot.reflect.record.consentVersion', text: 'Version of the information you agreed to' }, values: [{ raw: record.consentVersion }] },
    { id: 'surveyVersion', label: { textKey: 'pilot.reflect.record.surveyVersion', text: 'Version of the survey' }, values: [{ raw: record.surveyVersion }] },
    { id: 'v', label: { textKey: 'pilot.reflect.record.format', text: 'Format of this record' }, values: [{ raw: String(record.v) }] },
  );
  return lines;
}
