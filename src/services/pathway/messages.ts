// Share messages (PLAN.md 5.5.5): what a member sends from their own phone (the
// phone's share sheet, else a WhatsApp link and copy). Gloki sends no message
// itself. In the sender's UI language: the caller passes its `t` and `tn`.
// Pure: no React, no reads (W1-B's ShareMessageButton shows and sends them).
//
// A members-only community's message never carries the issue's title or text:
// "an issue" stands in for the title, and nothing else of the issue is said.
import type { TFunction, TnFunction } from '../../i18n';
import type { Step } from '../../types/pathway';
import { bareTitle } from '../../utils/bareTitle.ts';
import { pathStage } from './shortPath.ts';

/** The sender's translate functions (`useI18n()`). */
export interface Translator {
  t: TFunction;
  tn: TnFunction;
}

interface ShareBase {
  /** The issue's title (its `description`). Never used when `membersOnly`. */
  title: string;
  /** The community's name. */
  community: string;
  /** A members-only community: the message names no title. */
  membersOnly: boolean;
  /** The issue page's address. */
  link: string;
  /** The issue follows the short pathway: `discussion` is Solutions, and the last step is the Result. */
  short?: boolean;
}

/** A vote's closing time as a message names it, already formatted (weekday, day, month, time and its zone). */
export interface ShareClose {
  kind: 'fixed' | 'advisory';
  date: string;
}

/** Why an issue looks ready to move on, for "Remind {first name}". */
export type ReadyReason =
  | { why: 'seconded'; up: number; members: number }
  /** A short issue: `up` people besides the starter say it matters, and the date to agree by has passed. */
  | { why: 'agreed'; up: number }
  | { why: 'planPassed'; date: string }
  | { why: 'votingClosed'; date: string }
  | { why: 'allVoted' };

export type ShareInput =
  | (ShareBase & { kind: 'tellMembers'; stage: Step; close?: ShareClose | null })
  | (ShareBase & {
    kind: 'remindMover';
    /** The mover's first name. */
    firstName: string;
    /** The step the issue would move to. */
    next: Step;
    ready: ReadyReason;
    /** The person reminded is the only one who can move it (no co-authors). */
    onlyThem: boolean;
  })
  | (ShareBase & {
    kind: 'remindPeople';
    stage: Step;
    close?: ShareClose | null;
    /** Vote only: ballots so far, of the members who can vote (secret: of the people on the voter list). */
    turnout?: { voted: number; of: number } | null;
  })
  | (ShareBase & { kind: 'askBackers' })
  /** The Problem step: how many more members must second it before it can move on (1 or more). */
  | (ShareBase & { kind: 'askSeconders'; missing: number })
  /** The issue as it stands, for the Problem step, where nothing has moved yet. */
  | (ShareBase & { kind: 'issue' })
  | (ShareBase & {
    kind: 'result';
    /** How the vote ended (MandateRecord). */
    outcome: 'winner' | 'tied' | 'empty' | 'none';
    /** The winning solution's words; '' when none or unreadable. */
    winner: string;
    voted: number;
    /** Who could vote; null when not recorded. */
    of: number | null;
    secret: boolean;
    /** A secret vote counted in part: how many of its ballots were; left out or null otherwise. */
    counted?: { n: number; of: number } | null;
  });

const TITLE_MAX = 120;

/** The title as a message quotes it: one line, without its closing stop, cut at a word near TITLE_MAX. */
function quoted(title: string): string {
  const line = bareTitle(title.replace(/\s+/g, ' '));
  if (line.length <= TITLE_MAX) return line;
  const cut = line.slice(0, TITLE_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > TITLE_MAX * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A date inside a sentence: an abbreviation's dot at its end ("janv.") merges with the sentence's own stop. */
const dated = (date: string): string => date.trim().replace(/\.$/, '');

function stageName(stage: Step, { t }: Translator, short = false): string {
  if (short && stage === 'mandate') return t('council.p.step.result', 'Result');
  switch (pathStage(stage, short)) {
    case 'problem':
      return t('stage.problem', 'Problem');
    case 'discussion':
      return t('stage.discussion', 'Causes');
    case 'proposals':
      return t('stage.proposals', 'Solutions');
    case 'vote':
      return t('stage.vote', 'Vote');
    default:
      return t('stage.mandate', 'Mandate');
  }
}

function closeLine(close: ShareClose | null | undefined, { t }: Translator): string | null {
  if (!close) return null;
  return close.kind === 'fixed'
    ? t('pathway.share.closes', 'Voting closes {date}.', { date: dated(close.date) })
    : t('pathway.share.plannedClose', 'Planned to close {date}.', { date: dated(close.date) });
}

function tellMembers(input: Extract<ShareInput, { kind: 'tellMembers' }>, tr: Translator): string | null {
  const { t } = tr;
  let what: string;
  switch (pathStage(input.stage, !!input.short)) {
    case 'discussion':
      what = t('pathway.share.what.discussion', 'Add the causes you see.');
      break;
    case 'proposals':
      what = t('pathway.share.what.proposals', 'Add solutions and back the ones you want.');
      break;
    case 'vote':
      what = input.close?.kind === 'fixed'
        ? t('pathway.share.closes', 'Voting closes {date}.', { date: dated(input.close.date) })
        : t('pathway.share.what.vote', 'Give hearts to the solutions you want.');
      break;
    case 'mandate':
      what = t('pathway.share.what.mandate', 'See the result.');
      break;
    default:
      return null; // An issue starts at Problem: nothing has moved.
  }
  if (input.short && input.stage === 'mandate') {
    // A short issue's result is no step it moves to: the vote has ended.
    const ended = input.membersOnly
      ? t('council.p.share.voteEndedMo', 'A vote on an issue in {community} has ended.', { community: input.community })
      : t('council.p.share.voteEnded', 'The vote on “{title}” in {community} has ended.', { title: quoted(input.title), community: input.community });
    return [ended, what, input.link].join(' ');
  }
  const stage = stageName(input.stage, tr, input.short);
  const lead = input.membersOnly
    ? t('pathway.share.movedMo', 'An issue in {community} has moved to {stage}.', { community: input.community, stage })
    : t('pathway.share.moved', '“{title}” in {community} has moved to {stage}.', { title: quoted(input.title), community: input.community, stage });
  return [lead, what, input.link].join(' ');
}

function readyStatus(ready: ReadyReason, { t, tn }: Translator): string {
  switch (ready.why) {
    case 'seconded':
      return tn('pathway.share.ready.seconded', ready.members, {
        one: 'seconded by {up} of {n} member',
        other: 'seconded by {up} of the {n} members',
      }, { up: ready.up });
    case 'agreed':
      return tn('council.p.share.agreed', ready.up, {
        one: '1 member besides the starter says it matters, and the date to agree by has passed',
        other: '{n} members besides the starter say it matters, and the date to agree by has passed',
      });
    case 'planPassed':
      return t('pathway.share.ready.planPassed', 'the date planned for it was {date}', { date: dated(ready.date) });
    case 'votingClosed':
      return t('pathway.share.ready.votingClosed', 'voting closed {date}', { date: dated(ready.date) });
    default:
      return t('pathway.share.ready.allVoted', 'everyone who can vote has voted');
  }
}

function remindMover(input: Extract<ShareInput, { kind: 'remindMover' }>, tr: Translator): string {
  const { t } = tr;
  const values = { first: input.firstName, next: stageName(input.next, tr, input.short), status: readyStatus(input.ready, tr) };
  const lead = input.membersOnly
    ? t('pathway.share.remindMoverMo', 'Hi {first}, an issue on Gloki looks ready to move to {next}: {status}.', values)
    : t('pathway.share.remindMover', 'Hi {first}, “{title}” on Gloki looks ready to move to {next}: {status}.', { ...values, title: quoted(input.title) });
  const who = input.onlyThem
    ? t('pathway.share.onlyYou', 'Only you can move it to the next step: {link}', { link: input.link })
    : t('pathway.share.youToo', 'You are one of the people who can move it to the next step: {link}', { link: input.link });
  return `${lead} ${who}`;
}

function remindPeople(input: Extract<ShareInput, { kind: 'remindPeople' }>, tr: Translator): string | null {
  const { t, tn } = tr;
  const { community, membersOnly } = input;
  const title = membersOnly ? '' : quoted(input.title);
  let lead: string;
  const rest: (string | null)[] = [];
  switch (pathStage(input.stage, !!input.short)) {
    case 'discussion':
      lead = membersOnly
        ? t('pathway.share.remindMo.discussion', 'Add a cause to an issue in {community}.', { community })
        : t('pathway.share.remind.discussion', 'Add a cause to “{title}” in {community}.', { title, community });
      break;
    case 'proposals':
      lead = membersOnly
        ? t('pathway.share.remindMo.proposals', 'Add or back a solution for an issue in {community}.', { community })
        : t('pathway.share.remind.proposals', 'Add or back a solution for “{title}” in {community}.', { title, community });
      break;
    case 'vote':
      lead = membersOnly
        ? t('pathway.share.remindMo.vote', 'Vote on an issue in {community}.', { community })
        : t('pathway.share.remind.vote', 'Vote on “{title}” in {community}.', { title, community });
      rest.push(closeLine(input.close, tr));
      if (input.turnout) {
        rest.push(tn('pathway.share.voted', input.turnout.voted, {
          one: '{n} of {v} has voted so far.',
          other: '{n} of {v} have voted so far.',
        }, { v: input.turnout.of }));
      }
      break;
    default:
      return null;
  }
  return [lead, ...rest.filter((s): s is string => !!s), input.link].join(' ');
}

function askBackers(input: Extract<ShareInput, { kind: 'askBackers' }>, { t }: Translator): string {
  const lead = input.membersOnly
    ? t('pathway.share.askBackersMo', 'I added a solution to an issue in {community}. It needs one backer other than me to go on the ballot.', { community: input.community })
    : t('pathway.share.askBackers', 'I added a solution to “{title}” in {community}. It needs one backer other than me to go on the ballot.', { title: quoted(input.title), community: input.community });
  return `${lead} ${input.link}`;
}

/**
 * Sent by someone who seconded the problem, while it still needs seconds. Members are asked what
 * the step asks them, in the step's own word (a short issue's: that it matters); the count is what it still needs, never who did not.
 */
function askSeconders(input: Extract<ShareInput, { kind: 'askSeconders' }>, { tn }: Translator): string {
  const missing = Math.max(1, Math.round(input.missing));
  if (input.short) {
    const ask = input.membersOnly
      ? tn('council.p.share.askMattersMo', missing, {
        one: 'An issue in {community} needs {n} more member to say it matters before solutions can open. Does it matter to you?',
        other: 'An issue in {community} needs {n} more members to say it matters before solutions can open. Does it matter to you?',
      }, { community: input.community })
      : tn('council.p.share.askMatters', missing, {
        one: '“{title}” in {community} needs {n} more member to say it matters before solutions can open. Does it matter to you?',
        other: '“{title}” in {community} needs {n} more members to say it matters before solutions can open. Does it matter to you?',
      }, { title: quoted(input.title), community: input.community });
    return `${ask} ${input.link}`;
  }
  const lead = input.membersOnly
    ? tn('pathway.share.askSecondersMo', missing, {
      one: 'An issue in {community} needs {n} more member to second it before it can move on. Do you share this problem?',
      other: 'An issue in {community} needs {n} more members to second it before it can move on. Do you share this problem?',
    }, { community: input.community })
    : tn('pathway.share.askSeconders', missing, {
      one: '“{title}” in {community} needs {n} more member to second it before it can move on. Do you share this problem?',
      other: '“{title}” in {community} needs {n} more members to second it before it can move on. Do you share this problem?',
    }, { title: quoted(input.title), community: input.community });
  return `${lead} ${input.link}`;
}

function issue(input: Extract<ShareInput, { kind: 'issue' }>, { t }: Translator): string {
  const words = input.membersOnly
    ? t('council.d.issue.shareMo', 'There is an issue in {community} on Gloki. Members can read it here:', { community: input.community })
    : t('council.d.issue.share', '“{title}” is an issue in {community} on Gloki. Read it here:', { title: quoted(input.title), community: input.community });
  return `${words}\n${input.link}`;
}

/**
 * A finished vote. A members-only community's message says that a vote ended and how many voted,
 * and nothing of what it was about or what won.
 */
function result(input: Extract<ShareInput, { kind: 'result' }>, { t, tn }: Translator): string {
  const community = input.community || t('council.d.result.aCommunity', 'A community');
  // More ballots than people who could vote (an old open vote counts everyone's): "7 of 5" says nothing.
  const voted = input.of !== null && input.voted <= input.of
    ? tn('council.d.result.turnout', input.voted, {
      one: '{n} of {v} who could vote voted.',
      other: '{n} of {v} who could vote voted.',
    }, { v: input.of })
    : tn('council.d.result.people', input.voted, { one: '{n} person voted.', other: '{n} people voted.' });
  const turnout = input.counted
    ? `${voted} ${t('council.v.shareCounted', 'Ballots counted: {counted} of {cast}.', { counted: input.counted.n, cast: input.counted.of })}`
    : voted;
  const plainNote = t('council.d.result.note', 'Not audited, not binding.');
  let parts: string[];
  if (input.membersOnly) {
    parts = [
      t('council.d.result.finished', '{community} finished a vote on Gloki.', { community }),
      turnout,
      plainNote,
      t('council.d.result.membersRead', 'Members can read the result here:'),
    ];
  } else {
    parts = [t('council.d.result.votedOn', '{community} voted on “{title}”.', { community, title: quoted(input.title) })];
    if (input.outcome === 'winner') {
      if (input.winner.trim()) parts.push(t('council.d.result.winner', 'Most hearts: “{winner}”.', { winner: quoted(input.winner) }));
      parts.push(turnout, input.secret
        ? t('council.d.result.noteSecret', 'Secret vote, not audited, not binding.')
        : t('council.d.result.noteOpen', 'Open vote, not audited, not binding.'));
    } else {
      parts.push(t('council.d.result.noWinner', 'No solution won.'), turnout, plainNote);
    }
  }
  return `${parts.join(' ')}\n${input.link}`;
}

/**
 * The message to share, or null where the kind has none at this step (telling members about
 * Problem; reminding people outside Causes, Solutions and the Vote).
 */
export function shareMessage(input: ShareInput, tr: Translator): string | null {
  switch (input.kind) {
    case 'tellMembers':
      return tellMembers(input, tr);
    case 'remindMover':
      return remindMover(input, tr);
    case 'remindPeople':
      return remindPeople(input, tr);
    case 'issue':
      return issue(input, tr);
    case 'result':
      return result(input, tr);
    case 'askSeconders':
      return askSeconders(input, tr);
    default:
      return askBackers(input, tr);
  }
}

/** The lines every share sheet shows under the message; a members-only one adds where it goes. */
export function shareNotes(membersOnly: boolean, { t }: Translator): string[] {
  const notes = [t('pathway.share.noSending', 'Gloki sends no messages itself.')];
  if (membersOnly) notes.unshift(t('pathway.share.outside', 'This goes to WhatsApp, outside Gloki.'));
  return notes;
}
