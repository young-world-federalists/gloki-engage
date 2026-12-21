// The research part, on the device only (W6; docs/PILOT.md, decisions 11 to 13).
// Nothing here reaches a network. Research is opt-in and separate from taking
// part; without consent nothing is kept beyond the ballot order (which the
// ballot screens need anyway). Storage keys carry the data layer, so the demo
// and the real app never mix.
import { isDemoDataMode } from '../dataMode';
import { DRAFT_CONSENT_VERSION } from './consentText';
import { notBuilt } from './notBuilt';
import type {
  BallotOrder, BallotReceipt, ResearchConsent, ResearchRecord, Round, RoundRef, SurveyAnswers, TimingEvent,
} from './types';

/**
 * Whether the research part is offered for a round. The demo always shows it.
 * The real layer shows it only when the round names an approved consent
 * version: empty, or a version starting with `draft`, keeps it off.
 */
export function researchEnabled(round: Pick<Round, 'settings'>): boolean {
  if (isDemoDataMode()) return true;
  const version = round.settings.research.consentVersion;
  return !!version && !version.startsWith('draft');
}

/** The consent version a round asks for (the draft in the demo). */
export function consentVersionOf(round: Pick<Round, 'settings'>): string {
  return round.settings.research.consentVersion || DRAFT_CONSENT_VERSION;
}

/** A person's choices for a round; all false until they decide. */
export function getConsent(ref: RoundRef): ResearchConsent {
  void ref;
  return { version: '', ballots: false, survey: false, interview: false, decidedAt: null };
}

/** Saves the person's choices. Withdrawing a choice deletes what was kept for it. */
export function setConsent(ref: RoundRef, consent: ResearchConsent): void {
  notBuilt('setConsent', ref, consent);
}

/** The order of the two ballots for this person and round: drawn once, then kept. */
export function ballotOrder(ref: RoundRef): BallotOrder {
  void ref;
  return 'approval-first';
}

/** The ballot screens report what happens; without consent to share ballots this keeps nothing. */
export function noteTiming(ref: RoundRef, event: TimingEvent): void {
  void ref; void event;
}

/** Keeps survey answers on the device. Without consent to share them they stay here and go nowhere. */
export function saveSurveyAnswers(ref: RoundRef, answers: SurveyAnswers): void {
  notBuilt('saveSurveyAnswers', ref, answers);
}

/** The answers kept so far. */
export function surveyAnswers(ref: RoundRef): SurveyAnswers {
  void ref;
  return {};
}

/**
 * The record this person would hand over, exactly: null without any consent.
 * `closed` must be true (the vote has closed); a record is never built before.
 */
export function buildRecord(round: Round, receipts: BallotReceipt[], lang: string, closed: boolean): ResearchRecord | null {
  void round; void receipts; void lang; void closed;
  return null;
}

/** The record as the text a person pastes into the researchers' own tool. */
export function recordAsText(record: ResearchRecord): string {
  return notBuilt('recordAsText', record);
}

/** Deletes everything the research part kept for a round on this device. */
export function forgetResearch(ref: RoundRef): void {
  notBuilt('forgetResearch', ref);
}
