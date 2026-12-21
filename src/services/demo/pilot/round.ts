// The round in the demo layer (W3): the sample round in this browser's
// storage, no network. Implements `RoundApi` (src/services/pilot/types.ts).
// Writes keep the real layer's rules and refuse with `pilot/<code>: …`.
import { draftProblem, joinDraftText, mayAddDraft, parseSettings } from '../../pilot/rules.ts';
import type { Credit, CreditChoice, Draft, DraftText, Member, Membership, NewComment, NewRound, Round, RoundComment, RoundRef, RoundSettings, RoundSummary } from '../../pilot/types.ts';
import { COMMUNITY_NAME } from './content.ts';
import { PEOPLE, VIEWER } from './people.ts';
import {
  BALLOT_LINK, DEMO_RECORD, DEMO_ROUND, assertRound, draftsForScreens, draftsOfState, isOpen, load, resetDemoRound,
  settingsOf, signerOf, toRoundTime, update, type DemoState,
} from './state.ts';

const COMMENT_LIMIT = 2000;

const refuse = (code: string, why: string): never => { throw new Error(`pilot/${code}: ${why}`); };

/** The demo has no joining: the link is shown, and leads to a reserved example page. */
export function requestLink(ref: RoundRef): string {
  assertRound(ref);
  return 'https://example.org/?sample=let-me-in';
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

/**
 * The demo has one round. Creating one starts it again with the given question
 * and rules, on the sample people and drafts. (`/create-round` is a real-only
 * page, so no screen reaches this today.)
 */
export async function createRound(input: NewRound): Promise<RoundRef> {
  const settings = parseSettings(input.settings) ?? refuse('not-a-round', 'these settings are not a round’s');
  resetDemoRound();
  update((s) => {
    s.title = input.title.trim() || s.title;
    s.brief = input.brief.trim() || s.brief;
    s.settings = toRoundTime(settings, s.start);
  });
  return DEMO_ROUND;
}

export async function saveRoundSettings(ref: RoundRef, settings: RoundSettings): Promise<void> {
  assertRound(ref);
  const next = parseSettings(settings) ?? refuse('not-a-round', 'these settings are not a round’s');
  update((s) => {
    if (s.ballot) refuse('voting-open', 'the rules are fixed once voting has opened');
    s.settings = toRoundTime(next, s.start);
  });
}

export async function membership(ref: RoundRef): Promise<Membership> {
  assertRound(ref);
  return 'member';
}

/** Nobody waits at the door of the demo: accepted, and nothing changes. */
export async function letIn(ref: RoundRef, agent: string): Promise<void> {
  assertRound(ref);
  void agent;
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
  const now = Date.now();
  return draftsForScreens(load(now), now);
}

// ─── Writing ────────────────────────────────────────────────────────────────

function assertWriting(s: DemoState, now: number): void {
  if (s.phase !== 'writing' || now >= Date.parse(settingsOf(s).joinBy)) refuse('writing-closed', 'the writing time is over');
}

function assertText(s: DemoState, text: DraftText): void {
  const problem = draftProblem(text, s.settings);
  if (problem === 'too-long' || problem === 'title-too-long') refuse('text-too-long', `${joinDraftText(text).length} characters`);
  if (problem) refuse('text-missing', 'a draft needs a title and a text');
}

/** The newest version named by an id; an older one can be neither revised nor co-signed. */
function currentDraft(s: DemoState, draftId: number): Draft {
  const drafts = draftsOfState(s);
  const draft = drafts.find((d) => d.id === draftId) ?? refuse('unknown-draft', `no draft ${draftId}`);
  if (drafts.some((d) => d.replaces === draftId)) refuse('not-current', 'there is a newer version of this draft');
  return draft;
}

function store(s: DemoState, now: number, text: DraftText, replaces: number | null): number {
  const id = Math.max(0, ...s.proposals.map((p) => p.id)) + 1;
  s.proposals.push({ id, author: VIEWER, title: text.title.replace(/\s+/g, ' ').trim(), body: text.body.replace(/\r\n?/g, '\n').trim(), at: now - s.start, replaces, cosigners: [] });
  return id;
}

export async function addDraft(ref: RoundRef, text: DraftText): Promise<number> {
  assertRound(ref);
  return update((s, now) => {
    assertWriting(s, now);
    assertText(s, text);
    if (!mayAddDraft(draftsOfState(s), VIEWER, s.settings)) refuse('too-many-drafts', `at most ${s.settings.maxDraftsPerPerson} each`);
    return store(s, now, text, null);
  });
}

export async function reviseDraft(ref: RoundRef, draftId: number, text: DraftText): Promise<number> {
  assertRound(ref);
  return update((s, now) => {
    assertWriting(s, now);
    if (currentDraft(s, draftId).author !== VIEWER) refuse('not-your-draft', 'only its author can revise a draft');
    assertText(s, text);
    return store(s, now, text, draftId);
  });
}

export async function cosign(ref: RoundRef, draftId: number): Promise<void> {
  assertRound(ref);
  update((s, now) => {
    assertWriting(s, now);
    if (currentDraft(s, draftId).author === VIEWER) refuse('own-draft', 'a draft needs somebody else’s name');
    const stored = s.proposals.find((p) => p.id === draftId);
    if (stored && !stored.cosigners.includes(VIEWER)) stored.cosigners.push(VIEWER);
  });
}

export async function withdrawCosign(ref: RoundRef, draftId: number): Promise<void> {
  assertRound(ref);
  update((s, now) => {
    assertWriting(s, now);
    const stored = s.proposals.find((p) => p.id === draftId) ?? refuse('unknown-draft', `no draft ${draftId}`);
    stored.cosigners = stored.cosigners.filter((key) => key !== VIEWER);
  });
}

// ─── Discussion ─────────────────────────────────────────────────────────────

/** What has been said by now. A viewer's own comment always shows, also after a jump back in time. */
export async function listComments(ref: RoundRef): Promise<RoundComment[]> {
  assertRound(ref);
  const now = Date.now();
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
  return update((s, now) => {
    const text = comment.text.trim();
    if (!text) refuse('text-missing', 'the comment is empty');
    if (text.length > COMMENT_LIMIT) refuse('text-too-long', `${text.length} characters`);
    const id = Math.max(0, ...s.comments.map((c) => c.id)) + 1;
    s.comments.push({ id, author: VIEWER, text, at: now - s.start, parentId: comment.parentId ?? 0, about: comment.about ?? null });
    return id;
  });
}

// ─── Credit ─────────────────────────────────────────────────────────────────

export async function setCredit(ref: RoundRef, choice: CreditChoice): Promise<void> {
  assertRound(ref);
  update((s) => { s.credit = choice; });
}

/** The sample members choose after the count; the viewer's own choice is there as soon as it is made. */
export async function listCredits(ref: RoundRef): Promise<Credit[]> {
  assertRound(ref);
  const s = load();
  return creditsOf(s).map(({ key, choice }) => ({ agent: signerOf(key).agent, choice }));
}

export function creditsOf(s: DemoState): { key: string; choice: CreditChoice }[] {
  return PEOPLE.flatMap((p) => {
    const choice = p.key === VIEWER ? s.credit : s.phase === 'result' ? p.credit : null;
    return choice ? [{ key: p.key, choice }] : [];
  });
}

