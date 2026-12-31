// The research part, on the device only (W6; docs/PILOT.md, decisions 11 to 13).
// Nothing here reaches a network, and an organizer cannot see who agreed to
// what: the choices are kept in this browser and nowhere else. Research is
// separate from taking part; without consent nothing is kept beyond the ballot
// order, which the ballot screens need anyway. The logic is researchCore.ts;
// this file gives it the browser. Storage keys carry the data layer and the
// signed-in person, so the demo and the real app, and two people on one device,
// never mix.
import { isDemoDataMode } from '../dataMode';
import { currentAgent } from '../ibc';
import { voteNow } from '../pathway/voteClock';
import { consentIsApproved, consentText, formLink, type FormLink } from './consentText';
import { recordAsText, researchDevice, type RecordRefusal, type RecordRequest, type Store } from './researchCore';
import type {
  BallotOrder, BallotReceipt, ResearchConsent, ResearchRecord, Round, RoundRef, SurveyAnswers, SurveyItem, TimingEvent,
} from './types';

export { parseRecordText, recordAsText, recordLines, showCode } from './researchCore';
export type { ParsedRecord, Phrase, RecordLine, RecordRefusal, RecordValue } from './researchCore';
export { SCALES, surveyIsDraft } from './survey';

/** The browser's storage; a page that may not use it keeps things until it is closed. */
function browserStore(open: () => Storage): Store {
  const memory = new Map<string, string>();
  return {
    get(key) {
      if (memory.has(key)) return memory.get(key)!;
      try { return open().getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { open().setItem(key, value); memory.delete(key); } catch { memory.set(key, value); }
    },
    remove(key) {
      memory.delete(key);
      try { open().removeItem(key); } catch { /* nothing was kept there */ }
    },
  };
}

const device = researchDevice({
  local: browserStore(() => localStorage),
  session: browserStore(() => sessionStorage),
  demo: isDemoDataMode,
  person: () => (isDemoDataMode() ? 'demo' : currentAgent() ?? 'nobody'),
  now: () => Date.now(),
  voteNow,
  random: (count) => crypto.getRandomValues(new Uint8Array(count)),
  approved: consentIsApproved,
});

/**
 * Whether the research part is offered for a round. The demo always shows it.
 * The real layer shows it only when the round names a consent text that this
 * build carries and that is marked approved. Empty, a draft or a version this
 * build does not know keeps it off.
 */
export function researchEnabled(round: Pick<Round, 'settings'>): boolean {
  return isDemoDataMode() || consentIsApproved(round.settings.research.consentVersion);
}

/** The consent version a round asks for (the draft in the demo). */
export function consentVersionOf(round: Pick<Round, 'settings'>): string {
  return consentText(round.settings.research.consentVersion).version;
}

/** The survey a round asks. The consent text names it, not the round's settings: an organizer cannot swap the questions. */
export function surveyVersionOf(round: Pick<Round, 'settings'>): string {
  return consentText(round.settings.research.consentVersion).surveyVersion;
}

/**
 * The researchers' own form with this record filled in where the form takes
 * it, or null when the build names none. The address comes from the consent
 * text's configuration, never from the round's settings.
 */
export function researchForm(round: Pick<Round, 'settings'>, record: ResearchRecord): FormLink | null {
  return formLink(consentText(round.settings.research.consentVersion).form, recordAsText(record));
}

/**
 * A person's choices for a round; all false until they decide. When `version`
 * is not `consentVersionOf(round)` the text has changed: ask again.
 */
export function getConsent(ref: RoundRef): ResearchConsent {
  return device.getConsent(ref);
}

/**
 * Saves the person's choices. Withdrawing a choice deletes what was kept for
 * it. False when nothing was saved: research is off, or the record was already
 * handed over.
 */
export function setConsent(ref: RoundRef, consent: ResearchConsent): boolean {
  return device.setConsent(ref, consent);
}

/**
 * The order of the two ballots for this person and round: drawn once, then
 * kept. Call it only where the ballots are shown: a record holds this order as
 * the one the person saw.
 */
export function ballotOrder(ref: RoundRef): BallotOrder {
  return device.ballotOrder(ref);
}

/** The ballot screens report what happens; without consent to share ballots this keeps nothing. */
export function noteTiming(ref: RoundRef, event: TimingEvent): void {
  device.noteTiming(ref, event);
}

/**
 * Adds survey answers to those kept on the device; an empty string clears one.
 * Without consent to share them they stay here and go nowhere. False when
 * nothing was saved (see setConsent; in the real layer the person must have
 * answered the consent page, whichever way).
 */
export function saveSurveyAnswers(ref: RoundRef, answers: SurveyAnswers): boolean {
  return device.saveSurveyAnswers(ref, answers);
}

/** Says that the person saved or skipped one part of the survey. The record waits for the part after the result. */
export function closeSurvey(ref: RoundRef, moment: SurveyItem['moment']): boolean {
  return device.closeSurvey(ref, moment);
}

/** Whether they did. */
export function surveyClosed(ref: RoundRef, moment: SurveyItem['moment']): boolean {
  return device.surveyClosed(ref, moment);
}

/** The answers kept so far. */
export function surveyAnswers(ref: RoundRef): SurveyAnswers {
  return device.surveyAnswers(ref);
}

function request(round: Round, receipts: BallotReceipt[], lang: string, counted: boolean): RecordRequest {
  return {
    round: round.ref.round,
    ref: round.ref,
    enabled: researchEnabled(round),
    counted,
    voteCloses: round.settings.voteCloses,
    consentVersion: consentVersionOf(round),
    surveyVersion: surveyVersionOf(round),
    receipts,
    lang,
  };
}

/**
 * The record this person would hand over, exactly: null without any consent.
 * `counted` must be true (the result is known), and the questions after the
 * result answered or skipped, because handing over fixes the answers. In the
 * real layer the device's clock must be past the close as well.
 * After `markHandedOver` it answers the record that was handed over.
 */
export function buildRecord(round: Round, receipts: BallotReceipt[], lang: string, counted: boolean): ResearchRecord | null {
  return device.buildRecord(request(round, receipts, lang, counted));
}

/** Why `buildRecord` answers null, or null when it would give a record. */
export function recordRefusal(round: Round, counted: boolean): RecordRefusal | null {
  return device.recordRefusal(request(round, [], '', counted));
}

/** The person says they handed the record over: from now on choices and answers are fixed. */
export function markHandedOver(ref: RoundRef, record: ResearchRecord): void {
  device.markHandedOver(ref, record);
}

/** The record this person handed over, or null. Its code is what they need to withdraw it. */
export function handedOver(ref: RoundRef): ResearchRecord | null {
  return device.handedOver(ref);
}

/**
 * Deletes everything the research part kept for a round on this device, the
 * code included. A record already handed over is not taken back by this: show
 * the code before calling it.
 */
export function forgetResearch(ref: RoundRef): void {
  device.forgetResearch(ref);
}
