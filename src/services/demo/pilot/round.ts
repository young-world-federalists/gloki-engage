// The round in the demo layer (W3): browser storage, seeded personas, no
// network. Implements `RoundApi` (src/services/pilot/types.ts).
import type { Credit, CreditChoice, Draft, DraftText, Member, Membership, NewComment, NewRound, Round, RoundComment, RoundRef, RoundSettings, RoundSummary } from '../../pilot/types';
import { notBuilt } from '../../pilot/notBuilt';

/** The demo has no joining: the link is shown, and leads nowhere. */
export function requestLink(ref: RoundRef): string {
  return notBuilt('requestLink', ref);
}

export async function readRound(ref: RoundRef): Promise<Round> {
  return notBuilt('readRound', ref);
}

export async function listRounds(community: string): Promise<RoundSummary[]> {
  return notBuilt('listRounds', community);
}

export async function createRound(input: NewRound): Promise<RoundRef> {
  return notBuilt('createRound', input);
}

export async function saveRoundSettings(ref: RoundRef, settings: RoundSettings): Promise<void> {
  return notBuilt('saveRoundSettings', ref, settings);
}

export async function membership(ref: RoundRef): Promise<Membership> {
  return notBuilt('membership', ref);
}

export async function letIn(ref: RoundRef, agent: string): Promise<void> {
  return notBuilt('letIn', ref, agent);
}

export async function joinRound(ref: RoundRef): Promise<void> {
  return notBuilt('joinRound', ref);
}

export async function listMembers(ref: RoundRef): Promise<Member[]> {
  return notBuilt('listMembers', ref);
}

export async function listDrafts(ref: RoundRef): Promise<Draft[]> {
  return notBuilt('listDrafts', ref);
}

export async function addDraft(ref: RoundRef, text: DraftText): Promise<number> {
  return notBuilt('addDraft', ref, text);
}

export async function reviseDraft(ref: RoundRef, draftId: number, text: DraftText): Promise<number> {
  return notBuilt('reviseDraft', ref, draftId, text);
}

export async function cosign(ref: RoundRef, draftId: number): Promise<void> {
  return notBuilt('cosign', ref, draftId);
}

export async function withdrawCosign(ref: RoundRef, draftId: number): Promise<void> {
  return notBuilt('withdrawCosign', ref, draftId);
}

export async function listComments(ref: RoundRef): Promise<RoundComment[]> {
  return notBuilt('listComments', ref);
}

export async function addComment(ref: RoundRef, comment: NewComment): Promise<number> {
  return notBuilt('addComment', ref, comment);
}

export async function setCredit(ref: RoundRef, choice: CreditChoice): Promise<void> {
  return notBuilt('setCredit', ref, choice);
}

export async function listCredits(ref: RoundRef): Promise<Credit[]> {
  return notBuilt('listCredits', ref);
}
