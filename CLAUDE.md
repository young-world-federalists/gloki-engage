# Communities2

**Branch:** `unified` — the one trunk (to become `main`): one app on the real network, where any
page can also have a demo variant at `?demo=true`. Read **[docs/DEMO_MODE.md](./docs/DEMO_MODE.md)**
first. (`server-side` and `ui` are the retired two-branch model; GitHub Pages is deployed by hand.)

> **IBC-GO (2026-11-20):** `unified` has been merged into `main`, which is now the trunk and the default branch.
> The move to ibc-go is merged into `main` too (from `ibc-go-migration`); its plan, decisions and what is
> still open are in [docs/IBC_GO_MIGRATION.md](./docs/IBC_GO_MIGRATION.md).

> Architecture, the 8 flows, learnings, and known limitations live in
> **[ARCHITECTURE.md](./ARCHITECTURE.md)**. UI standards live in
> **[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)**. Read those before changing a page, flow,
> contract, or component style.

## Branch model & data-layer seam

- **One trunk, short feature branches.** Branch off `unified`, merge back continuously. A feature
  that is only designed so far lives behind its page's `?demo=true` variant, so the trunk stays
  usable. Both Eston (designs, demo variants) and Ouri (real server side) work this way.
- **Two states per page** ([docs/DEMO_MODE.md](./docs/DEMO_MODE.md)): `/page` is real,
  `/page?demo=true` is demo mode. **The flag decides the data layer, never the id**: in demo mode every
  contract call goes to the demo layer, otherwise to the network; an id from the other layer is just
  "not found". Every route is wrapped as `TwoStatePage`, `RealOnlyPage` (ignores the flag and says so)
  or `DemoOnlyPage` ("not yet implemented" without the flag). The flag sticks to in-app navigation
  until "Show real data". Demo versions are removed by hand once the real page replaces them.
- **The seam rule:** components never call a server directly. Pages read and write through
  `src/services/` (`api.ts`, `services/contracts/`, the verification and settings modules), which
  follow the page's data layer (`services/dataMode.ts`); separate demo variants (`*.demo.tsx`) use
  `src/services/demo/`. Swapping or adding a backend stays a change inside `src/services/`.

> Backend contract hand-off (every method/field the UI relies on): **[docs/FOR_OURI_seam.md](./docs/FOR_OURI_seam.md)**.

## Stack

- React 19 + TypeScript + Vite + Redux Toolkit + SCSS Modules
- Python blockchain contracts: `Storage()`, `master()`, `timestamp()`, `partners()` — no imports, no `.get(key, default)`
- Contract API: `contractRead()`/`contractWrite()` from `src/services/api.ts`; `deployContract()`/`joinContract()` for contracts
- Vite `?raw` suffix for importing Python contract source

> **IBC-GO (2026-11-19):** the real network is now [ibc-go](https://github.com/ouripoupko/ibc-go), with Solidity
> contracts on an EVM (`src/assets/contracts/sol/`). The Python rules above apply only to the demo layer's
> two remaining `.py` contracts. Every real call goes through `src/services/ibc.ts` (`IbcApp` from the npm
> package `@ouripoupko/ibc`): users sign in on their own node with a passkey. `contractRead`/`contractWrite`
> keep their shape. Real deploys and joins happen in the contract modules (`services/contracts/*.ts`,
> `digitalAgentContract.ts`, `verificationRegistry.ts`); `deployContract()` is demo-only, and so is
> `joinContract()`. The `?raw` imports now load `.sol` source.

- **No test framework** — verify via `npm run dev` and browser DevTools
- **Content-encryption prototype** (`src/services/crypto/`, README there): not audited. Only messages
  (`src/services/messages/crypto.ts`) use it. `npm run test:crypto` (Node's built-in runner).
- **Secret ballot** (`src/services/ballot/`, README there; contract in
  `src/assets/contracts/sol/ballot/`, box app in `tools/ballot-box/`): an issue's authors can make its
  vote secret on the Vote stage (`services/contracts/secretBallot.ts`, `hooks/useSecretVote.ts`,
  `flows/voting/SecretVote*.tsx`). Real layer only, and only in a build that names ballot boxes
  (`VITE_BALLOT_NETWORK`). Not audited. `npm run test:ballot`; on a node,
  `tools/ibc-check/ballot.mjs` and `ballot-box.mjs`
  (`node tools/ibc-check/all.mjs` runs every contract check and reports each). Privacy rule for this code: no request to the
  organizer's node may carry anything that tells one member's reading from another's. With two boxes
  that have hand-in keys a ballot goes sealed to one box through the other, and the boxes put ballots
  on the ledger in groups (`services/ballot/handin.ts` holds the rules for device and box alike).
  One ballot paper per community (2026-12-14): a member registers one identity key in the community
  when they join (`take_ballot_paper`; `services/contracts/secretBallot.ts` `ensureBallotPaper`),
  and a vote's set-up copies the current papers of the members who may vote onto its roll, which
  closes with the first poll. The roll is the organizer's word: a device checks it against the
  community's papers from its own copy before it makes a ballot (`services/ballot/crowd.ts`), and
  never trusts a count the organizer's node gives. Never make a ballot for a poll scope the device
  has used before (`claimScope`), never export the device secret (only a community's key), and
  never have a box ask the organizer's node anything at the moment a ballot arrives.
  Last review (2026-12-14): a device makes no ballot until both boxes' digest of the vote
  (`voteDigest`, box route `GET /vote/<contract>/<poll>`) matches its own reading, asked when the
  page shows the open vote (`checkWithBoxes`), never at the moment of voting; a poll's scope
  is derived by the contract from subject and poll number (`pollScope`); a sealed ballot between
  boxes travels with a ticket proof (`ticketScope`, one envelope per ticket and poll; since 2026-12-22 one
  ticket per box, naming only the text that box carries, `ticketsFor`: a ticket naming both let one box
  tie a ballot to an address); ballots keep
  their proofs and each device counts a finished vote again (`recount`). Keep all four.
  Since 26 Dec 2026 (Eston's choice) every secret vote goes sealed between two boxes or waits, as the
  pilot did: no ballot goes to one box unsealed where the build names two boxes with hand-in keys, and the
  page names a box that does not carry the vote yet. Boxes are installed once from releases and update
  themselves (`tools/ballot-box/release/`, README there): a release installs only with two signatures, 48
  hours after it came out, one box of a pair at a time, never while a vote runs, and rolls back by itself.
  Each box says which of its pair it is (`update.order` in `/health`); two set the same way install nothing.
  `install.sh` runs from an unpacked release only, never from a checkout, and never doubles a box that runs under another unit name.
  Never let a release change who signs or how many, and keep the box's own `release/package.json` apart
  from the app's.
  (29 Dec 2026) A secret vote's poll is opened, and its link stored, only when every ballot box has agreed to
  carry it (where two or more seal ballots between them). The app never links a poll whose close differs from
  the plan's, and never writes the vote plan of an issue that is at the Vote without reading the issue again
  first (`saveVotePlan`, `storedPlan` in `services/contracts/issuePlan.ts`; `startSecretVote`). One set-up at
  a time per issue and browser (`services/setupRuns.ts`). `castSecretVote` uses the answer the page already
  has and sends the boxes the ballot alone; the page's `reread()` after a ballot asks no node, the member's
  own included (`src/hooks/useSecretVote.council.test.ts`). One Send at a time per person and poll, over all
  tabs; "sent" means every sealing box took its part. The recount shows under the result
  (`components/mandate/SecretCount.tsx`), with "Count the ballots" while the count is not out; its reads are
  the same for every reader. It says "differs" only when the totals cannot be what the ballots hold: a ballot
  only its voter could open (`byHand`) and ballots nobody opened in time (`left`) have words of their own.
  Public reads of ballots stay at 50 a page (the node's gas limit). `VITE_BALLOT_NETWORK` may not name one
  box twice. A box handles each organizer's node in a lane of its own, and hands in apart from reading and
  counting: never put the two back in one loop. `busy` and `check` write nothing to `box.json` or anything
  else a running box owns; only `serve` writes `ends.json`. `box.mjs busy` answers 0 (quiet), 3 (a vote
  runs), anything else (cannot tell); only 0 lets an update or `install.sh` go on. A release's 48 hours run
  from when the box first saw its signed manifest. Never loosen a rule by a setting that is not a number:
  `configTrouble` refuses it. Put the signers in `allowed_signers` before tagging a release.
  (31 Dec 2026, release test) "You voted" only when the ballot is on the ledger, or every box took it and the
  page has heard that none is away now (`ballotIsIn`; `boxesAway` null means not heard yet). Every page
  showing an open vote looks at each box's `/health` once a minute and when it comes back into view, the
  same for every reader; a device that reaches no box keeps what it last knew. After the close the hook
  (never a component that only some readers mount) asks each box `GET /carried/<contract>/<poll>` once per
  count of ballots cast, and the result says when ballots the boxes took are missing (`ballotsLost`); a box
  answers 425 to that until it knows the poll closed. While a box is away, "Hand it in yourself" offers the
  box that is up the text sealed to it (`handInCodes`, Eston's yes to the fixes). A ballot being made or sent
  holds every reload (`ballotStarted`/`ballotEnded` in `services/appUpdate.ts`).
- **Members-only communities** (2026-12-13; `docs/FOR_OURI_seam.md` has the contract changes and the
  limits): a community is created "Members only" or "Anyone", for good. A members-only community is
  not public and joins only people a member has let in (`let_in`); its issues take the community's
  reader pass on every read, and a member enters once before acting. The pass goes only to an issue
  the community lists (`issuePass` in `services/contracts/glokiEngageCommunity.ts`): never send it on
  a link's word, and never create an issue when the community's answer is unknown. It keeps strangers
  out; it hides nothing from the nodes. Not audited. On a node: `tools/ibc-check/members-only.mjs`.
  Doors (22 Dec 2026, `CommunityDoor.sol`, `services/contracts/communityDoor.ts`): each member who
  invites to a members-only community has one door on their own node, and the invitation link names
  it. A refused newcomer knocks there as a guest; the inviter's menu shows the knock (red dot) and
  opens the let-in page. A knock lets no one in, only the owner reads knocks, the door takes no
  partners and is never public. Older invitations without a door still work by sending a link.
  Invitations (22 Dec 2026, later): making one is the member's approval, with their passkey, of one
  person for 6 hours since 31 Dec 2026 (`INVITATION_HOURS`; while it is open a stranger with the link can
  see member accounts and their nodes, and the invite words say so). The join address carries the
  invitation after the `#` too (`/identity/join#invite=…&k=…`, `invitePath`, `inviteCodeIn`): an old
  `?invite=` address still opens and is rewritten. The link carries a key after its `#` (never put it in a query, a log
  or a QR code); the newcomer signs their agent id with it (`accept_invitation`, `utils/invitationKey.ts`)
  and is in with no one at the other end. A second person with the same link knocks at the door.
  While an invitation is open anyone may be a guest, so a members-only community's deploy says its
  name alone and the rest goes in `set_up`: never add an argument there that strangers may not see.
  Communities from before (`sol/earlier/GlokiEngageCommunity.sol`, `COMMUNITY_BEFORE`) keep the door;
  never edit that file, or no one can join them. `tools/ibc-check/invitations.mjs`.
- **The list of verified people is not public** (2026-12-13; same doc): `GlokiVerification.sol`
  answers the whole list to verified people only (`get_status`), a signed-in person what concerns
  them (`get_mine`) and yes or no for ids they hold (`get_trust`), a visitor a count (`get_summary`).
  A newcomer asks through a verified person's link (`utils/vouchRequest.ts`). Do not add a read that
  lists people to anyone else, and keep what the hook read to the person who was signed in.
- **A contract used through guests alone defines `approve_partner` and answers false.** ibc-go lets
  anyone join as a partner otherwise, and a partner is sent the whole ledger and can stop the
  contract by going offline. Only communities have partners.
- **Pilot round** (2026-12-22; `docs/PILOT.md` is the source of truth, with its limits;
  `docs/PILOT_HOSTING.md` for running one): 15 to 25 members write, co-sign and choose one resolution with
  two secret ballots, approval and quadratic. A build mode, `VITE_APP_MODE=pilot` (`npm run dev:pilot`,
  `build:pilot`); its routes are in the full app too, never in the beta. Code: `src/services/pilot/` (screens
  import only its `index.ts`), `src/services/demo/pilot/`, `src/components/pilot/`, `src/pages/pilot/`,
  `src/i18n/pilot/`, `tools/pilot-research/`. Checks: `npm run test:pilot`, `npm run check:pilot-i18n`; on a
  node, `tools/ibc-check/pilot.mjs` and `pilot-ballot.mjs`. Not audited, not deployed. Keep these rules:
  a round is an ordinary issue, no new Solidity. A ballot goes sealed or is not sent (`sealedOnly`), so both
  boxes are needed. No request to the organizer's node may tell members apart: the round page's timed
  re-reads are the same for every member, and nothing is read because someone voted. Research stays off on
  the real layer until an approved consent text is in the build, and its form's address never comes from a
  round's settings. Its own site is `pilot2027.globaldemocracyinitiative.org`, published from a repository of
  its own with `VITE_BASE_PATH=/` (`tools/pilot-site/publish.yml`); `deploy.yml` stays the beta's.
  Any member can make a link that lets one person in (`makePersonalInvite`); its key stands after the `#` only.
  `VITE_PILOT_BOX_KEEPERS` names the two box keepers; never write a keeper's name in code or translations.
  A new round takes the one approved consent text in the build; there is none, so research is off
  (`researchOff.council.test.ts`).
  Every string in English, French and Swahili (`src/i18n/pilot/`). Never write "mandate",
  "DAO", "blockchain", "secure", "verified humans" or "first" about the pilot, nor that nobody can see a
  ballot: say "sealed until voting closes".
- **Design system**: `DESIGN_SYSTEM.md` — component patterns, spacing, typography, mobile standards. Reference when building UI.

## Key Patterns

- `FlowProps`: `{ instanceId, collaborationId, collaborationType, parentContractId?, stageKey? }`. Flow registry uses `context: 'collab' | 'initiative'` to separate flows shown in collab menu vs pipeline.
- `useFlowContract` hook (`flows/shared/useFlowContract.ts`): returns `{ contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry }`. Two modes:
  - **Per-user** (default): deploys a contract per user. Used by Collab flows.
  - **Shared** (`parentContractId` + `stageKey`): reads parent contract for stored sub-contract; joins if found, deploys and stores if not. Used for demo issues, so community members share one sub-contract per stage.
  - **Single-contract** (shared mode with a real parent, `isSingleContract`): resolves straight to the parent — a real issue contract holds every stage, so stage flows read and write it directly (through its creator's agent, `contractHosts.ts`).
  > **IBC-GO (2026-11-19):** a real issue is still one agreement, but split into a root contract plus
  > `Solutions` and `Decision` (the 24 KB EVM limit). Flows reach it through its adapter
  > (`initiativeAdapter` in `services/contracts/glokiEngageInitiative.ts`, registered in `contractHosts.ts`),
  > which maps the old method names onto the Solidity functions. Members use it as guests of the creator's
  > node; there's no `agent` argument.
  - **Resilience**: 30s deploy timeout, stale deploying recovery on mount, cancellation-safe. Diagnostic logs prefixed `[FlowContract]`.
- `flowContractsSlice` (`flows/shared/flowContractsSlice.ts`): localStorage-backed contract ID cache
- `preferencesSlice` (`store/slices/preferencesSlice.ts`): localStorage-backed starred/hidden community IDs, kept per agent id
- Profiles at `state.communities.profiles[publicKey]`; fields: `firstName`, `lastName`, `userPhoto`, `userBio`, `country?`
- Auth at `state.user.serverUrl`/`publicKey`
  > **IBC-GO (2026-11-19):** `publicKey` now holds the user's agent id (a checksummed `0x…` address), and
  > `serverUrl` holds their node. The profile map is keyed by the same id.
- **Issue pathway** (22 Dec 2026): an issue has one page (`pages/collaboration/IssuePage.tsx`) and a box saying what a
  person can do now, what comes next and who moves it on; feed cards only link to it. Issues from before 26 Dec 2026 have
  five steps (Problem, Causes, Solutions, Vote, Mandate; the Issues page browses four of them); new ones are short (next bullet). Eston's two answers, both A,
  are in `services/pathway/decisions.ts`: a solution needs a backer besides its writer, voting closes at a
  set time (later only, early only if all have voted) with results after you vote; and the starter may name
  co-authors who can move it on (passkey, cannot be undone). A vote records its rules and frozen ballot in the
  issue property `vote_plan`; **an issue without `vote_plan` keeps today's ballot**. Code:
  `services/pathway/` (rules and words), `services/contracts/issuePlan.ts`, `components/initiative/`,
  `hooks/useIssueSnapshot.ts`, `i18n/pathway/`. See `ARCHITECTURE.md` and `docs/FOR_OURI_seam.md`.
  (29 Dec 2026) **Is this vote over** has one answer: `resultIsOut` / `resultDueAt` / `hasClosed` in
  `services/pathway/plan.ts`, on the clock `voteNow()` (`voteClock.ts`: the device's, corrected with the date
  of the app's own site). Never compare a closing time with `Date.now()`. A secret plan with no linked ballot
  is never over: no vote was held, and an author can still set it up. A ballot that could not be read is
  `'unread'`, never "nobody voted" (`secretCount.ts`); a counted result comes from one reading. Lists watch
  the close with `hooks/useCloseWatch.ts`, the same reads for every reader. An open ballot is never sent
  after a kept close: the adapter's `allocate` checks it by `voteNow()` and passes `timeLeft` to `ibc.ts`,
  which closes the node's page when the time runs out (`services/approvalDeadline.ts`). A ballot carries no
  time, so a late one cannot be told afterwards. An open vote reads again after its ballot; a secret vote
  never does.
- **Result page: pledges, aim, review** (26 Dec 2026): a pledge, its updates and its changes are comments of the
  issue with categories of their own; every cause count and list skips them (`getComments`, `withoutPledges`). The
  reducer in `services/pathway/pledges.ts` says whose reply counts, because the contract takes any. No request per
  pledge: they come with the comments `useMandate` reads. A pledger is named only through `usePledges().nameOf`
  (they chose how), and never on paper or in the JSON. The aim and the review day are issue properties, one per
  change (`services/pathway/resultDates.ts`); the review day may move earlier or later, and every change shows. Only the
  pledger closes a pledge. Pledges of non-members stand in a fold and count nowhere (`usePledges().outside`). One `AgreeWithResult` per screen. See `ARCHITECTURE.md`.
- **Short pathway** (26 Dec 2026, [docs/SHORT_PATHWAY.md](./docs/SHORT_PATHWAY.md)): an issue with a `timetable` property is
  short: Problem (causes are named there), Solutions, Vote, then its Result. Never change an older issue's steps or add a
  timetable to one. The contract's five stages stay; use `pathStage`, `shortFormat` and `stageLabel` to name one. Pledges,
  their updates and changes are comments: every reader of causes must skip them (`getComments` or `withoutPledges`), and the
  reducer in `services/pathway/pledges.ts` alone decides what counts. A pledger shown as `member` or `first` is never named
  further on the page. `solutionFields.ts` is the only reader of `other:` and `now: `. All of it is an app rule, no contract
  change. Publish it to staging and main in one sitting and never roll either back past it: an older build lists a pledge as a
  cause, with its writer's name. Code: `services/pathway/` (`shortPath.ts`, `solutionFields.ts`, `pledges.ts`, `resultDates.ts`),
  `services/contracts/timetable.ts`, `components/initiative/`, `components/mandate/`; words `council.p|s|r.*`.
- **Who votes** (25 Dec 2026): in a members-only community, an issue raised from `MEMBERS_VOTE_FROM` on is
  voted on by every member on the list when the vote starts, recorded as a `v: 2` plan whose voters are the
  leading `listed` people of the community's own member list, in its order. Never sort that list on the way.
  A `v: 1` plan or none keeps verified members, for good; so do open communities and pilot rounds.
  `services/pathway/voters.ts` and `hooks/useVoters.ts` are the only place that says who may vote: never ask
  `ruleFor('vote')` on a real page. A result says how far it reaches (`components/mandate/ResultReach.tsx`):
  who could vote, how many of them are verified (as this device reads the list), who did, not binding. Never write
  that a community or the voters "decided".
- **No audit words, no to-do lists on screen** (1 Jan 2027, Eston): no page, share text or link preview says the
  code is or is not audited or checked by outsiders, and none claims it was. Say what is true today for the
  reader (what is not encrypted, what cannot be undone), never a list of work still to do. Code comments and
  docs may still say "not audited".
- **A result shows by itself** (27 Dec 2026, Eston): a vote that closes at a kept time (secret, or open with a
  fixed close) is at its Result for every reader once that time has passed; nobody publishes it. The ledger's
  stage stays `vote` (`set_stage` always asks for a passkey); the issue adapter and the demo layer answer
  `get_stage` with `shownStage` (`services/pathway/plan.ts`). A secret vote shows "counting" until its boxes
  have opened the ballots. Votes without a kept closing time still end by a mover's hand.
- **Joining never files a vouch request.** Only the person asks, on "Get verified". While fewer than four people
  are verified, one person at a time can be: the first vouch takes that one place, asking does not (since 31 Dec
  2026), and other people's requests wait. Only registering or the steward's reset frees it, never a decline. The
  steward sees a dot when the place has been held for a day (`services/stewardWatch.ts`); there is no automatic reset.
  The app frees the place with `free_place`, naming the person its page showed; ask `mustWait` before offering a vouch.
- **Letting a group in:** a group link carries the member's door and never a key; at most 20 people per
  approval, each ticked by hand, no "select all" (`components/community/WaitingList.tsx`).
- **Links and previews** (`vite.config.ts` `PREVIEWS`, `tools/site-pages.mjs`): one general card per site, and
  real pages for a few fixed addresses. Never a page per community, person, issue or result: it would name a
  members-only community to strangers. A link with a key (`#k=`) goes by copy or the share sheet, never inside
  a `wa.me` address. A members-only community's message has no title and no result (`utils/shareText.ts`).
  Short links (26 Dec 2026, `utils/shortLink.ts`): what the app gives people to send is `/i#…` (issue), `/r#…`
  (result), `/j#…` (invitation, its key inside) and `/v#…` (vouch request): the same ids as bytes after the `#`,
  turned back into the long address on the device before the app renders (`main.tsx`). No lookup, no
  shortening service. Never renumber its node table or change a layout; long links keep working.
- **"What Gloki keeps"** (`/identity/keeps`, `KeepsPage.tsx`): each sentence names the code that makes it true
  in a comment. Change that code, and check the sentence.
- **Reasons to come back** (26 Dec 2026): home opens with "For you" (`components/home/ForYou.tsx`): the
  reader's turns, what changed since their last visit (`services/homeSeen.ts`, kept per person in this browser,
  never sent) and open votes with one calendar file. It asks no more than the cards would. Under a result,
  authors post "What happened next" notes (`followup_*` issue properties, `services/pathway/followUps.ts`);
  the starter may add a co-author at the Mandate for that. Gloki sends no email or chat message; its only notices are push
  notifications, below.
- **Home screen and passkeys** (26 Dec 2026, `utils/homeScreen.ts`): on an iPhone or iPad the home screen icon
  keeps storage of its own, apart from Safari or Chrome (sign-in, waiting invitation, ballot papers). So the sign-in page
  and the pilot's invite page suggest the icon before this browser has had an account (`HomeScreenFirst.tsx`), the
  invitation goes along by copy and paste (`PasteLink.tsx` in the icon only ever loads this site: a link to it, or an
  invitation read out of a link with any host, which is never contacted), and "Stay in
  Safari" puts it away for good. Never make it a gate. On Android the icon shares the browser's storage: offered at the
  end of the welcome steps (`AddToHomeScreen.tsx`, `services/installPrompt.ts`). The manifest says `standalone` and has
  square 192 and 512 pixel icons; an icon already saved on an iPhone keeps its old picture until removed, and removing it
  deletes what it keeps. The sign-in page names where the passkey is kept and warns a phone with no screen lock (`PasskeyCheck.tsx`).
- **Push notifications** (26 Dec 2026, `docs/PUSH.md`; not audited): only in a build with `VITE_PUSH_RELAY` and
  `VITE_PUSH_RELAY_KEY`, never the pilot or beta. One mailbox per members-only community, keys from its pass
  (`services/push/`, `public/push-sw.js`, `tools/push-relay`; screens `components/push/`). A member's act sends
  one sealed code, no text; names show only if the person chose them. **Never send, ask or change anything
  because someone seconded, backed, approved or voted.** Message codes are append only. The relay is to run on node1
  beside a ballot box (Eston's choice): three sentences in the app say so and are true only there (`docs/PUSH.md`). `npm run test:push`.
- **Public pages and messages** (26 Dec 2026, `docs/MESSAGES.md`; not audited): behind `profiles` and `messages` in
  `src/features.ts`, off on the beta and the pilot. Both are opt-in per person. Contracts
  `PersonCard`, `Inbox`, `Conversation`, `Backup`; code `src/services/people/`, `src/services/messages/` (screens import only its
  `index.ts`), `src/components/messages/`, `src/i18n/people/`. Keep these rules: every guest of a contract is sent an
  event for every record, so these contracts emit nothing, return nothing from a write and never revert in a way that
  tells one guest about another. A first message shows only when both are in a members-only community. A changed key
  stops sending until the person taps "Keep writing". A block is told to no one. Never say messages are "secure" or
  that servers see nothing: they see who writes to whom and when. Two layers (27 Dec 2026): Matrix's Olm
  (`tools/olm-wasm`, built file committed, `build.sh --check`) inside ours. One device at a time. A session, the words
  and the place reached are stored in one transaction before anything is shown or sent; never put a device key
  or a session in the copy. Checks: `npm run test:messages`,
  `npm run check:people-i18n`; on nodes, `tools/ibc-check/messages.mjs` and `tools/messages-check/`.
- **Slow lines** (31 Dec 2026, release test S4-T4-2): the first list of a person's contracts carries every source.
  `contractsAsTheyArrive` in `services/ibc.ts` makes the client's `get_contracts` request itself and gives up only
  after 30 s with no byte arriving (`utils/idleLimit.ts`), error `slow-line`. When `@ouripoupko/ibc` changes, check
  that request against the client's (a test pins its address).
- **Dates:** home lists open votes at the top; an issue card names the closing time. A card of a secret vote never
  knows that its reader voted: same requests, same words. The calendar file (`services/calendar.ts`) of a
  members-only community names neither the issue nor the community.
- Words added by the council plan have keys `council.<letter>.*` in `src/i18n/council/`
  (`npm run check:council-i18n`, `npm run test:council`). The app starts in the phone's language on every site.
  `npm run check:i18n` checks every key in the app, those of `fr.ts` and `sw.ts` too; run it after any change of words.
- Country utilities: `src/utils/countries.ts` — 197 countries (ISO 3166-1), `getCountryByCode()`, `getCountryColor()`, `getCountryName()`, `getCountryFlag()`
- `SearchableSelect` (`components/shared/SearchableSelect.tsx`): reusable searchable dropdown

## Routing

```
/ → HomeView (cross-community overview; first-run users redirect to /welcome)
/stage/:stageId → StageFeedView (per-stage browse, driven by the global StageFooter)
/identity/* → IdentityView (communities, hidden, profile, join, verification/*, notifications, about, contact)
/create-community → CreateCommunityPage (full onboarding page)
/community/:communityId/* → CommunityView (feed, collab, collab/:collabId, chat, chat/:topicId, currency, members, identity, create-initiative)
/initiative/:host/:agent/:communityId/:initiativeId/* → InitiativeView → IssuePage (/discussion: the same page at Causes; /suggest, /collaboration: demo only)
/mandate/:communityId/:mandateId/* → MandatePage
/rounds → PilotLanding (the pilot build's /) · /invite?i=… → InvitePage · /create-round/:communityId → CreateRoundPage
/round/:host/:agent/:communityId/:roundId/* → RoundPage (write, draft/:draftId, talk, vote, result, thanks, organize)
/result/* → PublicResultPage (no sign-in; the pilot routes are not in the beta build)
/welcome/* → OnboardingFlow · /organization → OrganizationHome · /forum → ForumPage (beta build only)
```

Any of these accepts `?demo=true`; a page without a demo variant ignores it (status per path:
docs/DEMO_MODE.md).

## Deployment

- **Staging and main** (22 Dec 2026, `docs/STAGING_AND_MAIN.md`): the staging site is this repository's
  Pages site (`deploy.yml`, Actions → "Deploy the staging site", any branch, `build:staging`): every part and
  `?demo=true`. The main site is published from its own repository (`tools/main-site/publish.yml`, `main` only,
  `build:main`) and shows only what `src/features.ts` lets on, real network only. Both use the same network.
  New work: merge, staging from `main`, try it, then main. A change in `sol/` goes to both in one sitting
  (the node refuses joins made with another source). A push never deploys.
- Build settings: `.env` holds the required `VITE_APPLICATION_SERVER_URL` / `VITE_APPLICATION_AGENT`
  (the central application account); `.env.local` and the `github-pages` environment variables override
  them; `vite.config.ts` refuses to build without them. They are baked in at build time.
  > **IBC-GO (2026-11-19):** a third required setting, `VITE_APPLICATION_SETTINGS_CONTRACT` (the public
  > `ApplicationSettings` contract). `node tools/setup-application.mjs <node url> <key file>` creates the
  > account and prints all three settings, once per network. `.env` leaves the agent and settings
  > contract empty until the live node (ouri.gloki.contact) is set up, the next step now that the
  > migration is merged; use `.env.local` for a local node at `http://localhost:2611`.
- **Next deploy after 2026-12-31:** `ApplicationSettings.sol` and `GlokiVerification.sol` changed: only the founder
  the application account names starts the verified list, the first vouch (not asking) takes the one place, and what a
  guest writes there is limited. The list starts again. The steps, in order, are in `docs/FOR_OURI_seam.md`, section
  2026-12-31: first end every vote of verified members (`v: 1` or no plan) that a person must end by hand; run
  `tools/setup-application.mjs <node> <same key file> <founder's agent id>` (this version's tool: the one on main before it
  ignores a founder's id and `--reset`) and check that it prints "account: already registered" and "Forum: already deployed"
  (a mistyped key file makes a new account); publish staging with the new
  `VITE_APPLICATION_SETTINGS_CONTRACT`; the founder presses "Get verified" there (their node opens its page once, to trust the new sources); check that `get_verification` names that
  list and the founder's node; then publish main and the pilot site. People who used the app before see no badges until their node
  trusts the new source. Pilot rounds are not affected. Later, `tools/setup-application.mjs <node> <key file> --reset`
  takes the list out of the settings; everyone reloads before going on, the founder too, because an open page keeps using
  the old list. To change the founder, name the new one first, then reset. `becomeFounder` never takes up a list that was
  in use or that was closed to visitors: after a reset the list is a new one, or the same one again if the founder was alone
  on it with nobody waiting. The app cannot change the address of the founder's node: if it moves, reset and start a new list.
  **Rule for every new or changed contract source:** every string a guest can write has a length limit, and no read or
  write walks a list that strangers can grow. True of these two contracts; **not** of `Forum.sol`,
  `GlokiEngageInitiative.sol` and `GlokiEngageCommunity.sol` as they stand. `get_status` of the list holds for about 1,000
  verified people: page with `get_verified` and read `get_waiting` before then.
- **Next deploy after 2026-12-13:** `ApplicationSettings.sol` and `Forum.sol` changed (no partner
  joins). Run `tools/setup-application.mjs` again on the live node with the same key file: it makes
  new contracts from the new source and prints a new `VITE_APPLICATION_SETTINGS_CONTRACT`. The
  verification list then starts again, from the source that keeps it from strangers. Steps: `docs/FOR_OURI_seam.md`, section 2026-12-13.
  The community and issue sources changed too (the community's again on 2026-12-14, for ballot
  papers): communities and issues made before that update take no new people (the node refuses a
  join made for another source), and such a community can hold no secret vote. A person who trusted
  the app before an update gets one window from their node the first time they use a changed
  contract. For secret votes the build needs
  `VITE_BALLOT_NETWORK` among the `github-pages` variables (the workflow passes it on when set);
  without it the app offers none.
- The beta trim is a build mode (`VITE_APP_MODE=beta`, `npm run dev:beta` / `build:beta`), separate
  from `?demo=true`. Since 22 Dec 2026 it is no longer published (staging and main replace it). On a beta build, localStorage `gloki.fullApp` = `'true'` turns the whole app into the
  full app in that browser (the beta writes the key as `'false'` on first load; reload after changing
  it). A private switch, not access control (`src/appMode.ts`). Since 22 Dec 2026 a link from the full app
  (an invitation `/identity/join?invite=`, or any `/community/`, `/initiative/` or `/mandate/` address) sets it
  to `'true'` in that browser, so an invited person sees the community without the console.
- `public/404.html` handles SPA deep-link routing
- **A publish while a page is open** (22 Dec 2026, `src/services/appUpdate.ts`, `components/shared/UpdateNotice.tsx`,
  and a small script in `index.html` for the first load): a publish replaces every hashed file, so an open
  page asks for files that are gone. The page reloads once by itself, never when the person has typed text
  that is not sent, and never twice within five minutes; otherwise it shows a notice with a Reload button.
  A failed part is not proof of a publish (29 Dec 2026): the app asks the site for its index.html first and
  reloads by itself only if that names a newer build and the page on the screen is what did not load. While the
  site does not answer, or answers with an error, the page is never reloaded, not even by the button, and the words
  speak of the connection, not of an update. The first load alone, with nothing on the page yet, also reloads (once) when
  the connection comes back. A small part the page works without ends in `.catch(orNothing)`; a dialog's part stands in
  `<ErrorBoundary part>`. Keep these rules, in both places. It does not make publishing during a round safe: still never publish during one.
- **Production build runs `tsc -b`** — fix all TS errors before pushing
- Contracts are immutable after deploy — new methods only reach contracts deployed afterwards
- The real contracts live in `src/assets/contracts/` (`gloki_engage_*`, `digital_agent_contract.py`,
  `gloki_verification_contract.py`, `gloki_engage_application_settings.py`). Members don't join issue
  contracts: calls go through the creator's agent with the member's key as `agent`
  (`src/services/contractHosts.ts`).
  > **IBC-GO (2026-11-19):** the Python contracts named above are gone. The real ones are
  > `src/assets/contracts/sol/*.sol`: `DigitalAgent`, `ApplicationSettings`, `GlokiVerification`,
  > `GlokiEngageCommunity`, `GlokiEngageInitiative`, `Forum`. Community members are partners plus the
  > contract's own `enroll` list. Issues, verification, settings and the forum are used as guests, through
  > their host's node, signed by the member's own key. `contractHosts.ts` is now a registry of adapters.
  > Check contracts with `tools/ibc-check/` (README there) against a local node.
