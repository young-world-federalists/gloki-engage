// Every sentence of the issue box (PLAN.md 5.5.1) and of the move confirmations
// (5.5.2), as a `Msg`: its key, its English default and what fills it. French
// and Swahili are in src/i18n/pathway/{fr,sw}.box.ts and {fr,sw}.moving.ts.
//
// Pure: no React, no reads, nothing from the app's i18n at run time, so Node's
// test runner reads it (npm run test:pathway).
//
// A component turns a Msg into text with `msgText(t, tn, msg)`. A counted Msg
// (`count` set) carries the English already chosen for its count, and fr and sw
// have `.one` and `.other` forms of its key (tools/pathway-i18n-check.mjs knows a
// key is counted when it is made with `msgN(`).
import type { TFunction, TnFunction } from '../../i18n';
import type { PluralForms } from '../../i18n/types';
import type { MoveId, Msg, Step } from '../../types/pathway';

type Params = Record<string, string | number>;

/** A sentence. */
export function msg(key: string, en: string, params?: Params): Msg {
  return params ? { key, en, params } : { key, en };
}

/** A sentence that changes with `count`; `en` is the English form for that count. */
export function msgN(key: string, count: number, forms: PluralForms, params?: Params): Msg {
  const en = new Intl.PluralRules('en').select(count) === 'one' ? forms.one : forms.other;
  return params ? { key, en, params, count } : { key, en, count };
}

/** A Msg in the reader's language: `msgText(t, tn, view.heading)`. */
export function msgText(t: TFunction, tn: TnFunction, m: Msg): string {
  return m.count === undefined
    ? t(m.key, m.en, m.params)
    : tn(m.key, m.count, { one: m.en, other: m.en }, m.params);
}

/** Several Msgs as one paragraph (the box's status line). */
export function msgsText(t: TFunction, tn: TnFunction, ms: Msg[]): string {
  return ms.map((m) => msgText(t, tn, m)).join(' ');
}

// ---------------------------------------------------------------------------
// Names, dates and quotes that go into the sentences.

/**
 * What the sentences need from the reader's language and place. Build one with
 * {@link pathwayFormat}; the default is English with this device's time zone.
 */
export interface PathwayFormat {
  /** A step's name ("Causes"): pass `(s) => t(\`stage.${s}\`)`. */
  stage(step: Step): string;
  /** A planned day: "Fri 9 Jan". */
  day(iso: string): string;
  /** A moment with its time zone: "Fri 9 Jan, 18:00 EAT". */
  time(iso: string): string;
  /** A solution's words in quotes: “Clean the well” / « Nettoyer le puits ». */
  quote(text: string): string;
  /** "A, B and C" in the reader's language. */
  list(items: string[]): string;
}

const ENGLISH_STAGES: Record<Step, string> = {
  problem: 'Problem',
  discussion: 'Causes',
  proposals: 'Solutions',
  vote: 'Vote',
  mandate: 'Mandate',
};

// Browsers name a zone by its letters (EAT, CET) only in the English of the
// places that use them, and write GMT+3 elsewhere: the first with letters wins
// (as the pilot's `whenText`).
const ZONE_LANGS = ['en-GB', 'en-US', 'en-KE', 'en-ZA', 'en-NG', 'en-IN', 'en-AU', 'en-NZ'];
const OFFSET_NAME = /^(GMT|UTC)\s?[+\-−]/;

function zoneName(date: Date, intlLocale: string, timeZone: string | undefined): string {
  const nameIn = (l: string) =>
    new Intl.DateTimeFormat(l, { timeZone, timeZoneName: 'short' }).formatToParts(date).find((p) => p.type === 'timeZoneName')?.value ?? '';
  const own = nameIn(intlLocale);
  if (own && !OFFSET_NAME.test(own)) return own;
  return ZONE_LANGS.map(nameIn).find((name) => name && !OFFSET_NAME.test(name)) ?? own;
}

/**
 * Names, dates and quotes in `locale` ('en', 'fr', 'sw'). Dates are in
 * `timeZone` (default: this device's), and a time always names its zone. A date
 * says its year when that is not the current one (`now`, by default the
 * device's clock): a close a year too late must not look like next week. Make one per locale and keep it (it holds its formatters).
 */
export function pathwayFormat(
  locale: string,
  stageName: (step: Step) => string = (s) => ENGLISH_STAGES[s],
  timeZone?: string,
  now: () => number = Date.now,
): PathwayFormat {
  const intlLocale = locale === 'en' ? 'en-GB' : locale;
  const dayFormat = new Intl.DateTimeFormat(intlLocale, { weekday: 'short', day: 'numeric', month: 'short', timeZone });
  const farDayFormat = new Intl.DateTimeFormat(intlLocale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone });
  const yearFormat = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone });
  // English puts a comma after the weekday only when there is a year: left out, so both read alike.
  const dayText = (d: Date): string => {
    if (yearFormat.format(d) === yearFormat.format(now())) return dayFormat.format(d);
    const text = farDayFormat.format(d);
    return locale === 'en' ? text.replace(',', '') : text;
  };
  const clockFormat = new Intl.DateTimeFormat(intlLocale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });
  const listFormat = typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(intlLocale, { type: 'conjunction' }) : null;
  // A zone's name can change with the date (summer time): one per moment read.
  const zones = new Map<number, string>();
  const dateOf = (iso: string): Date | null => {
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? null : new Date(ms);
  };
  return {
    stage: stageName,
    day: (iso) => {
      const d = dateOf(iso);
      return d ? dayText(d) : iso;
    },
    time: (iso) => {
      const d = dateOf(iso);
      if (!d) return iso;
      let zone = zones.get(d.getTime());
      if (zone === undefined) {
        zone = zoneName(d, intlLocale, timeZone);
        zones.set(d.getTime(), zone);
      }
      return `${dayText(d)}, ${clockFormat.format(d)} ${zone}`;
    },
    quote: (text) => (locale === 'fr' ? `«\u00a0${text}\u00a0»` : `“${text}”`),
    list: (items) => (listFormat ? listFormat.format(items) : items.join(', ')),
  };
}

/**
 * The same format for a short issue: its `discussion` is Solutions, and its last
 * step is the Result.
 */
export function shortFormat(format: PathwayFormat, t: TFunction): PathwayFormat {
  return {
    ...format,
    stage: (step) =>
      step === 'mandate' ? t('council.p.step.result', 'Result') : format.stage(step === 'discussion' ? 'proposals' : step),
  };
}

/**
 * Planned dates for one line, in order: each its day, and its time too when another of them
 * falls on the same day in the reader's zone.
 */
export function plannedDays(isos: readonly string[], format: Pick<PathwayFormat, 'day' | 'time'>): string[] {
  const days = isos.map((iso) => format.day(iso));
  return isos.map((iso, i) => (days.some((day, j) => j !== i && day === days[i]) ? format.time(iso) : days[i]));
}

/** "A or B" in the reader's language: any one of them can do it. */
export function eitherOf(items: string[], locale: string): string {
  if (typeof Intl.ListFormat !== 'function') return items.join(', ');
  return new Intl.ListFormat(locale === 'en' ? 'en-GB' : locale, { type: 'disjunction' }).format(items);
}

let english: PathwayFormat | null = null;

/** English, in this device's time zone: the default where no format is given. */
export function englishFormat(): PathwayFormat {
  english ??= pathwayFormat('en');
  return english;
}

// ---------------------------------------------------------------------------
// The box (5.5.1): `pathway.box.*`.

export const BOX = {
  // Headings.
  problemHeading: () => msg('pathway.box.problemHeading', 'Is this a shared problem?'),
  causesHeading: () => msg('pathway.box.causesHeading', 'What causes this problem?'),
  solutionsHeading: () => msg('pathway.box.solutionsHeading', 'What would solve it?'),
  voteHeading: () => msg('pathway.box.voteHeading', 'Which solutions do you want?'),
  mandateHeading: () => msg('council.a.boxMandateHeading', 'The voters chose a solution'),
  mandateHeadingTied: () => msg('pathway.box.mandateHeadingTied', 'The vote was tied. No solution won.'),
  mandateHeadingEmpty: () => msg('pathway.box.mandateHeadingEmpty', 'Nobody voted. No solution won.'),
  /** The Mandate step before the outcome is known. */
  mandateHeadingUnknown: () => msg('pathway.box.mandateHeadingUnknown', 'The vote has ended.'),

  // "You", for people who can act.
  problemYou: () => msg('pathway.box.problemYou', 'Second it if it affects you too. Others see your name. You can undo it.'),
  problemYouSeconded: () => msg('pathway.box.problemYouSeconded', 'You seconded it. You can undo it.'),
  problemYouNotForMe: () => msg('pathway.box.problemYouNotForMe', 'You said it is not for you. You can undo it.'),
  causesYou: () => msg('pathway.box.causesYou', 'Add a cause, or agree with the causes you think are true.'),
  solutionsYou: () => msg('pathway.box.solutionsYou', 'Add a solution, or back the ones you want.'),
  solutionsYouBallot: () => msg('pathway.box.solutionsYouBallot', 'Add a solution, or back the ones you want on the ballot.'),
  voteYou: () => msg('pathway.box.voteYou', 'Give hearts to the solutions you want. You vote once.'),
  voteYouVoted: () => msg('pathway.box.voteYouVoted', 'You voted.'),
  voteYouVotedResults: () => msg('pathway.box.voteYouVotedResults', 'You voted. See the results so far.'),
  voteYouVotedSecret: (date: string) => msg('pathway.box.voteYouVotedSecret', 'You voted. Results after {date}.', { date }),
  voteBallotWaiting: () => msg('pathway.box.voteBallotWaiting', 'Your ballot is not in yet. See why on the ballot.'),
  /** At the Mandate, for someone who agreed already. */
  mandateAgreed: () => msg('council.r.box.agreed', 'You agree with the result.'),
  mandateYou: () => msg('pathway.box.mandateYou', 'You can say you agree with the result. It does not use your points.'),

  // "You", for people who cannot act.
  join: (community: string) => msg('pathway.box.join', 'To take part, join {community}.', { community }),
  /** The same, while the community's name is not known. */
  joinThis: () => msg('pathway.box.joinThis', 'To take part, join this community.'),
  organisation: () =>
    msg('pathway.box.organisation', 'Organisations can read, but only people take part. Each person has an equal say.'),
  verifyVote: (r: number, n: number) =>
    msgN('pathway.box.verifyVote', r, {
      one: 'Only verified members can vote. You need 1 vouch; you have {n}. If you are verified before voting closes, you can still vote.',
      other: 'Only verified members can vote. You need {r} vouches; you have {n}. If you are verified before voting closes, you can still vote.',
    }, { r, n }),
  verifyVoteNoCount: () =>
    msg('pathway.box.verifyVoteNoCount', 'Only verified members can vote. If you are verified before voting closes, you can still vote.'),
  verifyMandate: (r: number, n: number) =>
    msgN('pathway.box.verifyMandate', r, {
      one: 'Only verified members can say they agree with the result. You need 1 vouch; you have {n}.',
      other: 'Only verified members can say they agree with the result. You need {r} vouches; you have {n}.',
    }, { r, n }),
  verifyMandateNoCount: () => msg('pathway.box.verifyMandateNoCount', 'Only verified members can say they agree with the result.'),
  notOnList: () =>
    msg('pathway.box.notOnList', "You are not on this vote's voter list. It was fixed when the secret vote was set up. You can follow the result."),
  notOnListUnverified: () =>
    msg(
      'pathway.box.notOnListUnverified',
      "You are not on this vote's voter list. It was fixed when the secret vote was set up. You can follow the result. Getting verified now lets you vote next time.",
    ),

  // The line under the status for a member who is not verified yet, from Solutions on.
  verifyToVote: (r: number, n: number) =>
    msgN('pathway.box.verifyToVote', r, {
      one: 'To vote on this issue you need 1 vouch from a verified person. You have {n}.',
      other: 'To vote on this issue you need {r} vouches from verified people. You have {n}.',
    }, { r, n }),
  verifyToVoteNoCount: () => msg('pathway.box.verifyToVoteNoCount', 'To vote on this issue you need to be verified.'),
  verifySecretList: () => msg('pathway.box.verifySecretList', "A secret vote's voter list is fixed when an author sets the vote up. Nobody can be added later."),

  // Status: what is true so far.
  problemSeconded: (up: number, m: number, needed: number) =>
    msgN('pathway.box.problemSeconded', m, {
      one: 'Seconded: {up} of {m} member. Needed: {needed}.',
      other: 'Seconded: {up} of {m} members. Needed: {needed}.',
    }, { up, m, needed }),
  problemSecondedMet: (up: number, m: number) =>
    msgN('pathway.box.problemSecondedMet', m, {
      one: 'Seconded: {up} of {m} member. That is enough to move on.',
      other: 'Seconded: {up} of {m} members. That is enough to move on.',
    }, { up, m }),
  causesCount: (c: number) => msg('pathway.box.causesCount', 'Causes so far: {c}.', { c }),
  causesNone: () => msg('pathway.box.causesNone', 'No causes yet.'),
  solutionsCount: (s: number) => msg('pathway.box.solutionsCount', 'Solutions so far: {s}.', { s }),
  onBallot: (k: number) => msg('pathway.box.onBallot', 'On the ballot: {k}.', { k }),
  voteVoted: (n: number, v: number) =>
    msgN('pathway.box.voteVoted', v, {
      one: 'Voted: {n} of the {v} member who can vote.',
      other: 'Voted: {n} of the {v} members who can vote.',
    }, { n, v }),
  voteVotedRoll: (n: number, r: number) =>
    msgN('pathway.box.voteVotedRoll', r, {
      one: 'Voted: {n} of the {r} person on the voter list.',
      other: 'Voted: {n} of the {r} people on the voter list.',
    }, { n, r }),
  mandateStatus: () => msg('pathway.box.mandateStatus', 'Not binding: it says what the voters want done. This is the last step.'),
  mandateStatusNone: () => msg('pathway.box.mandateStatusNone', 'There is nothing to act on. This is the last step.'),
  lastStep: () => msg('pathway.box.lastStep', 'This is the last step.'),

  // Status: what comes next, and who starts it (people who cannot move it on).
  nextPlanned: (stage: string, date: string, mover: string) =>
    msg('pathway.box.nextPlanned', 'Next: {stage}, planned for {date}. Only {mover} can start it.', { stage, date, mover }),
  nextPlannedPast: (stage: string, date: string, mover: string) =>
    msg('pathway.box.nextPlannedPast', 'Next: {stage}. It was planned for {date}. Only {mover} can start it.', { stage, date, mover }),
  solutionsThenClosed: () => msg('pathway.box.solutionsThenClosed', 'Then nobody can add or back solutions.'),
  voteNoClose: (mover: string) =>
    msg('pathway.box.voteNoClose', 'Only {mover} can end the vote. No closing time was set.', { mover }),
  voteAdvisory: (date: string, mover: string) =>
    msg('pathway.box.voteAdvisory', 'Planned to close {date}. Only {mover} can end the vote, at any time.', { date, mover }),
  // A vote that closes at a kept time: the result shows by itself (plan.ts `resultIsOut`, 27 Dec 2026).
  // `mover` is no longer named: nobody has to publish it.
  voteFixed: (date: string) =>
    msg('council.v.voteFixed', 'Voting closes {date}. Then the result shows here by itself.', { date }),
  voteFixedPast: (date: string) =>
    msg('council.v.voteFixedPast', 'Voting closed {date}. The result shows here by itself.', { date }),
  voteAfterCount: () =>
    msg('council.v.voteAfterCount', 'Once the ballots are counted, the result shows here by itself.'),
  /** A secret vote with no plan this app can read (from before plans). */
  votePublishAfterCount: (mover: string) =>
    msg('council.v.publishAfterCount', 'Once the ballots are counted, the result can be published. Only {mover} can do it.', { mover }),
  // A vote planned as secret whose set-up no author has finished: nobody can vote, before its closing time or after.
  voteSetUpWaits: () =>
    msg('council.v.setUpWaits', 'A secret vote was chosen, and an author has not finished setting it up. Nobody can vote before that.'),
  voteNeverSetUp: () => msg('council.v.neverSetUp', 'The secret vote was never set up, so no vote was held.'),
  voteSetUpAgain: () => msg('council.v.setUpAgain', 'An author can still set it up, with a new closing time.'),
  voteSetUpHere: () => msg('council.v.setUpHere', 'Finish setting up the secret vote, on the card below.'),
  closeMoved: (date: string, name: string) =>
    msg('pathway.box.closeMoved', 'Closing time moved to {date} by {name}.', { date, name }),

  // Status for the people who move it on: dates without "Only {mover}".
  planned: (date: string) => msg('pathway.box.planned', 'Planned: {date}.', { date }),
  plannedPast: (date: string) => msg('pathway.box.plannedPast', 'It was planned for {date}.', { date }),
  voteCloses: (date: string) => msg('pathway.box.voteCloses', 'Voting closes {date}.', { date }),
  voteClosed: (date: string) => msg('pathway.box.voteClosed', 'Voting closed {date}.', { date }),
  votePlannedClose: (date: string) => msg('pathway.box.votePlannedClose', 'Planned to close {date}.', { date }),
  voteNoCloseSet: () => msg('pathway.box.voteNoCloseSet', 'No closing time was set.'),

  // The author row at the last step.
  tellResult: () => msg('pathway.box.tellResult', 'Tell the members the result, so they know.'),
  // The author row of a secret vote: there is no step to take, the result shows by itself.
  resultByItself: () => msg('council.v.resultByItself', 'Nothing to press: the result shows by itself when the ballots are counted.'),
};

// ---------------------------------------------------------------------------
// Who can vote (council plan, December 2026, decision 1): `council.a.*`. French and
// Swahili are in src/i18n/council/{fr,sw}.a.ts.

// Members vote whether or not they are verified (Eston, 27 Dec 2026: say it as a fact of the rule, not as
// something Gloki failed to check). The result says how many of them are verified (mandateRecord.ts).
const NOT_ONLY_VERIFIED = (): Msg =>
  msg('council.v.membersVerifiedOrNot', 'Members vote whether they are verified or not.');

export const VOTERS = {
  /** Who can vote in a community, by its kind (VoteRuleNote, and the choice when one is created). */
  ruleMembers: () => msg('council.a.ruleMembers', 'Who can vote here: every member who is in when a vote starts.'),
  ruleOpen: () =>
    msg('council.a.ruleOpen', 'Who can vote here: verified members. Anyone can join this community, so a vote needs people that others have vouched for.'),
  /** The start sheet of a members vote: who can vote, who joined lately, and what is not checked. */
  startLines: (v: number, k: number | null, community: string): Msg[] => [
    msgN('council.a.startWho', v, {
      one: 'Who can vote: the {v} person who is a member of {community} now. People who join later can vote in the next vote.',
      other: 'Who can vote: the {v} people who are members of {community} now. People who join later can vote in the next vote.',
    }, { v, community }),
    ...(k !== null && k > 0
      ? [msgN('council.a.startRecent', k, {
        one: '{k} of them joined in the last 7 days.',
        other: '{k} of them joined in the last 7 days.',
      }, { k })]
      : []),
    NOT_ONLY_VERIFIED(),
  ],
  /** The start sheet when the community's kind could not be read. */
  startUnread: (community: string) =>
    msg('council.a.startUnread', 'We could not read whether {community} is for members only, so the vote cannot start yet. Try again.', { community }),
  /** The ballot of a members vote. */
  ballotMembers: (v: number, community: string) =>
    msgN('council.v.ballotMembers', v, {
      one: 'Who can vote: the {v} person who was a member of {community} when this vote started.',
      other: 'Who can vote: the {v} people who were members of {community} when this vote started. A member let each of them in.',
    }, { v, community }),
  /** The ballot of a vote of verified members. */
  ballotVerified: (community: string) =>
    msg('council.a.ballotVerified', 'Who can vote: verified members of {community}.', { community }),
  /** A member who joined after a members vote started. */
  joinedLate: () =>
    msg('council.a.joinedLate', 'You joined after this vote started, so you cannot vote in it. You can vote in the next one.'),
  /** The list of a members vote could not be read on this device. */
  unread: () =>
    msg('council.a.votersUnread', 'This device could not read the voter list, so it shows no ballot and no result. Try again.'),
  /** A secret members vote's ballot, when some of its people had no ballot paper at the set-up. */
  ballotPapers: (r: number, v: number, community: string) =>
    msg('council.v.ballotPapers', 'Who can vote: {r} of the {v} people who were members of {community} when this vote started, the ones with a ballot paper. A member let each of them in.', { r, v, community }),
  /** Open ballots in a members vote from people who are not on its list. */
  notOnList: (n: number) =>
    msgN('council.a.notOnList', n, {
      one: '{n} ballot came from a person who could not vote. It is not counted.',
      other: '{n} ballots came from people who could not vote. They are not counted.',
    }, { n }),
  /** A secret members vote: people who can vote and have no ballot paper. */
  noPaper: (p: number, v: number, community: string) =>
    msgN('council.a.noPaper', p, {
      one: '{p} of the {v} people who can vote has no ballot paper yet, so they could not vote in a secret vote. Ask them to open {community} once before you start.',
      other: '{p} of the {v} people who can vote have no ballot paper yet, so they could not vote in a secret vote. Ask them to open {community} once before you start.',
    }, { p, v, community }),
};

// ---------------------------------------------------------------------------
// Moving on (5.5.2): `pathway.moving.*`. The keys from PR1 keep their English.

const MOVE_LABELS: Record<MoveId, () => Msg> = {
  toCauses: () => msg('pathway.moving.toCauses', 'Move to Causes'),
  toSolutions: () => msg('pathway.moving.toSolutions', 'Move to Solutions'),
  startVote: () => msg('pathway.moving.startVote', 'Start the vote'),
  endVote: () => msg('pathway.moving.endVote', 'End the vote and publish'),
  publish: () => msg('pathway.moving.publish', 'Publish the result'),
  openSolutions: () => msg('council.p.move.open', 'Open solutions'),
  finishSolutions: () => msg('council.p.move.finish', 'Finish opening solutions'),
};

export const MOVING = {
  /** The move button's words. */
  label: (move: MoveId) => MOVE_LABELS[move](),
  /** The confirmation's title: pass the button's words, already translated. */
  title: (action: string) => msg('pathway.moving.confirmTitle', '{action}?', { action }),
  /** Last line of every confirmation, in the warning colour. */
  noReturn: () => msg('pathway.moving.noReturn', 'It cannot go back a step.'),

  // The author row's sentence.
  youMove: () => msg('pathway.moving.youMove', 'Only you can move this issue to the next step.'),
  youAndOthersMove: (names: string) =>
    msg('pathway.moving.youAndOthersMove', 'Only you and {names} can move this issue to the next step.', { names }),
  // What comes next, for everyone else.
  nextWaiting: (stage: string, mover: string) =>
    msg('pathway.moving.nextWaiting', 'Next: {stage}. Only {mover} can start it.', { stage, mover }),
  nextReady: (stage: string, mover: string) =>
    msg('pathway.moving.nextReady', 'Next: {stage}. Only {mover} can start it, and can do so now.', { stage, mover }),

  // What a move does.
  effectCauses: () =>
    msg('pathway.moving.effectCauses', 'Seconding closes, and the problem text can no longer be edited. Members name what causes the problem.'),
  effectSolutionsUntilVote: () =>
    msg('pathway.moving.effectSolutionsUntilVote', 'Members can add solutions and back them. Causes stay open until the vote starts.'),
  ballotOn: (k: number, list: string) =>
    msgN('pathway.moving.ballotOn', k, {
      one: '1 solution goes on the ballot: {list}.',
      other: '{k} solutions go on the ballot: {list}.',
    }, { k, list }),
  ballotOff: (k: number, list: string) =>
    msgN('pathway.moving.ballotOff', k, {
      one: 'Not on the ballot: {list} (no backer other than its writer).',
      other: 'Not on the ballot: {list} (no backer other than their writers).',
    }, { k, list }),
  effectVoteCloses: () => msg('pathway.moving.effectVoteCloses', 'Nobody can add or back solutions after this. Causes close.'),
  effectVoteOpen: () => msg('pathway.moving.effectVoteOpen', 'Anyone who can read this issue will see who gave hearts to what.'),
  effectEndOpen: () =>
    msg('pathway.moving.effectEndOpen', 'Voting ends now. The solution with the most hearts is the result. Nobody can vote after this.'),
  effectEndOpenNoWinner: () => msg('pathway.moving.effectEndOpenNoWinner', 'Voting ends now. Nobody can vote after this.'),
  effectPublish: () => msg('pathway.moving.effectPublish', 'The result is published as counted.'),

  // Warnings.
  warnNoCauses: () => msg('pathway.moving.warnNoCauses', 'No causes yet. Solutions will not answer a cause.'),
  warnFewCauses: (p: number, m: number) =>
    msgN('pathway.moving.warnFewCauses', p, {
      one: 'So far 1 of the {m} members has added or agreed with a cause.',
      other: 'So far {p} of the {m} members have added or agreed with a cause.',
    }, { p, m }),
  warnOneOnBallot: () =>
    msg('pathway.moving.warnOneOnBallot', 'Only one solution is on the ballot. Voters will have nothing to choose between.'),
  warnUnverifiedLate: (u: number, m: number) =>
    msgN('pathway.moving.warnUnverifiedLate', u, {
      one: '1 of the {m} members is not verified yet. They can vote only if they are verified before voting closes.',
      other: '{u} of the {m} members are not verified yet. They can vote only if they are verified before voting closes.',
    }, { u, m }),
  warnUnverifiedSecret: (u: number, m: number) =>
    msgN('pathway.moving.warnUnverifiedSecret', u, {
      one: '1 of the {m} members is not verified yet and will not be on the voter list.',
      other: '{u} of the {m} members are not verified yet and will not be on the voter list.',
    }, { u, m }),
  warnLeftOut: (n: number, v: number) =>
    msgN('pathway.moving.warnLeftOut', v, {
      one: 'Voted: {n} of the {v} member who can vote. Ending now leaves the others out.',
      other: 'Voted: {n} of the {v} members who can vote. Ending now leaves the others out.',
    }, { n, v }),
  warnPlannedClose: (date: string) => msg('pathway.moving.warnPlannedClose', 'Voting was planned to close {date}.', { date }),
  warnTied: (list: string) =>
    msg('pathway.moving.warnTied', '{list} are tied. If you end it now, no solution wins. You could wait for more votes.', { list }),
  warnEmpty: () => msg('pathway.moving.warnEmpty', 'Nobody has voted. If you end it now, there is no result.'),
  warnTiedFinal: (list: string) => msg('pathway.moving.warnTiedFinal', '{list} are tied, so no solution wins.', { list }),
  warnEmptyFinal: () => msg('pathway.moving.warnEmptyFinal', 'Nobody voted, so there is no result.'),

  // Why a move cannot happen (the button is disabled with this reason).
  moreNeeded: (k: number) =>
    msgN('pathway.moving.moreNeeded', k, {
      one: '1 more member needs to second it.',
      other: '{k} more members need to second it.',
    }, { k }),
  refuseNoSolutions: () =>
    msg('pathway.moving.refuseNoSolutions', 'There are no solutions yet. A vote needs at least one, and none can be added once it starts.'),
  refuseEmptyBallot: () => msg('pathway.moving.refuseEmptyBallot', 'No solution can go on the ballot, so the vote cannot start.'),
  refuseEarly: (date: string) =>
    msg('pathway.moving.refuseEarly', 'Voting closes {date}. You can end it earlier only when everyone who can vote has voted.', { date }),
  refuseUncounted: (date: string) =>
    msg('pathway.moving.refuseUncounted', 'Voting closes {date}. You can publish the result after the votes are counted.', { date }),
  refuseUncountedPast: (date: string) =>
    msg('pathway.moving.refuseUncountedPast', 'Voting closed {date}. You can publish the result after the votes are counted.', { date }),
  refuseUncountedNoDate: () =>
    msg('pathway.moving.refuseUncountedNoDate', 'You can publish the result after the votes are counted.'),
};

// ---------------------------------------------------------------------------
// The short pathway (services/pathway/shortPath.ts): `council.p.*`. French and
// Swahili are in src/i18n/council/{fr,sw}-p.ts. The labels of its two moves are
// in MOVE_LABELS above.

export const SHORT = {
  // The box at Problem.
  matterHeading: () => msg('council.p.box.matterHeading', 'Does this matter to you?'),
  matterYou: () => msg('council.p.box.matterYou', 'Say so if it does. Others see your name. You can undo it.'),
  matterYouUp: () => msg('council.p.box.matterYouUp', 'You said it matters to you. You can undo it.'),
  /** The button. */
  matterYes: () => msg('council.p.box.matterYes', 'This matters to me'),
  /**
   * How many say it matters (`a`, the starter left out) of the `n` needed. `starter` is the
   * starter's name, 'you' when the reader is the starter, '' when the name is not known.
   */
  matters: (a: number, n: number, starter: string | 'you' | ''): Msg => {
    if (starter === 'you') return msg('council.p.box.matterCountYou', 'Others who say it matters: {a} of {n} needed.', { a, n });
    return starter
      ? msg('council.p.box.matterCount', 'People who say it matters: {a}. Needed: {n}, not counting {starter}.', { a, n, starter })
      : msg('council.p.box.matterCountAnon', 'People who say it matters: {a}. Needed: {n}, not counting the person who started it.', { a, n });
  },
  /** The same once enough people agree. */
  mattersMet: (a: number, starter: string | 'you' | ''): Msg => {
    if (starter === 'you') return msg('council.p.box.matterMetYou', 'Enough others say it matters: {a}.', { a });
    return starter
      ? msg('council.p.box.matterMet', 'Enough people say it matters: {a}, not counting {starter}.', { a, starter })
      : msg('council.p.box.matterMetAnon', 'Enough people say it matters: {a}, not counting the person who started it.', { a });
  },
  /** In place of the count in a community of one. */
  matterAlone: () => msg('council.p.box.matterAlone', 'You are the only member here, so nobody else has to agree.'),
  nextIfAgreed: (date: string) => msg('council.p.box.nextIfAgreed', 'Next: Solutions, from {date}, once enough people agree.', { date }),
  nextOpens: (by: string, date: string) => msg('council.p.box.nextOpens', 'Next: Solutions. {by} can open them from {date}.', { by, date }),
  stillOpen: (date: string) =>
    msg('council.p.box.stillOpen', 'The date to agree by was {date}. Not enough people have agreed yet, so the issue stays open here.', { date }),
  /** For whoever moves it on: how many people are missing stands beside the button. */
  agreeByWas: (date: string) => msg('council.p.box.agreeByWas', 'The date to agree by was {date}.', { date }),
  waitOpen: (by: string) => msg('council.p.box.waitOpen', 'Waiting for {by} to open solutions.', { by }),

  // The box at Solutions.
  boxVoteFrom: (by: string, date: string) =>
    msg('council.p.box.voteFrom', '{by} can start the vote from {date}. Solutions stay open until then.', { by, date }),
  waitVote: (by: string) => msg('council.p.box.waitVote', 'Waiting for {by} to start the vote. Solutions stay open until then.', { by }),
  voteCould: (date: string) =>
    msg('council.p.box.voteCould', 'The vote was planned for {date}. Solutions stay open until you start it.', { date }),
  halfOpen: () =>
    msg('council.p.box.halfOpen', 'Members can add solutions now. Finish opening them, so the vote can start later.'),

  // The starter's offer at Problem.
  coAuthorWhy: () => msg('council.p.box.coAuthorWhy', 'If you are away, nobody can move it on.'),
  coAuthorAdd: () => msg('council.p.box.coAuthorAdd', 'Add a co-author'),

  // Why a move waits.
  needDate: (k: number, date: string) =>
    msgN('council.p.move.needDate', k, {
      one: 'Solutions can open from {date}, once 1 more person agrees.',
      other: 'Solutions can open from {date}, once {k} more people agree.',
    }, { k, date }),
  needOnly: (k: number) =>
    msgN('council.p.move.needOnly', k, {
      one: 'Solutions can open once 1 more person agrees.',
      other: 'Solutions can open once {k} more people agree.',
    }, { k }),
  dateOnly: (date: string) => msg('council.p.move.dateOnly', 'You can open solutions from {date}.', { date }),
  moveVoteFrom: (date: string) => msg('council.p.move.voteFrom', 'You can start the vote from {date}.', { date }),

  // What a move does.
  /** The discussion did not load (it is one read, and can grow too long for the node to answer). */
  causesUnread: () => msg('council.p.move.causesUnread', 'We could not count the causes just now, so there may be none yet.'),
  opens: () => msg('council.p.move.opens', 'Members can add solutions and back them. Causes stay open until the vote starts.'),
  opensClosed: () =>
    msg('council.p.move.opensClosed', 'Nobody can say it matters after this, and the problem text can no longer be edited.'),
  voteThen: (date: string) => msg('council.p.move.voteThen', 'You can start the vote from {date}.', { date }),
  /** Real pages only: the panel adds it, `moveEffects` does not. */
  twoPasskeys: () =>
    msg('council.p.move.twoPasskeys', 'This is done in two parts, so your device asks for your passkey twice.'),
  finishDoes: () =>
    msg('council.p.move.finishDoes', 'Members can already add and back solutions. This makes the vote possible.'),

  // What came of it.
  halfDone: () =>
    msg('council.p.move.halfDone', 'Solutions are open. The second part did not go through. You can finish it now or later.'),
  /** A window gave no answer, and the stage read since says that nothing went through. */
  notMoved: () => msg('council.p.move.notMoved', 'This has not gone through yet. You can try again.'),
  opened: () => msg('council.p.move.opened', 'Solutions are open.'),
  datesUnsaved: () => msg('council.p.move.datesUnsaved', 'Solutions are open, but the new dates were not saved.'),
};
