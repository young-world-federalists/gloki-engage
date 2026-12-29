// The round in the demo layer (W3): the sample round in this browser's
// storage, no network. Implements `RoundApi` (src/services/pilot/types.ts).
// Writes keep the real layer's rules and refuse with its codes
// (`pilot/<code>: …`, real/round.ts), after a short wait as on a network.
import { voteNow } from '../../pathway/voteClock.ts';
import { cleanDraftText, creditProblem, draftProblem, mayAddDraft, parseSettings } from '../../pilot/rules.ts';
import type { Credit, CreditChoice, Draft, DraftText, Member, Membership, NewComment, NewRound, Round, RoundComment, RoundRef, RoundSettings, RoundSummary } from '../../pilot/types.ts';
import { COMMUNITY_NAME } from './content.ts';
import { PEOPLE, VIEWER } from './people.ts';
import {
  BALLOT_LINK, DEMO_RECORD, DEMO_ROUND, WRITE_MS, assertRound, draftsForScreens, draftsOfState, isCounted, isOpen, load,
  resetDemoRound, settingsOf, signerOf, toRoundTime, update, wait, type DemoState,
} from './state.ts';

const CREDIT_CHOICES: readonly CreditChoice[] = ['full', 'first', 'country', 'none'];

const refuse = (code: string, why: string): never => { throw new Error(`pilot/${code}: ${why}`); };

const REQUEST_LINK = 'https://example.org/?sample=let-me-in';

/** The demo has no joining: the link is shown, and leads to a reserved example page. */
export function requestLink(ref: RoundRef): string {
  assertRound(ref);
  return REQUEST_LINK;
}

/** The phase as the round's issue alone tells it (types.ts, `Round.phase`). */
function issuePhase(s: DemoState): Round['phase'] {
  if (s.phase === 'writing') return 'writing';
  if (isOpen(s)) return 'voting';
  return s.published === null ? 'counting' : 'result';
}

export async function readRound(ref: RoundRef): Promise<Round> {
  assertRound(ref);
  const s = load();
  const organizer = signerOf(VIEWER);
  return {
    ref: DEMO_ROUND,
    title: s.title,
    brief: s.brief,
    organizer: organizer.agent,
    organizerName: organizer.name,
    communityName: COMMUNITY_NAME,
    settings: settingsOf(s),
    phase: issuePhase(s),
    ballot: s.ballot ? BALLOT_LINK : null,
    record: s.published === null ? null : DEMO_RECORD,
  };
}

export async function listRounds(community: string): Promise<RoundSummary[]> {
  if (community && community !== DEMO_ROUND.community) return [];
  const s = load();
  return [{ ref: DEMO_ROUND, title: s.title, communityName: COMMUNITY_NAME, phase: issuePhase(s) }];
}

const RULES = ['decides', 'credits', 'minCosigners', 'maxDraftsPerPerson', 'textLimit'] as const;
const httpsOrNone = (link: string | undefined): boolean => !link || /^https:\/\/[^\s]+$/.test(link);

/** The settings as they will be read back; refused, as on the real layer, when those would be other rules than were given. */
function usable(settings: RoundSettings): RoundSettings {
  const read = parseSettings(settings);
  if (!read || RULES.some((rule) => read[rule] !== settings[rule]) || read.moments.length !== settings.moments.length
    || !settings.moments.every((m) => httpsOrNone(m.link)) || !httpsOrNone(settings.research.handover)) {
    return refuse('bad-settings', 'a rule, a date or a link of the round is not usable');
  }
  return read;
}

/**
 * The demo has one round. Creating one starts it again with the given question
 * and rules, on the sample people and drafts. (`/create-round` is a real-only
 * page, so no screen reaches this today.)
 */
export async function createRound(input: NewRound): Promise<RoundRef> {
  const settings = usable(input.settings);
  if (!input.title.trim()) refuse('no-title', 'the round needs a question');
  await wait(WRITE_MS);
  resetDemoRound();
  update((s) => {
    s.title = input.title.trim();
    s.brief = input.brief.trim();
    s.settings = toRoundTime(settings, s.start);
  });
  return DEMO_ROUND;
}

export async function saveRoundSettings(ref: RoundRef, settings: RoundSettings): Promise<void> {
  assertRound(ref);
  const next = usable(settings);
  await wait(WRITE_MS);
  update((s) => {
    if (s.ballot) refuse('voting-open', 'the rules are fixed once voting has opened');
    s.settings = toRoundTime(next, s.start);
  });
}

export async function membership(ref: RoundRef): Promise<Membership> {
  assertRound(ref);
  return 'member';
}

/** Nobody waits at the door of the demo: a request or an agent id is accepted, and nothing changes. */
export async function letIn(ref: RoundRef, agent: string): Promise<void> {
  assertRound(ref);
  const asked = agent.trim();
  if (asked !== REQUEST_LINK && !/^(https?:\/\/\S+[?&]letIn=)?0x(?!0{40})[0-9a-fA-F]{40}$/.test(asked)) {
    refuse('bad-agent', 'this is not a request for this community');
  }
  await wait(WRITE_MS);
}

/** A made-up key for the sample round's link, which opens the sample whatever is after its `#`. */
export async function makePersonalInvite(ref: RoundRef): Promise<string> {
  assertRound(ref);
  await wait(WRITE_MS);
  return 'demo'.padEnd(64, '0');
}

/** The viewer is a member already. */
export async function joinRound(ref: RoundRef): Promise<void> {
  assertRound(ref);
}

export async function listMembers(ref: RoundRef): Promise<Member[]> {
  assertRound(ref);
  return PEOPLE.map((p) => ({ ...signerOf(p.key), hasPaper: true }));
}

export async function listDrafts(ref: RoundRef): Promise<Draft[]> {
  assertRound(ref);
  const now = voteNow();
  return draftsForScreens(load(now), now);
}

// ─── Writing ────────────────────────────────────────────────────────────────

/** Writing, co-signing and talking end at `joinBy`, or earlier with the round's ballot. */
function assertWriting(s: DemoState, now: number): void {
  if (s.ballot || now >= Date.parse(settingsOf(s).joinBy)) refuse('writing-closed', 'the writing time is over');
}

function assertText(s: DemoState, text: DraftText): void {
  const problem = draftProblem(text, s.settings);
  if (problem) refuse(problem === 'too-long' ? 'text-too-long' : problem, 'the draft cannot be saved like this');
}

/** The newest version named by an id; an older one can be neither revised nor co-signed. */
function currentDraft(s: DemoState, draftId: number): Draft {
  const drafts = draftsOfState(s);
  const draft = drafts.find((d) => d.id === draftId) ?? refuse('no-such-draft', `no draft ${draftId}`);
  if (drafts.some((d) => d.replaces === draftId)) refuse('draft-revised', 'there is a newer version of this draft');
  return draft;
}

function store(s: DemoState, now: number, text: DraftText, replaces: number | null): number {
  const id = Math.max(0, ...s.proposals.map((p) => p.id)) + 1;
  s.proposals.push({ id, author: VIEWER, ...cleanDraftText(text), at: now - s.start, replaces, cosigners: [] });
  return id;
}

export async function addDraft(ref: RoundRef, text: DraftText): Promise<number> {
  assertRound(ref);
  await wait(WRITE_MS);
  return update((s, now) => {
    assertWriting(s, now);
    assertText(s, text);
    if (!mayAddDraft(draftsOfState(s), VIEWER, s.settings)) refuse('too-many-drafts', `at most ${s.settings.maxDraftsPerPerson} each`);
    return store(s, now, text, null);
  });
}

export async function reviseDraft(ref: RoundRef, draftId: number, text: DraftText): Promise<number> {
  assertRound(ref);
  await wait(WRITE_MS);
  return update((s, now) => {
    assertWriting(s, now);
    if (currentDraft(s, draftId).author !== VIEWER) refuse('not-your-draft', 'only its author can revise a draft');
    assertText(s, text);
    return store(s, now, text, draftId);
  });
}

export async function cosign(ref: RoundRef, draftId: number): Promise<void> {
  assertRound(ref);
  await wait(WRITE_MS);
  update((s, now) => {
    assertWriting(s, now);
    if (currentDraft(s, draftId).author === VIEWER) refuse('own-draft', 'a draft needs somebody else’s name');
    const stored = s.proposals.find((p) => p.id === draftId);
    if (stored && !stored.cosigners.includes(VIEWER)) stored.cosigners.push(VIEWER);
  });
}

export async function withdrawCosign(ref: RoundRef, draftId: number): Promise<void> {
  assertRound(ref);
  await wait(WRITE_MS);
  update((s, now) => {
    assertWriting(s, now);
    const stored = s.proposals.find((p) => p.id === draftId) ?? refuse('no-such-draft', `no draft ${draftId}`);
    stored.cosigners = stored.cosigners.filter((key) => key !== VIEWER);
  });
}

// ─── Discussion ─────────────────────────────────────────────────────────────

/** What has been said by now. A viewer's own comment always shows, also after a jump back in time. */
export async function listComments(ref: RoundRef): Promise<RoundComment[]> {
  assertRound(ref);
  const now = voteNow();
  const s = load(now);
  return s.comments
    .filter((c) => c.author === VIEWER || s.start + c.at <= now)
    .map((c) => {
      const author = signerOf(c.author);
      return {
        id: c.id, author: author.agent, authorName: author.name, country: author.country, text: c.text,
        at: Math.min(s.start + c.at, now), parentId: c.parentId, about: c.about,
      };
    })
    .sort((a, b) => a.at - b.at || a.id - b.id);
}

export async function addComment(ref: RoundRef, comment: NewComment): Promise<number> {
  assertRound(ref);
  const text = comment.text.trim();
  if (!text) refuse('empty-comment', 'the comment is empty');
  await wait(WRITE_MS);
  return update((s, now) => {
    assertWriting(s, now);
    if (comment.parentId && !s.comments.some((c) => c.id === comment.parentId)) refuse('no-such-comment', `no comment ${comment.parentId}`);
    const id = Math.max(0, ...s.comments.map((c) => c.id)) + 1;
    s.comments.push({ id, author: VIEWER, text, at: now - s.start, parentId: comment.parentId ?? 0, about: comment.about ?? null });
    return id;
  });
}

// ─── Credit ─────────────────────────────────────────────────────────────────

/** Open from the close of voting until the record is published: that one keeps the choices made before it. */
export async function setCredit(ref: RoundRef, choice: CreditChoice): Promise<void> {
  assertRound(ref);
  if (!CREDIT_CHOICES.includes(choice)) refuse('bad-credit', 'this is not one of the choices');
  await wait(WRITE_MS);
  update((s) => {
    const problem = creditProblem(issuePhase(s), s.published !== null);
    if (problem) refuse(problem, 'names are chosen from the close of voting until the record is published');
    s.credit = choice;
  });
}

/** The sample members choose after the count; the viewer's own choice is there as soon as it is made. */
export async function listCredits(ref: RoundRef): Promise<Credit[]> {
  assertRound(ref);
  const s = load();
  return creditsOf(s).map(({ key, choice }) => ({ agent: signerOf(key).agent, choice }));
}

export function creditsOf(s: DemoState): { key: string; choice: CreditChoice }[] {
  return PEOPLE.flatMap((p) => {
    const choice = p.key === VIEWER ? s.credit : isCounted(s) ? p.credit : null;
    return choice ? [{ key: p.key, choice }] : [];
  });
}

