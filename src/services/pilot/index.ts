// The pilot round's one door for screens (docs/PILOT.md). Components import
// from here and nowhere deeper: each call follows the page's data layer
// (services/dataMode.ts), the real network or the demo layer, as every other
// service does. The device-only modules (research, survey, consent text) and
// the pure ones (rules, invite, moments, paths) are the same in both layers.
//
// Shared file: packages add no function here. A new call is asked of the chair.
import { isDemoDataMode } from '../dataMode';
import * as realRound from './real/round';
import * as realTwoBallots from './real/twoBallots';
import * as realRecord from './real/record';
import * as demo from '../demo/pilot';
import * as demoPaper from '../demo/pilot/paper';
import type { BallotKind, PaperApi, PasteCode, PublicRecord, RecordApi, RoundApi, RoundRef, TwoBallotChoices, TwoBallotsApi } from './types';

export type * from './types';
export * as rules from './rules';
export * as invite from './invite';
export * as moments from './moments';
export * as paths from './paths';
export * as research from './research';
export { surveyItems, SURVEY_VERSION } from './survey';
export { consentText } from './consentText';
export { newRoundSettings } from './newRound';
export { boxKeepers } from './boxKeepers';
/** How long a link for one person lets its person in, in days. */
export { INVITATION_HOURS as PERSONAL_INVITE_HOURS } from '../contracts/glokiEngageCommunity';
export { inAppBrowser } from './inAppBrowser';
export type { ConsentText } from './consentText';

const REAL: { round: RoundApi; twoBallots: TwoBallotsApi; record: RecordApi } = {
  round: realRound,
  twoBallots: realTwoBallots,
  record: realRecord,
};
const DEMO: typeof REAL = { round: demo.round, twoBallots: demo.twoBallots, record: demo.record };

const paper = (): PaperApi => (isDemoDataMode() ? demoPaper : realRound);

const layer = () => (isDemoDataMode() ? DEMO : REAL);

// ─── Round (real/round.ts · demo/pilot/round.ts) ────────────────────────────
export const readRound: RoundApi['readRound'] = (ref) => layer().round.readRound(ref);
export const listRounds: RoundApi['listRounds'] = (community) => layer().round.listRounds(community);
export const createRound: RoundApi['createRound'] = (input) => layer().round.createRound(input);
export const saveRoundSettings: RoundApi['saveRoundSettings'] = (ref, settings) => layer().round.saveRoundSettings(ref, settings);
export const membership: RoundApi['membership'] = (ref) => layer().round.membership(ref);
export const requestLink: RoundApi['requestLink'] = (ref) => layer().round.requestLink(ref);
export const letIn: RoundApi['letIn'] = (ref, agent) => layer().round.letIn(ref, agent);
export const makePersonalInvite: RoundApi['makePersonalInvite'] = (ref) => layer().round.makePersonalInvite(ref);
export const joinRound: RoundApi['joinRound'] = (ref, key) => layer().round.joinRound(ref, key);
export const listMembers: RoundApi['listMembers'] = (ref) => layer().round.listMembers(ref);
export const paperPlace: PaperApi['paperPlace'] = (ref) => paper().paperPlace(ref);
export const takePaperHere: PaperApi['takePaperHere'] = (ref) => paper().takePaperHere(ref);
export const listDrafts: RoundApi['listDrafts'] = (ref) => layer().round.listDrafts(ref);
export const addDraft: RoundApi['addDraft'] = (ref, text) => layer().round.addDraft(ref, text);
export const reviseDraft: RoundApi['reviseDraft'] = (ref, draftId, text) => layer().round.reviseDraft(ref, draftId, text);
export const cosign: RoundApi['cosign'] = (ref, draftId) => layer().round.cosign(ref, draftId);
export const withdrawCosign: RoundApi['withdrawCosign'] = (ref, draftId) => layer().round.withdrawCosign(ref, draftId);
export const listComments: RoundApi['listComments'] = (ref) => layer().round.listComments(ref);
export const addComment: RoundApi['addComment'] = (ref, comment) => layer().round.addComment(ref, comment);
export const setCredit: RoundApi['setCredit'] = (ref, choice) => layer().round.setCredit(ref, choice);
export const listCredits: RoundApi['listCredits'] = (ref) => layer().round.listCredits(ref);

// ─── The two ballots (real/twoBallots.ts · demo/pilot/twoBallots.ts) ────────
export const setUpTwoBallots: TwoBallotsApi['setUpTwoBallots'] = (ref, setup) => layer().twoBallots.setUpTwoBallots(ref, setup);
export const readTwoBallots: TwoBallotsApi['readTwoBallots'] = (ref) => layer().twoBallots.readTwoBallots(ref);
export const checkBoxes: TwoBallotsApi['checkBoxes'] = (ref) => layer().twoBallots.checkBoxes(ref);
export const sendBallots: TwoBallotsApi['sendBallots'] = (ref, choices, onProgress, options) =>
  layer().twoBallots.sendBallots(ref, choices, onProgress, options);
export const myReceipts: TwoBallotsApi['myReceipts'] = (ref) => layer().twoBallots.myReceipts(ref);
export const openBallots: TwoBallotsApi['openBallots'] = (ref) => layer().twoBallots.openBallots(ref);
export const readResult: TwoBallotsApi['readResult'] = (ref) => layer().twoBallots.readResult(ref);
export const recount: TwoBallotsApi['recount'] = (ref) => layer().twoBallots.recount(ref);
/**
 * The ballots this device made that no box has taken yet, as choices. A made
 * ballot is final: after a reload the ballot screen offers "Send again" with
 * exactly these. Asks nobody, also before the vote was read.
 */
export const unsentChoices = (ref: RoundRef): Partial<TwoBallotChoices> =>
  (isDemoDataMode() ? demo.twoBallots : realTwoBallots).unsentChoices(ref);
/**
 * The one box page a paste-in code is for (the box that passes the ballot on
 * and cannot read it); null when any box's page will do, and in the demo layer.
 */
export const pastePage = (ref: RoundRef, kind: BallotKind): string | null =>
  isDemoDataMode() ? null : realTwoBallots.pastePage(ref, kind);
/**
 * The sealed code of a ballot this device made that is not on the ledger as
 * last read, with the box page it is for. Asks nobody, so the ballot screen
 * has it after a reload too.
 */
export const pasteCode = (ref: RoundRef, kind: BallotKind): PasteCode | null =>
  (isDemoDataMode() ? demo.twoBallots : realTwoBallots).pasteCode(ref, kind);
/**
 * Whether a published record is about the ballot this device first saw for the
 * round; null when it never saw one. On `false` do not show the record as this
 * round's result. Asks nobody: read the record first (`readPublicRecord`).
 */
export const recordMatchesBallot = (ref: RoundRef, record: Pick<PublicRecord, 'ballot'>): boolean | null =>
  (isDemoDataMode() ? demo.twoBallots : realTwoBallots).recordMatchesBallot(ref, record);

// ─── The published record (real/record.ts · demo/pilot/record.ts) ───────────
export const publishRecord: RecordApi['publishRecord'] = (ref) => layer().record.publishRecord(ref);
export const readPublicRecord: RecordApi['readPublicRecord'] = (ref) => layer().record.readPublicRecord(ref);
export const readPublicResult: RecordApi['readPublicResult'] = (ref) => layer().record.readPublicResult(ref);
