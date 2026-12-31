# The pilot round

**Status, 22 December 2026:** the pilot version for the SDU fellowship round is built and merged (May or
June 2027, 15 to 25 Young World Federalists members choosing the resolution YWF takes to the World Federalist
Movement Congress). Not audited, not deployed, not yet used by a group. The consent and survey texts are
drafts: SDU's data policy and ethics text do not exist yet, so both are swappable content, and the research
part is off in the real layer until an approved consent text is in the build. What is not checked is listed in
"Known limits and what nobody has checked".

This file is the source of truth for what the pilot is. Code lives in `src/services/pilot/`,
`src/components/pilot/`, `src/pages/pilot/`, `src/i18n/pilot/`, `tools/pilot-research/` and
`tools/ibc-check/pilot*.mjs`. How to host a round: `docs/PILOT_HOSTING.md`.

## What a participant does

One round, four steps: **Write, Vote, Result, Thank you.**

1. **Invite.** A tappable link opens a page that says who invites, what is being decided and the
   dates. Sign in on the node, give a name and a country, ask to be let in (a member approves),
   land on the round's home page among the other members' flags. An invite never joins by itself: the
   page names the server the round is kept on and joins on a tap, also for a person who is signed in.
2. **Write.** Members write draft resolutions (up to 2,500 characters, at most two drafts each),
   revise them, co-sign others' drafts, and talk in one discussion thread. Co-signers are shown as
   names and flags, never as a ranked count.
3. **Vote.** One sitting on one device: two ballots on the same frozen list, approval and
   quadratic, in an order drawn per person, one review screen, one Send. Both ballots are secret
   (two polls in one `SecretBallot` contract). A person may send only the deciding ballot. Ballots
   stay sealed until voting closes.
4. **Result.** At the closing time the result opens: the winner under the deciding method, both
   methods side by side, turnout, the recount this device just made. A public page shows the same
   to anyone without an account, and a resolution document names co-authors as each one chose.
5. **Thank you.** Each person chooses how they are credited (full name and country, first name and
   country, country only, not listed), from the close of voting until the organizer publishes. Then
   they may answer a short survey and, if they opted in, hand
   a research record to the researchers.

## Decisions (council of 22 December 2026)

1. **Pilot is a build mode and a round.** `VITE_APP_MODE=pilot` (`npm run dev:pilot`,
   `build:pilot`) trims the app to the round; `isPilot` in `src/appMode.ts` is the flag. The pilot
   routes also exist in the full app (`npm run dev`), never in the beta trim.
2. **A round is an ordinary issue.** `GlokiEngageInitiative` unchanged, in a members-only
   community, kept in its first stage for good. The round's settings are the issue property
   `pilot_round`; drafts are `add_proposal`; a co-signature is `approve`; talk is `add_comment`.
   No new Solidity, no node change. The full app's stage machinery is never used on a round.
3. **Stripped for the round:** problem stage and its threshold, expert review, impact assessment,
   commitments, merge suggestions, conviction staking, ratification and adoption, the stage footer
   and stage feeds, and the old mandate page (it shows sample text on real pages).
4. **Revisions.** A proposal cannot be edited on the contract. A revision is a new proposal whose
   `sources` field holds `replaces:<id>`; it counts only when the author is the same. The newest
   revision of a chain is "the draft"; co-signatures do not carry over to a revision, and the page
   says so before a person revises.
5. **The ballot list is made by a rule, not by the organizer.** Every current draft with at least
   `minCosigners` co-signers besides its author (default 1) goes on the ballot, in the order of
   first writing. The rule is shown from the first day.
6. **Two secret polls, one contract.** Poll 1 is the deciding method, poll 2 the comparison, both
   opened back to back with one closing time; the link `pilot_ballot` is written only after both
   are open. The deciding method (`approval` or `quadratic`), the tie rule and the closing time are
   settings fixed before voting opens. A device remembers the first ballot link it saw for a round
   and refuses any other. Every ballot rule in CLAUDE.md holds: digest check with the boxes when
   the page shows the open vote, never at the moment of voting; one scope per poll claimed before
   a ballot is made; ticket per poll; recount on each device.
   The boxes pass ballots on in groups where they can; what a group does not hide is under
   "Known limits".
7. **Tie rule.** A tie under the deciding method is broken by the other method's totals, then by
   the earlier draft.
   For the SDU round the default is: approval decides, quadratic breaks a tie, and both results
   are published side by side with where they differ. There is no blended score (Eston left the choice to the build on
   21 December 2026; a blended score would hide the comparison the researchers want).
   **What set-up freezes (2026-12-22).** Set-up fixes the voters (each member's latest ballot paper) when it
   starts, and the draft texts, order, methods, credits and closing time as the two polls open. The draft
   list is the one the organizer's page re-read at the click; later co-signatures or papers change nothing in
   that vote. Set-up is refused when the closing time differs from `settings.voteCloses` by more than a
   minute (`settings-changed`) or is less than 30 minutes ahead (`closes-too-soon`; a development build
   skips the 30 minutes), and with fewer than three voters.
8. **Who may vote.** Members of the community with a ballot paper when voting opens. Vouching is
   offered on the kickoff call as a mark of trust, never as a gate. Late joiners cannot vote, and
   the home page shows the join deadline.
9. **No open-vote fallback in this build.** If the outside check of the ballot code has not
   happened by 1 March 2027, the choice between postponing and an open vote in sequence is
   Eston's. The result page carries the check's status in plain words (`VITE_BALLOT_CHECK`, empty
   means "not yet checked by an outside party").
10. **Result in public.** After the close the organizer publishes a record: an open issue holding the frozen
    texts and the credits people chose, and pointing at the ballot contract. The public page (`/result/...`,
    no sign-in) reads the record and the ballot contract with unsigned reads, checks each text against the
    hash in its ballot label, and recounts. It never receives the community's reader pass. Country counts
    under three people are shown as regions. Publishing waits until every ballot is counted, or until 25 hours
    after the close.
11. **Research is opt-in and separate from taking part.** Two unticked choices (my two ballots, my survey
    answers) beside a confirmation of being 18 or over, changeable until hand-over. Interviews are arranged
    outside the app. The record holds choices only (never a commitment, salt or ballot code), the order
    condition, bucketed durations, how often a person went back to each ballot from the review, whether they
    changed it then (yes or no), whether the explainer was opened, and the language. No device class, no
    demographics, no free text. It is built and shown in full on the device and can leave it only once the
    result is known, by a prefilled link to the researchers' form when the approved configuration has one,
    else by copy and paste. The form's address comes from the consent text in the build
    (`consentText.ts`), never from the round's settings. No server of ours carries the record. An anonymous
    sealed drop at the ballot boxes is designed below and not built.
12. **The paired record is pseudonymous, not anonymous.** A choice pattern can be matched to the
    two unnamed ledger ballots, and in a group of 20 any identifying answer then points at a
    person. The consent text says so.
13. **Survey.** Items are content (`src/services/pilot/survey.ts`), version `draft-2`, all optional: twelve
    after sending and five after the result. They cover a comprehension question with a right answer, how well
    the ballot let the person express their view, and effort, each per method; the preferred method (asked
    again after the result); which draft they most wanted to win; two UMUX-Lite items; trust; acceptance and
    support of the outcome; and two fairness items.
14. **Coming back.** The home page says what changed since the last visit and gives one next
    action; four live moments (kickoff, draft clinic, vote opens, reveal) each have a calendar file;
    the organizer gets a reminder kit (ready messages with links, three languages). No email or
    push from the app.
15. **Languages.** The switcher is on in the pilot build. Every string in English, French and
    Swahili.
16. **Sealed or not sent (2026-12-22).** A pilot ballot goes sealed to one box through the other, or it does
    not go (`castSecretVote` with `sealedOnly`). Both boxes are needed to vote. If the boxes had not both
    confirmed the vote when the page opened, no ballot is made. If a ballot was made and a box cannot take its
    part, the send has failed: the ballot stays on the device, can be sent again, and has a sealed code to
    paste into a box's page. It is never handed in unsealed. (Since 26 December 2026 the full app's secret vote does the same.) A
    build without two boxes that have hand-in keys offers no pilot vote.
17. **When writing closes (2026-12-22).** At `settings.joinBy`, or as soon as the round has a ballot. Drafts,
    revisions, co-signing, withdrawing a co-signature and comments are then refused with
    `pilot/writing-closed`. The naming choice opens when voting closes (decision 18). `joinBy` is enforced by the app and the device's clock,
    not by the contract.
18. **How people are named (2026-12-22).** `rules.publishedCredits` makes the list. A name keeps its country,
    as the person chose. A person listed without a name gets the place the members' count shows: the country
    when at least three members come from it, else the region when that is shown (`PublishedCredit.region`),
    else no place. No choice counts as "not listed". The choice is open from the close of voting until the
    record is published (`rules.creditProblem`), for people who voted and people who did not alike. Outside that
    time `setCredit` is refused in both layers, before with `pilot/voting-not-closed`, after with
    `pilot/already-published`. The contract refuses neither. It opened with the vote at first; that was wrong,
    because a choice is a signed comment with a time that every member's app receives, and one made just after a
    ballot arrived pointed at its voter. For the same reason the home page offers nothing to write, and reads
    nothing more, to someone who has sent a ballot. The organizer leaves people about a day between the close
    and publishing; the publishing page says so.
19. **What a device refuses (2026-12-22).** A ballot whose voters' list holds papers the community does not
    (the vote is `unusable`); a second ballot link after it saw one; two polls that do not match each other or
    the round's settings. It shows how many members with a paper are absent from the list. A published record
    ends the voting phase only when the polls this device reads are not open (`rules.phaseOf`), and
    `recordMatchesBallot` lets a member's page refuse a record that names another ballot.
20. **A ballot paper lives in one browser.** `paperPlace(ref)` answers `here`, `elsewhere` or `none`.
    `takePaperHere(ref)` takes one on this device until voting opens; after that it is refused with
    `pilot/voters-fixed`, and after too many replacements with `pilot/no-more-papers`. A paper in another browser
    is not replaced while any secret vote of the community is open, here or in the full app
    (`secretVoteOpenIn`, `pilot/other-vote-open`): that would leave the voters of the open vote fewer others to
    stand among. The app refuses it, the contract does not.

## Data model

Issue property `pilot_round` (JSON, written by the organizer, an author of the issue):

```jsonc
{
  "v": 1,
  "decides": "approval",            // or "quadratic"; fixed once voting opens
  "credits": 100,
  "minCosigners": 1,
  "maxDraftsPerPerson": 2,
  "textLimit": 2500,
  "joinBy": "2027-05-24T16:00:00Z", // when joining and writing close; the organizer may open voting earlier
  "voteCloses": "2027-05-28T16:00:00Z",
  "moments": [{ "key": "kickoff", "at": "…", "link": "https://…" }],
  "research": { "consentVersion": "", "surveyVersion": "draft-1", "handover": "" }
}
```

Of `research` only `consentVersion` is used. `surveyVersion` and `handover` are kept and not read: the survey
version comes from the code (`draft-2`) and the form's address from the approved consent text.

Issue property `pilot_ballot` (JSON, written once, after both polls are open):

```jsonc
{ "v": 1, "contract": "…", "server": "…", "agent": "0x…", "deciding": 1, "comparison": 2 }
```

A poll's label for a draft is `<proposal id>:<first 20 hex digits of sha256(text)>`.

Issue property `pilot_record` (JSON, after the close): the published record's address,
`{ "v": 1, "server": "…", "agent": "0x…", "record": "…" }`. The record is an open issue whose property
`pilot_public` holds `v`, `title`, `brief`, `communityName`, `ballot`, `decides`, `closedAt`, `publishedAt`,
`texts` (pairs of draft id and the record's proposal id), `places`, `credits` and `unlisted`.

The research record (`ResearchRecord`, version 2) exists on the device and in the text a person hands over
(`GLOKI-RECORD.2.<content>.<checksum>`): `code`, `round`, `consentVersion`, `surveyVersion`, `lang`, `order`
(which ballot came before the other), and the parts the person agreed to, `ballots` and `survey`.

Credit choices: a comment with category `pilot-credit` and text `full`, `first`, `country` or
`none`; the newest one per author counts. Never shown in the discussion.

## Research dataset

`tools/pilot-research/` (README there) builds four tables and a codebook from a published round:

| File | One row per | From |
|---|---|---|
| `round.csv` | round | ledger (eligible, ballots per method, deciding method, close) |
| `proposals.csv` | draft on the ballot | ledger (totals and rank under both methods) |
| `ballots.csv` | unnamed ballot and draft, per method | ledger, public after the close, not paired across methods |
| `paired.csv` | consenting participant | records the participants handed over |
| `codebook.md`, `codebook.csv` | | column meanings and the survey items in three languages |

`export-round.mjs` reads a real round from its public result address, recounts it and writes the export;
`build-dataset.mjs` makes the tables from that export and the records. Co-signers are not on the public record,
so that column is missing unless it is filled in by hand. A missing value is a word that says why:
`not_shared`, `not_answered`, `not_applicable` or `not_recorded`. The committed `sample/` is synthetic,
generated from the demo's sample round, and every row says so. `export-round.mjs` has not been run against a
node, and the README's R snippet has not been run.

At 15 to 25 people this supports a descriptive case study: whether the two methods ranked the
drafts alike, how credits were spent, whether a person's approvals agree with their own quadratic
order, completion and stated preference. It does not support claims about order effects, country
differences or anything causal.

## Designed, not built

- **Anonymous research drop.** The record sealed to the researchers' key and left at a ballot box
  with a membership proof on a research scope (one per person, unlinkable to the ballots), stored
  unread for the researchers to fetch. Needs a change to the box app and an outside check.
- **Deciding method drawn by lot at the close**, from the boxes' beacon, so both ballots carry
  weight. A question for the researchers.
- **A minimum number of ballots before a result is opened.** With two ballots cast, each voter
  reads the other's. Needs a box change; until then the organizer's page warns below five.

- **Hiding a name after publication.** The published record cannot be changed and nobody can take a name off
  it. The screens say so where a member chooses and where the organizer publishes, and say that an unsure member
  can choose an option without their name. The site's own pages could leave a name out on request, but the
  record on the organizer's node, and copies others made, would still hold it. Not built, and a question for
  the ethics review.

## Words

Say "draft", "co-sign", "ballot", "round", "result". Do not say "mandate", "DAO", "blockchain",
"secure", "verified humans", or "anonymous" without "no name is attached to a ballot". Say "secret
ballot" only beside the check's status. Never "first".

## Known limits and what nobody has checked

Written 22 December 2026. Screens and the consent draft must not promise more than this section.

**The ballot**

- Nobody outside the project has checked the ballot code. A real vote waits for that (decision 9, 1 March
  2027).
- One person's two ballots can be linked to each other by timing: both reach each box from one address seconds
  apart, and in the last ten minutes before the close each lands on the ledger at once. This links neither to
  a name. The screens and the consent draft say so.
- The boxes pass ballots on in groups, but a group is not promised. Collections are an hour apart, counted
  back from ten minutes before the close, and take a vote's ballots only when at least three are waiting. At the
  last collection whatever is left goes, however few, also a single ballot sent days before. After it each
  ballot goes at once, by itself. (`HANDIN_RULES`, `services/ballot/handin.ts`.)
- Whoever runs a ballot box can see who voted and when. This holds above all for node1, where one of the boxes
  and members' accounts share a server: its operator can put a box visit next to the same address's signed
  traffic, and so a name to a time. That logs are not kept is a promise, not a barrier.
- That person may work out whose ballot is whose when few people voted around the same time, and read it once
  voting has closed. A steward who also votes, or knows how others voted, narrows a group further: three
  ballots leave two. A group that all voted alike gives everyone's choice away. The page before the ballots
  says this, and the organizer's page asks for members to vote within the same few hours. That helps; it is
  not a guarantee.
- The two box stewards together can open ballots before the close. Say "sealed until voting closes", never
  "nobody can see". The result page before the close and the organizer's page say so.
- The recount in the browser proves the count of the ballots the organizer's server serves, against the list
  of voters that server serves. It cannot tell who was on the list, that each person holds one paper, or that
  every ballot sent is there.
- The two files a ballot is made with (5 MB) are fetched from the website's host at the moment someone makes
  their ballots, so that host can see the address and the time of someone about to vote, though not the vote.

**The organizer's word**

`pilot_round`, `pilot_ballot` and `pilot_record` are written by the organizer.

- A member's device detects a changed deciding method or credits, a second ballot after it saw the one before,
  a voters' list with papers the community does not have, a record naming another ballot, and record texts
  that differ from the ballot's labels.
- Nobody detects a ballot swapped before a member's device looked for the first time, other settings changed,
  or wrong names, places and dates on the record. A member left off the voters' list learns it only on their
  own device; others see only a number of absent members.

**People**

- Members are let in by members. Nothing proves that each member is a different person.
- Receipts keep a person's choices on the device, so whoever borrows the phone can see them. Choices not yet
  sent live in the browser tab and go with it.
- The pilot gets a site of its own, `https://pilot2027.globaldemocracyinitiative.org` (chosen 22 December 2026;
  not set up yet, steps in `docs/PILOT_HOSTING.md`). The beta's address
  `young-world-federalists.github.io/gloki-engage/` must not be used for a round: it is an origin shared with
  every other Pages project of that organization, and any of them could read this app's browser storage (the
  ballot paper key, the receipts with choices, the research record). The address cannot change after the first
  invite, because moving loses every ballot paper.

**Not tried**

- Nothing has run on a real phone. No screen reader was used; accessibility was measured in a desktop browser.
- French and Swahili were read by a language model, not by native speakers.
- `tools/pilot-research/export-round.mjs` and the R snippet have never run on real data.
- A public link pasted into a chat app shows the pilot build's general words and no image of the result
  (`vite.config.ts`, `pilotPreview`). On the day the result opens, a static page on the organization's own site
  should carry the story.
- `.github/workflows/deploy.yml` builds the beta and stays so. The pilot's site is published from a repository
  of its own with `tools/pilot-site/publish.yml`, which nobody has run yet (`docs/PILOT_HOSTING.md`).

## Build settings

All are read when the app is built and are public in it. `docs/PILOT_HOSTING.md` says how to set them on GitHub.

| Name | What it does | When empty | Read in |
|---|---|---|---|
| `VITE_APP_MODE` | `pilot` trims the app to the round | the full app | `src/appMode.ts` |
| `VITE_APPLICATION_SERVER_URL`, `VITE_APPLICATION_AGENT`, `VITE_APPLICATION_SETTINGS_CONTRACT` | the central application account | the build is refused | `vite.config.ts`, `src/services/applicationServer.ts` |
| `VITE_BALLOT_NETWORK` | the beacon chain, the boxes and their hand-in keys (JSON) | no pilot vote; the same with fewer than two boxes that have keys | `src/services/contracts/secretBallot.ts` |
| `VITE_BALLOT_CHECK` | who checked the ballot code and when, in plain words | the pages say it has not yet been checked by an outside party | `src/components/pilot/shared/ballotCheck.ts` |
| `VITE_PILOT_PUBLISHERS` | whose records this site stands behind: `<server origin>\|<agent id>`, comma-separated. Any other record gets a notice, no organization line and no PDF | every record gets the neutral wording and no PDF | `src/components/pilot/result/site.ts` |
| `VITE_PILOT_CREDIT_LINE` | the organization line on a listed record | no line | `result/site.ts` |
| `VITE_PILOT_CONTACT` | whom to write to with a question about a result, an email or https link. Not a way to take a name off: nothing can ("Designed, not built") | no contact on the public page | `result/site.ts` |
| `VITE_PILOT_SOURCE_URL` | https link to the source code | no link | `result/site.ts` |
| `VITE_BASE_PATH` | the path the site is served under; `/` for the pilot's own domain | `/gloki-engage/` in a production build | `vite.config.ts` |
| `VITE_SITE_URL` | the site's address, for the link preview of the pilot build | the preview names no address | `vite.config.ts` |

**Before real people are invited**, all of these must be set except `VITE_BALLOT_CHECK`, which stays empty until
an outside check has happened. The publishers' value needs the organizer's agent id; the organizer's
page shows the exact line after a publication that is not listed, so take it from the practice round.

## Code map

The build was made in packages and merged on 22 December 2026.

| Part | Where |
|---|---|
| Facade, types, rules, paths, invite, moments | `src/services/pilot/` (`index.ts`, `types.ts`, `rules.ts`, `paths.ts`, `invite.ts`, `moments.ts`, `inAppBrowser.ts`) |
| Real layer | `src/services/pilot/real/` (`round.ts`, `twoBallots.ts`, `twoBallotsCore.ts`, `record.ts`); two-poll set-up, box check and `sealedOnly` in `src/services/contracts/secretBallot.ts` |
| Demo layer | `src/services/demo/pilot/` (its own storage and version; see `docs/DEMO_MODE.md`) |
| Research | `src/services/pilot/research.ts`, `researchCore.ts`, `survey.ts`, `consentText.ts`, `tools/pilot-research/` |
| Pages | `src/pages/pilot/` (`RoundPage` loads the round; `RoundContext`, `InvitePage`, `PilotLanding`, `PublicResultPage`) |
| Screens | `src/components/pilot/`: `home`, `join`, `write`, `vote`, `result`, `reflect`, `organize`, `shared`, `demo` (the step switch) |
| Strings | `src/i18n/pilot/` (`fr.<area>.ts`, `sw.<area>.ts`), checked by `tools/pilot-i18n-check.mjs` |
| Checks on a node | `tools/ibc-check/pilot.mjs`, `pilot-ballot.mjs` |

### The facade (`src/services/pilot/index.ts`)

Screens import from `src/services/pilot` and nowhere deeper. Each call follows the page's data layer.

| File (real, and its demo counterpart) | Calls |
|---|---|
| `real/round.ts` · `demo/pilot/round.ts` (`RoundApi`) | `readRound`, `listRounds` (empty string: all of mine), `createRound`, `saveRoundSettings`, `membership`, `requestLink`, `letIn`, `joinRound`, `listMembers`, `listDrafts`, `addDraft`, `reviseDraft`, `cosign`, `withdrawCosign`, `listComments`, `addComment`, `setCredit`, `listCredits` |
| `real/round.ts` · `demo/pilot/paper.ts` (`PaperApi`) | `paperPlace`, `takePaperHere` |
| `real/twoBallots.ts` · `demo/pilot/twoBallots.ts` (`TwoBallotsApi`) | `setUpTwoBallots`, `readTwoBallots`, `checkBoxes`, `sendBallots`, `myReceipts`, `openBallots`, `readResult`, `recount`; from the device alone, asking nobody: `unsentChoices`, `pastePage` (null in the demo), `pasteCode`, `recordMatchesBallot` |
| `real/record.ts` · `demo/pilot/record.ts` (`RecordApi`) | `publishRecord`, `readPublicRecord`, `readPublicResult` |
| `rules.ts` (pure, `rules.*`) | texts: `TITLE_LIMIT`, `cleanDraftText`, `joinDraftText`, `splitDraftText`, `draftProblem`; revisions: `replacesMark`, `replacesIn`, `linkRevisions`, `currentDrafts`, `draftsOf`, `mayAddDraft`; ballot list: `cosignersBesidesAuthor`, `reachesBallot`, `ballotList`, `textHash`, `labelFor`, `draftIdOfLabel`, `checkLabel`; result: `phaseOf`, `methodResult`, `rankCorrelation`, `agreementOf`, `resultOf`, `quadraticCost`, `quadraticProblem`; names: `creditProblem`, `SMALLEST_PLACE_GROUP`, `placeCounts`, `publishedCredits`; settings: `defaultSettings`, `SETTING_LIMITS`, `parseSettings`, `settingsProblem`; `sameAgent` |
| `invite.ts` (`invite.*`) | `INVITE_PARAM`, `encodeInvite`, `parseInvite`, `invitePath`, `makeInviteLink`, `roundOfInvite`, `rememberInvite`, `pendingInvite`, `forgetInvite` |
| `moments.ts` (`moments.*`) | `momentsOf`, `nextMoment`, `momentTitle`, `icsFor`, `reminderKit`, `resultMessage`, `httpsLink`, `parseIsoTime`, `MOMENT_MINUTES`, `REMINDER_LIMIT`, `LINK_LIMIT`, `PHRASES` |
| `paths.ts` (`paths.*`) | `roundPath`, `roundRefFromParams`, `publicResultPath`, `recordRefFromParams`, `publisherStanding`, `createRoundPath`, `absoluteLink` |
| `research.ts` (device only, `research.*`) | `researchEnabled`, `consentVersionOf`, `surveyVersionOf`, `researchForm`, `getConsent`, `setConsent`, `ballotOrder`, `noteTiming`, `saveSurveyAnswers`, `closeSurvey`, `surveyClosed`, `surveyAnswers`, `buildRecord`, `recordRefusal`, `markHandedOver`, `handedOver`, `forgetResearch`, `parseRecordText`, `recordAsText`, `recordLines`, `showCode`, `SCALES`, `surveyIsDraft` |
| `survey.ts`, `consentText.ts`, `inAppBrowser.ts` | `surveyItems`, `SURVEY_VERSION`, `consentText`, `inAppBrowser` |

### Error codes

The services refuse with an error whose message starts `pilot/<code>:`. The sentence a person reads is in
`src/components/pilot/shared/errorText.ts`; an unknown code reads as `failed`.

| About | Codes |
|---|---|
| Who you are | `signed-out`, `not-a-member`, `not-let-in`, `not-organizer`, `bad-agent`, `no-profile` |
| The round | `not-a-round`, `open-community`, `bad-settings`, `voting-open`, `voting-not-closed`, `round-unfinished`, `older-version`, `unreachable` |
| Writing | `writing-closed`, `too-many-drafts`, `no-title`, `title-too-long`, `no-body`, `text-too-long`, `text-missing`, `own-draft`, `not-your-draft`, `draft-revised`, `no-such-draft`, `empty-comment`, `no-such-comment` |
| Ballot papers | `no-paper`, `voters-fixed`, `other-vote-open`, `no-more-papers` |
| Opening voting | `no-boxes`, `box-refused`, `already-open`, `no-drafts`, `ballot-too-long`, `closes-in-the-past`, `closes-too-soon`, `settings-changed`, `too-few-voters` |
| The vote and the record | `no-ballot`, `bad-ballot-link`, `not-counted`, `not-published`, `not-a-record`, `text-mismatch`, `names-unread`, `bad-credit`, `already-published` |
| The node's approval window | `approval-closed`, `approval-blocked` |
| Anything else | `failed` |

Two codes have a second name: `unknown-draft` reads as `no-such-draft`, `not-current` as `draft-revised`.

### Routes

| Path | Page | Notes |
|---|---|---|
| `/invite?i=…` | `pages/pilot/InvitePage` | also before the sign-in gate; real only |
| `/result/*` (`/result/:host/:agent/:recordId`) | `pages/pilot/PublicResultPage` → `result/PublicResult` | also before the sign-in gate; two states. A wildcard, so that a link whose server part was decoded on the way still opens |
| `/round/:host/:agent/:communityId/:roundId` | `pages/pilot/RoundPage` → `home/RoundHome` | two states; the layout loads the round |
| `…/write` | `write/DraftsList` | |
| `…/draft/new`, `…/draft/:draftId` | `write/DraftPage` | |
| `…/talk` | `write/Discussion` | |
| `…/vote` | `vote/BallotVisit` | |
| `…/result` | `result/RoundResult` | |
| `…/thanks` | `reflect/ThankYou` | |
| `…/organize` | `organize/OrganizePage` | |
| `/create-round/:communityId` | `organize/CreateRoundPage` | real only; outside the round layout, so it renders its own `AppHeader` |
| `/rounds` | `pages/pilot/PilotLanding` | "Your rounds"; the pilot build's `/`. In the pilot build a person with no invite is told the pilot is by invitation, on the sign-in page, here and on an empty list of communities (`components/pilot/join/InviteOnlyNote`), with the sample round and the project's site to go to |

None of these exist in the beta build. In the pilot build (`isPilot`) the stage feeds, issue,
mandate and organization routes go back to `/`; the stage footer, the bell, the stage strip and
organization sign-in on the sign-in page, and the menu entries of the stripped pathway are hidden;
onboarding is the one "You" step, which waits for the profile to be saved and then goes to the
waiting invite or to `/`.

### For every screen

- Inside a round, `useRound()` (`src/pages/pilot/RoundContext.ts`) gives `ref`, `round` (never
  missing), `ballots` (the two polls), `phase`, `isOrganizer`, `reload()`, `reloadBallots()`. The layout
  reads the round again every 60 seconds while the page is visible, and when it becomes visible. It reads the
  polls when the ballot appears, on `reloadBallots()`, and every 25 seconds only while ballots are being
  counted. These timers are the same for every member, so they tell the organizer's node nothing about one of
  them (`rules.ROUND_READ_MS`, `rules.pollReadMs`). Keep it so, and never read because someone voted. The one
  exception: for two minutes after Send, whether it worked or was refused, that tab answers from its last
  reading of the polls (`QUIET_SECONDS`, `twoBallotsCore.ts`), so that no read stands next to a ballot's
  arrival.
- The header's dot for waiting vouch requests reads the verification contract once in a visit in the pilot
  build, not at each change of page, and a demo page never reads it (`useVerificationRegistry.ts`).
- The round's title is the page's one `<h1>` (the header's). A screen's own headings start at
  `<h2>`. The two signed-out pages use `PublicFrame` and own their `<h1>`.
- Links are built with `paths.*`, never by hand. `useDemoLink` is not needed: the demo flag
  sticks to in-app navigation by itself.
- Shared components and tokens only; a screen's SCSS module sits beside it. No hex colours, no
  one-off sizes, dark mode through `@include dark`.
- English is the inline default: `t('pilot.<area>.<key>', 'English')`. French and Swahili go in
  `src/i18n/pilot/fr.<area>.ts` and `sw.<area>.ts`, one entry per line, same `{tokens}`.

### Commands

```sh
npx tsc -b                    # the type check the production build runs
npm run check:pilot-i18n      # every pilot key has fr and sw, with the same {tokens}
npm run test:pilot            # node tests of the services, the demo layer and the research tools
npx eslint src/pages/pilot src/components/pilot src/services/pilot src/services/demo/pilot
npm run dev:pilot             # the pilot build; npm run dev is the full app with the same routes
```

A demo walk is `/rounds?demo=true`; the sample round and its switches are in `docs/DEMO_MODE.md`. The two node
checks, `tools/ibc-check/pilot.mjs` and `pilot-ballot.mjs`, need a local node (README there). Code that Node's
test runner imports uses `.ts` on relative imports and nothing from the app's stateful modules (`dataMode.ts`,
the store).

## 25 December 2026: the first sitting, repairs and reminders

Where this differs from the text above, this is newer.

- **A link for one person.** On `…/organize`, any member (not the organizer alone: the community's `invite` is
  `onlyMembers`, checked in the contract) can make a link that lets one person in, once, within
  `INVITATION_DAYS`. Their passkey approves it. The link is the ordinary invite with a key after its `#`. The key
  never goes into a query, a request, a log, an error, a QR code or a `wa.me` address; copying and the phone's
  share sheet are the only ways out, and it is shown once. The newcomer's device keeps it with the invite
  (localStorage `gloki.pilot.inviteKey`) until they are in or the link turns out to be used or too old. Then the
  page says so and goes on as an ordinary request to join. The shared link is unchanged: it lets nobody in.
- **Before joining,** the invite page answers who sees a vote, what comes next and what is kept. **After joining,**
  "You are in" stays until the person goes on, and gives every date as one calendar file (`moments.icsForAll`, the
  same UIDs as the single files).
- **What the pages say.** Neither keeper of a ballot box can open a ballot alone; together the two could, before
  voting closes, and the vote page says so. This app cannot change a published result or take a name off it, and
  the organizer confirms that before publishing. A new version of a draft loses its co-signatures, and the page
  says how many. "I helped write this" is offered only to the writer and the co-signers of the chosen draft
  (`rules.wroteChosen`).
- **The keepers' names** come from the build: `VITE_PILOT_BOX_KEEPERS`, two different names as `A Person|B Person`,
  each at most 80 characters. Unset or malformed, the pages name nobody and the organizer sees a warning before
  opening the vote. Set it before a real round, once both people have agreed to be named. The site's workflow
  reads it from the repository variable of the same name.
- **Two more reminders:** voting is open (no fixed time, so the kit says when to send it) and choose your name. The
  second goes out when voting closes, because the choice opens only then (decision 18), and names no deadline,
  because the organizer publishes by hand. They are in `moments.momentlessReminders`; `wholeKit` puts them in
  their places. `icsFor` gives what it gave before. The messages of `reminderKit` and of `momentlessReminders` carry
  one more line since (`homeScreen`): a member who joined from the Gloki icon on an iPhone opens Gloki from that
  icon, not from a link. The limit of 500 characters (`REMINDER_LIMIT`) is for a message without that line, which
  adds up to about 125. It holds while the round's link is under about 300 characters.
- **Research** is still off on the real network. A new round takes the version of the one approved consent text in
  the build (`newRound.ts`, `approvedConsentVersion`), and there is none. With two approved texts it takes neither.
  An existing round never changes. `researchOff.council.test.ts` proves it, and is to be changed on purpose on the
  day an approved text is added.
- **A round's issue address** (`/initiative/…`) says that it is a round and links to it where the build has the
  round's pages. The main site has none, so there it is a sentence without a link.
- New words are `council.f.*`, in `src/i18n/council/fr-f.ts` and `sw-f.ts`. They are drafts for native review.

Not solved: in the full app a person who opens an invite and has no profile yet is not brought back to it after the
welcome steps, as the pilot build does; they open the link again.
