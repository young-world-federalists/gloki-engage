# The pilot round

**Status, 22 December 2026:** first build of the pilot version for the SDU fellowship round (May or
June 2027, 15 to 25 Young World Federalists members choosing the resolution YWF takes to the World
Federalist Movement Congress). Not audited, not deployed. The consent and survey texts are drafts:
SDU's data policy and ethics text do not exist yet, so both are swappable content and the research
part is off in the real layer until an approved text version is configured.

This file is the source of truth for what the pilot is. Code lives in `src/services/pilot/`,
`src/components/pilot/`, `src/pages/pilot/`, `src/i18n/pilot/`, `tools/pilot-research/` and
`tools/ibc-check/pilot*.mjs`.

## What a participant does

One round, four steps: **Write, Vote, Result, Thank you.**

1. **Invite.** A tappable link opens a page that says who invites, what is being decided and the
   dates. Sign in on the node, give a name and a country, ask to be let in (a member approves),
   land on the round's home page among the other members' flags.
2. **Write.** Members write draft resolutions (up to 2,500 characters, at most two drafts each),
   revise them, co-sign others' drafts, and talk in one discussion thread. Co-signers are shown as
   names and flags, never as a ranked count.
3. **Vote.** One sitting on one device: two ballots on the same frozen list, approval and
   quadratic, in an order drawn per person, one review screen, one Send. Both ballots are secret
   (two polls in one `SecretBallot` contract). A person may send only the deciding ballot. Results
   stay hidden until the close.
4. **Result.** At the closing time the result opens: the winner under the deciding method, both
   methods side by side, turnout, the recount this device just made. A public page shows the same
   to anyone without an account, and a resolution document names co-authors as each one chose.
5. **Thank you.** Each person chooses how they are credited (full name and country, first name and
   country, country only, not listed), then may answer a short survey and, if they opted in, hand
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
7. **Tie rule.** A tie under the deciding method is broken by the other method's totals, then by
   the earlier draft.
   For the SDU round the default is: approval decides, quadratic breaks a tie, and both results
   are published side by side with where they differ (Eston left the choice to the build on
   21 December 2026; a blended score would hide the comparison the researchers want).
8. **Who may vote.** Members of the community with a ballot paper when voting opens. Vouching is
   offered on the kickoff call as a mark of trust, never as a gate. Late joiners cannot vote, and
   the home page shows the join deadline.
9. **No open-vote fallback in this build.** If the outside check of the ballot code has not
   happened by 1 March 2027, the choice between postponing and an open vote in sequence is
   Eston's. The result page carries the check's status in plain words (`VITE_BALLOT_CHECK`, empty
   means "not yet checked by an outside party").
10. **Result in public.** After the close the organizer publishes a record: an open issue holding
    the frozen texts and the credits people chose, and pointing at the ballot contract. The public
    page (`/result/...`, no sign-in) reads the record and the ballot contract with unsigned reads,
    checks each text against the hash in its ballot label, and recounts. It never receives the
    community's reader pass. Country counts under three people are shown as regions.
11. **Research is opt-in and separate from taking part.** Three unticked choices (my two ballots
    paired, my survey answers, contact me for an interview), changeable until hand-over. The record
    holds choices only (never a commitment, salt or ballot code), the order condition, bucketed
    durations, revision counts, language and device class. No demographics, no free text. It is
    built and shown in full on the device and can leave it only after the close. Version 1 hands it
    over as text the participant pastes into the researchers' own tool under a random code; no
    server of ours carries it. An anonymous sealed drop at the ballot boxes is designed below and
    not built.
12. **The paired record is pseudonymous, not anonymous.** A choice pattern can be matched to the
    two unnamed ledger ballots, and in a group of 20 any identifying answer then points at a
    person. The consent text says so.
13. **Survey.** Items are content (`src/services/pilot/survey.ts`), marked draft: eight after
    sending, two after the result, all optional.
14. **Coming back.** The home page says what changed since the last visit and gives one next
    action; four live moments (kickoff, draft clinic, vote opens, reveal) each have a calendar file;
    the organizer gets a reminder kit (ready messages with links, three languages). No email or
    push from the app.
15. **Languages.** The switcher is on in the pilot build. Every string in English, French and
    Swahili.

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
  "joinBy": "2027-05-24T16:00:00Z", // also when writing closes and voting may open
  "voteCloses": "2027-05-28T16:00:00Z",
  "moments": [{ "key": "kickoff", "at": "…", "link": "https://…" }],
  "research": { "consentVersion": "", "surveyVersion": "draft-1", "handover": "" }
}
```

Issue property `pilot_ballot` (JSON, written once, after both polls are open):

```jsonc
{ "v": 1, "contract": "…", "server": "…", "agent": "0x…", "deciding": 1, "comparison": 2 }
```

A poll's label for a draft is `<proposal id>:<first 20 hex digits of sha256(text)>`.

Issue property `pilot_record` (JSON, after the close): the published record's address.

Credit choices: a comment with category `pilot-credit` and text `full`, `first`, `country` or
`none`; the newest one per author counts. Never shown in the discussion.

## Research dataset

`tools/pilot-research/` builds four tables and a codebook from a published round:

| Table | One row per | From |
|---|---|---|
| `round` | round | ledger (eligible, ballots per method, deciding method, dates) |
| `proposals` | draft on the ballot | ledger (totals and rank under both methods, co-signers) |
| `ballots` | unnamed ballot and option, per method | ledger, public after the close, unpaired |
| `paired` | consenting participant | records the participants handed over |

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

## Words

Say "draft", "co-sign", "ballot", "round", "result". Do not say "mandate", "DAO", "blockchain",
"secure", "verified humans", or "anonymous" without "no name is attached to a ballot". Say "secret
ballot" only beside the check's status. Never "first".

## Code map and ownership

The skeleton (22 December 2026) type-checks and runs with every screen a placeholder and every
service call a stub that throws `pilot: not built yet: <name>`. Seven packages fill it in parallel.
A package edits only its own files. Everything else is shared and changed only by the chair:
`src/App.tsx`, `src/appMode.ts`, every existing screen, `src/services/pilot/types.ts`, `index.ts`
(the facade), `paths.ts`, `notBuilt.ts`, `src/pages/pilot/RoundPage.tsx`, `RoundContext.ts`,
`PilotLanding.tsx`, `PublicResultPage.tsx`, `src/components/pilot/shared/*`,
`src/i18n/pilot/index.ts`, `fr.shared.ts`, `sw.shared.ts`, `tools/pilot-i18n-check.mjs`,
`package.json`. A package that needs a change there asks for it in its hand-back.

| Package | Owns |
|---|---|
| **W1** round service | `src/services/pilot/real/round.ts`, `real/record.ts`, `tools/ibc-check/pilot.mjs` |
| **W2** two ballots | `src/services/pilot/real/twoBallots.ts`, additive exports in `src/services/contracts/secretBallot.ts`, `tools/ibc-check/pilot-ballot.mjs` |
| **W3** demo layer | `src/services/demo/pilot/*` (its own storage and its own version; `DEMO_VERSION` in `mockApi.ts` only if a seeded community changes) |
| **W4** arrive and write | `src/pages/pilot/InvitePage.tsx` (keep its plumbing), `src/components/pilot/home/*`, `join/*`, `write/*`, `organize/*`, i18n areas `home`, `join`, `write`, `organize` |
| **W5** vote and result | `src/components/pilot/vote/*`, `result/*`, i18n areas `vote`, `result` |
| **W6** research | `src/services/pilot/research.ts`, `survey.ts`, `consentText.ts`, `src/components/pilot/reflect/*`, `tools/pilot-research/*`, i18n area `reflect` |
| **W7** rules, invite, moments | `src/services/pilot/rules.ts`, `invite.ts`, `moments.ts` and their tests, `docs/PILOT_HOSTING.md`, `public/manifest.webmanifest` (and its one `<link>` line in `index.html`) |

### The facade (`src/services/pilot/index.ts`)

Screens import from `src/services/pilot` and nowhere deeper. Each call follows the page's data layer.

| Owner file (real, and its demo counterpart) | Calls |
|---|---|
| `real/round.ts` · `demo/pilot/round.ts` (`RoundApi`) | `readRound(ref)`, `listRounds(community)` (empty string: all of mine), `createRound(input)`, `saveRoundSettings(ref, settings)`, `membership(ref)`, `requestLink(ref)`, `letIn(ref, agent)`, `joinRound(ref)`, `listMembers(ref)`, `listDrafts(ref)`, `addDraft(ref, text)`, `reviseDraft(ref, draftId, text)`, `cosign(ref, draftId)`, `withdrawCosign(ref, draftId)`, `listComments(ref)`, `addComment(ref, comment)`, `setCredit(ref, choice)`, `listCredits(ref)` |
| `real/twoBallots.ts` · `demo/pilot/twoBallots.ts` (`TwoBallotsApi`) | `unsentChoices(ref)`, `pastePage(ref, kind)` (real only; empty in the demo), `setUpTwoBallots(ref, setup)`, `readTwoBallots(ref)`, `checkBoxes(ref)`, `sendBallots(ref, choices, onProgress, options)`, `myReceipts(ref)`, `openBallots(ref)`, `readResult(ref)`, `recount(ref)` |
| `real/record.ts` · `demo/pilot/record.ts` (`RecordApi`) | `publishRecord(ref)`, `readPublicRecord(recordRef)`, `readPublicResult(recordRef)` |
| `rules.ts` (pure, as `rules.*`) | `joinDraftText`, `splitDraftText`, `draftProblem`, `replacesMark`, `replacesIn`, `linkRevisions`, `currentDrafts`, `draftsOf`, `mayAddDraft`, `cosignersBesidesAuthor`, `reachesBallot`, `ballotList`, `textHash`, `labelFor`, `draftIdOfLabel`, `checkLabel`, `phaseOf`, `methodResult`, `rankCorrelation`, `agreementOf`, `resultOf`, `quadraticCost`, `quadraticProblem`, `placeCounts`, `defaultSettings`, `parseSettings`, `sameAgent` |
| `invite.ts` (as `invite.*`) | `encodeInvite`, `parseInvite`, `invitePath`, `makeInviteLink`, `roundOfInvite`, `rememberInvite`, `pendingInvite`, `forgetInvite`, `INVITE_PARAM` |
| `moments.ts` (as `moments.*`) | `momentsOf`, `nextMoment`, `icsFor(moment, round, link?, say?, options?)`, `reminderKit(round, link, say?, options?)`, `PHRASES`, `momentTitle` |
| `paths.ts` (as `paths.*`) | `roundPath(ref, section)`, `roundRefFromParams`, `publicResultPath`, `recordRefFromParams`, `createRoundPath`, `absoluteLink` |
| `research.ts` (device only, as `research.*`) | `researchEnabled`, `consentVersionOf`, `getConsent`, `setConsent`, `ballotOrder`, `noteTiming`, `saveSurveyAnswers`, `surveyAnswers`, `buildRecord`, `recordAsText`, `forgetResearch` |
| `survey.ts`, `consentText.ts` | `surveyItems(version, moment)`, `SURVEY_VERSION`, `consentText(version)` |

`rules.ts`, `invite.ts`, `paths.ts` and `moments.ts` are already real (W7 hardens and tests them).
The real and demo service files, `research.ts`, `icsFor` and `reminderKit` are stubs.

### Routes

| Path | Page | Notes |
|---|---|---|
| `/invite?i=…` | `pages/pilot/InvitePage` | also before the sign-in gate; real only |
| `/result/:host/:agent/:recordId` | `pages/pilot/PublicResultPage` → `result/PublicResult` | also before the sign-in gate; two states |
| `/round/:host/:agent/:communityId/:roundId` | `pages/pilot/RoundPage` → `home/RoundHome` | two states; the layout loads the round |
| `…/write` | `write/DraftsList` | |
| `…/draft/new`, `…/draft/:draftId` | `write/DraftPage` | |
| `…/talk` | `write/Discussion` | |
| `…/vote` | `vote/BallotVisit` | |
| `…/result` | `result/RoundResult` | |
| `…/thanks` | `reflect/ThankYou` | |
| `…/organize` | `organize/OrganizePage` | |
| `/create-round/:communityId` | `organize/CreateRoundPage` | real only; outside the round layout, so it renders its own `AppHeader` |
| `/rounds` | `pages/pilot/PilotLanding` | "Your rounds"; the pilot build's `/` |

None of these exist in the beta build. In the pilot build (`isPilot`) the stage feeds, issue,
mandate and organization routes go back to `/`; the stage footer, the bell, the stage strip and
organization sign-in on the sign-in page, and the menu entries of the stripped pathway are hidden;
onboarding is the one "You" step, which waits for the profile to be saved and then goes to the
waiting invite or to `/`.

### For every screen

- Inside a round, `useRound()` (`src/pages/pilot/RoundContext.ts`) gives `ref`, `round` (never
  missing), `ballots` (the two polls, read once by the layout, again on `reloadBallots()`; never
  polled on a timer), `phase`, `isOrganizer`, `reload()`.
- The round's title is the page's one `<h1>` (the header's). A screen's own headings start at
  `<h2>`. The two signed-out pages use `PublicFrame` and own their `<h1>`.
- Links are built with `paths.*`, never by hand. `useDemoLink` is not needed: the demo flag
  sticks to in-app navigation by itself.
- Shared components and tokens only; a screen's SCSS module sits beside it. No hex colours, no
  one-off sizes, dark mode through `@include dark`.
- English is the inline default: `t('pilot.<area>.<key>', 'English')`. French and Swahili go in
  `src/i18n/pilot/fr.<area>.ts` and `sw.<area>.ts`, one entry per line, same `{tokens}`.
- A placeholder (`components/pilot/shared/NotBuilt`) is replaced whole; the last package to land
  deletes `NotBuilt.tsx` and `services/pilot/notBuilt.ts`.

### Commands

```sh
npx tsc -b                    # the type check the production build runs
npm run check:pilot-i18n      # every pilot key has fr and sw, with the same {tokens}
npm run test:pilot            # node tests in src/services/pilot/ (rules, invite, …)
npx eslint src/pages/pilot src/components/pilot src/services/pilot src/services/demo/pilot
npm run dev:pilot             # the pilot build; npm run dev is the full app with the same routes
```

A demo walk is `/rounds?demo=true` (or a round's address with `?demo=true`) once W3 has seeded a
round. Code that Node's test runner imports uses `.ts` on relative imports and nothing from the
app's stateful modules (`dataMode.ts`, the store).
