import type { TFunction } from '../../../i18n';

// The pilot services refuse with `pilot/<code>: …` (src/services/pilot/real/round.ts
// and the demo layer). A participant reads the sentence here, never the code.
const SENTENCES: Record<string, [key: string, english: string]> = {
  'signed-out': ['pilot.shared.error.signed-out', 'You are signed out. Sign in again, then come back to this page.'],
  'not-a-member': ['pilot.shared.error.not-a-member', 'Only members of this community can do this. Open your invitation link to ask to join.'],
  'not-let-in': ['pilot.shared.error.not-let-in', 'A member has to let you in first. Send your request link to the person who invited you, then try again.'],
  'not-a-round': ['pilot.shared.error.not-a-round', 'This link does not lead to a round. Ask the person who sent it for the right link.'],
  'not-organizer': ['pilot.shared.error.not-organizer', 'Only the organizer of this round can do this. Ask them if something needs to change.'],
  'open-community': ['pilot.shared.error.open-community', 'A round needs a community that is for members only. Choose or create one, then start the round there.'],
  'bad-settings': ['pilot.shared.error.bad-settings', 'A date or a rule of this round does not work. Check that voting closes after writing does, and that links start with https://.'],
  'voting-open': ['pilot.shared.error.voting-open', 'Voting has opened, so this can no longer be changed.'],
  'other-vote-open': ['pilot.shared.error.other-vote-open', 'Another secret vote is open in this community and goes by your present ballot paper. You can take one on this device once that vote has closed.'],
  'voting-not-closed': ['pilot.shared.error.voting-not-closed', 'Voting has not closed yet. You can do this as soon as it has.'],
  'writing-closed': ['pilot.shared.error.writing-closed', 'The time for writing is over. You can still read every draft.'],
  'too-many-drafts': ['pilot.shared.error.too-many-drafts', 'You already have as many drafts as this round allows. You can revise one of them instead.'],
  'no-title': ['pilot.shared.error.no-title', 'Add a title, then try again.'],
  'title-too-long': ['pilot.shared.error.title-too-long', 'The title is too long. Shorten it, then try again.'],
  'no-body': ['pilot.shared.error.no-body', 'Write the text of your draft, then try again.'],
  'text-too-long': ['pilot.shared.error.text-too-long', 'The text is too long. Shorten it, then try again.'],
  'text-missing': ['pilot.shared.error.text-missing', 'Something is still empty. Fill it in, then try again.'],
  'own-draft': ['pilot.shared.error.own-draft', 'You cannot co-sign your own draft. Ask another member to co-sign it.'],
  'not-your-draft': ['pilot.shared.error.not-your-draft', 'Only the person who wrote this draft can revise it. You can suggest a change in the discussion.'],
  'draft-revised': ['pilot.shared.error.draft-revised', 'There is a newer version of this draft. Go back to the list and open the new one.'],
  'no-such-draft': ['pilot.shared.error.no-such-draft', 'This draft cannot be found. Go back to the list and choose it again.'],
  'empty-comment': ['pilot.shared.error.empty-comment', 'Write something first, then send it.'],
  'no-such-comment': ['pilot.shared.error.no-such-comment', 'The comment you are answering cannot be found. Load the page again, then try once more.'],
  'bad-credit': ['pilot.shared.error.bad-credit', 'Choose one of the ways to be named, then save again.'],
  'already-published': ['pilot.shared.error.already-published', 'The result is published with the choices made before it, so this can no longer be changed.'],
  'bad-agent': ['pilot.shared.error.bad-agent', 'This is not a request to join this community. Ask the person to send their request link again.'],
  'no-profile': ['pilot.shared.error.no-profile', 'Give your name and your country first, then try again.'],
  'older-version': ['pilot.shared.error.older-version', 'This community was made with an earlier version of the app and cannot take new members. Please tell the organizer.'],
  'unreachable': ['pilot.shared.error.unreachable', 'The community’s server does not answer. Check your connection and try again in a few minutes.'],
  'clock': ['pilot.shared.error.clock', 'The date or time on this device seems to be wrong, so the server did not accept this. Set the date and time to automatic in the settings of your device, then try again.'],
  'no-answer': ['pilot.shared.error.no-answer', 'We did not get an answer, so we do not know if it went through. Load the page again and look before you try once more.'],
  'other-account': ['pilot.shared.error.other-account', 'You confirmed with a different account from the one you use here, so nothing was done for this account. The confirmation window still shows the other account. Open your server’s own page, press “Sign out” there, then come back here and try again.'],
  'no-paper': ['pilot.shared.error.no-paper', 'You have joined, but you are not ready to vote yet because your ballot paper was not saved. Please try again.'],
  'no-ballot': ['pilot.shared.error.no-ballot', 'This round has no ballot that can be read. Try again later, or ask the organizer.'],
  'not-counted': ['pilot.shared.error.not-counted', 'The ballots are not counted yet. They can be opened a few minutes after voting closes. Come back then.'],
  'not-published': ['pilot.shared.error.not-published', 'The result has not been published yet. Come back later.'],
  'text-mismatch': ['pilot.shared.error.text-mismatch', 'A text here is not the one people voted on, so it is not shown as the result. Please tell the organizer.'],
  'names-unread': ['pilot.shared.error.names-unread', 'Some members’ names could not be read. Wait a minute, then try again.'],
  'not-a-record': ['pilot.shared.error.not-a-record', 'This link does not lead to a published result. Ask the person who sent it for the right link.'],
  'approval-closed': ['pilot.shared.error.approval-closed', 'The confirmation window was closed before you finished. Try again, and confirm in the window that opens.'],
  'approval-blocked': ['pilot.shared.error.approval-blocked', 'Your browser blocked the confirmation window. Allow pop-up windows for this page, then try again.'],
  'closes-in-the-past': ['pilot.shared.error.closes-in-the-past', 'The closing time has already passed. Choose a later one.'],
  'round-unfinished': ['pilot.shared.error.round-unfinished', 'The round was created, but its rules were not saved. Open the round and save its rules again.'],
  'no-boxes': ['pilot.shared.error.no-boxes', 'This version of the app has no ballot boxes, so it cannot hold a vote. Please tell the people who run the app.'],
  'already-open': ['pilot.shared.error.already-open', 'This round already has its two ballots. Load the page again to see them.'],
  'no-drafts': ['pilot.shared.error.no-drafts', 'No draft has enough co-signers yet, so there is nothing to vote on.'],
  'ballot-too-long': ['pilot.shared.error.ballot-too-long', 'There are too many drafts for one ballot. Ask for more co-signers per draft under Dates and rules, then try again.'],
  'closes-too-soon': ['pilot.shared.error.closes-too-soon', 'Voting would close too soon. It has to stay open for at least 30 minutes. Choose a later closing time under Dates and rules, then try again.'],
  'settings-changed': ['pilot.shared.error.settings-changed', 'The dates or rules of this round have changed. Load the page again and check them before you continue.'],
  'too-few-voters': ['pilot.shared.error.too-few-voters', 'Too few members hold a ballot paper. A vote needs at least three.'],
  'box-refused': ['pilot.shared.error.box-refused', 'Both ballot boxes have to take on this vote, and one did not. Wait a few minutes, then try again. If it happens again, call the people who run the ballot boxes.'],
  'bad-ballot-link': ['pilot.shared.error.bad-ballot-link', 'This device cannot use the ballot of this round. Please tell the organizer, and do not vote for now.'],
  'voters-fixed': ['pilot.shared.error.voters-fixed', 'Voting has opened, so the list of voters is closed. A ballot paper taken now would not count in this round.'],
  'no-more-papers': ['pilot.shared.error.no-more-papers', 'You have taken a new ballot paper as often as this community allows. Vote from the phone and browser that hold your last one.'],
  'failed': ['pilot.shared.error.failed', 'Something went wrong. Check your connection and try again. If it happens again, tell the organizer.'],
};

// The demo layer's other names for two of them.
const SAME_AS: Record<string, string> = { 'unknown-draft': 'no-such-draft', 'not-current': 'draft-revised' };

/** The `<code>` of an error that says `pilot/<code>: …`, or null. */
export function errorCode(error: unknown): string | null {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /^pilot\/([a-z0-9-]+):/.exec(message)?.[1] ?? null;
}

/**
 * Whether the answer got lost, so that nobody knows if it went through. A
 * screen then puts nothing in front of `errorText` that says it failed.
 */
export const isUnsure = (error: unknown): boolean => errorCode(error) === 'no-answer';

/** What went wrong and what to do next, translated. Any other error gets a general sentence. */
export function errorText(t: TFunction, error: unknown): string {
  const code = errorCode(error) ?? 'failed';
  const [key, english] = SENTENCES[SAME_AS[code] ?? code] ?? SENTENCES.failed;
  return t(key, english);
}
