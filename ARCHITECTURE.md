# Architecture

Companion to [CLAUDE.md](./CLAUDE.md) — the app's structure, flows, learnings, and known
limitations. (CLAUDE.md holds the stack, branch model, key patterns, routing, and deployment;
[docs/DEMO_MODE.md](docs/DEMO_MODE.md) the real/demo page structure; the design system is
[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).)

## Data layers

The app runs on two data layers, chosen **per page** by the URL ([docs/DEMO_MODE.md](docs/DEMO_MODE.md)):

- **Real** (the default): the user's own **ibc-go** node, through `src/services/`. `ibc.ts` is the one
  connection (the `@ouripoupko/ibc` client's `IbcApp`): the app has its own browser key. At sign-in
  the user trusts the app with every contract source it uses (`contractSources.ts`), in one approval
  on their node's page; from then on the node signs silently, and only the functions a source
  excludes (the ballot, a stake, a stage change, a vouch, a registration, and the calls that undo one of
  those) ask for the passkey. `api.ts`'s
  `contractRead`/`contractWrite` go through it, and through an adapter for initiative and forum
  contracts (`contractHosts.ts`). Real contracts are Solidity, in `src/assets/contracts/sol/`:
  `GlokiEngageCommunity.sol` (details, its own member list — members join as partners or guests and
  enroll — and references to its initiatives; created open or members-only, see
  `docs/FOR_OURI_seam.md` 2026-12-13), `GlokiEngageInitiative.sol` (every stage; a root plus
  two parts, `Solutions` and `Decision`, in one agreement; deployed by its creator on their node and
  made public — members read the public copy and become guests on their first write),
  `DigitalAgent.sol` (profile, public), `GlokiVerification.sol` (app-wide verified list, on the
  founder's agent, public; everyone else a guest), `ApplicationSettings.sol` (on the central
  application account, public; where the verification contract and the forum are) and `Forum.sol`
  (the beta's forum, on the application account). Every action is the signer's own (`msg.sender`).
- **Demo** (`?demo=true` — the flag decides, for every call): `src/services/demo/` — mock contracts in browser
  storage, fixtures, personas. The `community_contract.py`, `chat_contract.py`, `discussion_contract.py`,
  `concerns_contract.py` flows and the per-stage sub-contract registry described below run here. Where
  a section below says "on-chain", it means the demo layer's mock chain unless it names a real contract
  above.

## App Structure

**Navigation**: Global footer (`StageFooter.tsx`): fixed bottom "Browse by stage" bar with the **4 browseable stage icons** (Problem, Solutions, Vote, Mandate), navigates to `/stage/:stageId`, appears on all authenticated pages. **An issue has five steps** (Problem, Causes, Solutions, Vote, Mandate; 22 Dec 2026) and its own page; the browse bar stays four, so Causes (the `discussion` data stage) has no stage feed. On the issue page the bar is hidden under 1024 px, and the rail from 1024 px is headed "All issues, by stage". `HomepageMenu` (slide-out) provides access to Profile, Communities, Join, Create, About, Contact.

**Feeds** (community page, `StageFeedView.tsx`, `HomeView.tsx`): every issue is one `IssueCard`, a single link to its page, with no control inside (22 Dec 2026). The app lands on **HomeView at `/`**; first-run users redirect to `/welcome`. Back from an issue returns to the same card (`IssueCard.scroll.ts`), and old links open the issue page (`useOldIssueLinks`). Sample data is shown as an empty-state fallback only.

**Community** (`CommunityView.tsx`): Dark header with name, description, member count. No inline tab bar — all navigation through slide-out hamburger menu (Home, Create Initiative, Collab, Chat, Currency, Members, Identity & Trust, Share, Invite, Leave). Default view is the activity feed with "Community Activity" section header showing initiatives with stage badges.

### The issue page (22 Dec 2026)

`InitiativeView` → `pages/collaboration/IssuePage.tsx`, at `/initiative/:host/:agent/:communityId/:initiativeId` (`/discussion` is the same page, landing on the Causes heading). It replaced the cards that expanded in the feed, the dashboard and the separate discussion view. No contract changed.

**Before it mounts** (`IssuePage.access.ts`): where the issue is kept comes from the community's list, else the link. A members-only community's reader pass goes only to an issue the community lists; a stranger gets a members-only screen and nothing more is read. Nothing here joins or enters anything.

**Top to bottom on a phone:** app bar; the title (the only `h1`) with "{community} · Issue"; who started it; the problem text (two lines from Causes on); the five steps; the box; facts; this step's section; the earlier steps' rows. From a 56rem column the box and "About this issue" move to a 320 px side column. The page asks for a member's ballot paper (`BallotPaperNotice`), so someone who only ever opens issue links is on the next secret roll.

**Parts.** The page owns the frame; `IssuePage.slots.tsx` (`useIssueSlots`) places the rest.

| Part | Component | What it does |
|---|---|---|
| Steps | `IssueSteps` | "Step 2 of 5 · Causes"; opens to the five steps |
| Box | `initiative/nowNext/NowNextBox` | What this person can do now, what is true so far, what comes next and who moves it on. A view over `services/pathway/progress.ts`. For those who move it on: the move button with its warnings (`moveEffects.ts`, `MoveOnPanel`), dates, "Start the vote" (`StartVoteSheet`), share messages |
| Facts | `IssueFacts`, `nowNext/MoversLine` | What the issue is about; who can move it on |
| Problem | `stages/ProblemEngage` | Second it / Not for me, seconders named, the threshold in numbers; "Edit the problem" (`EditIssueSheet`) until someone other than an author answers |
| Causes | `CausesSection` | Add a cause; Agree / Disagree with both counts; net order; closed from the Vote on. Cause text cannot be edited |
| Solutions | `TopCausesPanel` ("Main causes"), `SolutionsSection` (`stages/SolutionsBoard`) | Add in a full-screen sheet; back; "Check its effects" |
| Vote | the ballot flow (`QVFlow`, `VoteBar`) | See below |
| Mandate | `MandateSection` | The result in short: the winning solution, "I agree with the result" as a plain count, how many pledges are open, and the link to the result page |

Earlier steps are context rows (`IssueSection` with `contextRow`), read-only: "This step is closed. You can still read it."

**What changed in the flows** (rules in `services/pathway/`, choices in `decisions.ts`):
- **Moving on** is a step at a time, with a passkey, from the box. Those who cannot move it see who can. The starter can name others who also can (`add_co_author`, a passkey each time, cannot be undone).
- **Short pathway** (26 Dec 2026, [docs/SHORT_PATHWAY.md](./docs/SHORT_PATHWAY.md)): an issue with a `timetable` property shows Problem, Solutions, Vote and then its result, runs by those dates, and names causes at the Problem step. The contract's stages do not change. An issue without it keeps five steps, for good.
- **Vote.** Starting it writes `vote_plan`: the rules in force, the closing time (5 days by default, at least 24 hours) and the ballot, frozen. Under Eston's answer A a solution needs a backer other than its writer; the vote closes at its time, can be moved later, and ends early only when everyone who can vote has; results show after a person votes. A vote with nothing on the ballot cannot start. A vote started without a plan (the running TEST vote) behaves as before (`legacyBallot`). Who may vote comes from the plan through `services/pathway/voters.ts` and `hooks/useVoters.ts`: a `v: 2` plan names the members on the list at the start, any other plan verified members (25 Dec 2026). "Send my vote" sits in one bar; who can see an open vote is said once above it.
- **Mandate.** A record: how it was decided, how many could vote and did, "not binding". The counts are written in `stage_log` when the vote ends.
- **The result page** (26 Dec 2026, `/mandate/:communityId/:mandateId`, `components/mandate/MandateDocument.tsx`): one sheet, in print order: the result and the problem, "What will you do with it?" (`RespondBlock`: agreeing, one tap and no promise, apart from pledging), who took part (`tookPartLines`) with how the vote went folded under it, what we will count with its aim and the counts pledgers reported (`CountSection`), the steps with who pledged each, pledges, what happened next, the review day (`ReviewSection`), organisations, and the line to quote it by. `useMandate` reads the issue once and `usePledges` is held by the page. Paper has no pledger's name, words or counts, only how many pledges are open. A vote with no winner shows only that line and how the vote went. The old targets panel (`RatificationPanel`), the conviction control (`ConvictionStaking`), the sample adoption block (`AdoptionFramework`) and `useLiveBackers` were removed on 27 Dec 2026; git has them. Saved targets (`mandate_ratification`) still show.
- **What happened next** (26 Dec 2026): under the result, authors post short dated notes (`components/mandate/FollowUps.tsx`, one issue property each, `services/pathway/followUps.ts`). The starter may add a co-author at the Mandate for this. Gloki tells nobody; the author can pass the news on.
- **Home's "For you"** (26 Dec 2026, `components/home/ForYou.tsx`): the reader's turns (the cards' own lines, read for the issues home shows and the six open votes that close first), what changed since the last visit (`services/homeSeen.ts`, this browser only, per person; a reload or a return within half an hour is the same visit), news on results, and open votes by closing time with one calendar file for all. "Nothing needs you now" only when every list and every open issue was read, and never while an issue is at a secret vote: home cannot know who voted, so the line is withheld from everyone alike.
- **Secret ballot:** the protocol and its reads are unchanged; only words and layout around it.

### Live updates, drafts and new items

- **One snapshot per issue** (`hooks/useIssueSnapshot.ts`): words, stage, roles, tally and properties, shared by the page and the box. A spinner only on the first load; a failed read keeps the last good values and says when they were read.
- **Debounce:** `useContractSync` calls once, 300 ms after a burst of writes and never twice within a second (`services/liveSync.ts`). A page that moves the issue holds its readers during the move and reads once after it.
- **Shared and kept reads** (`services/ibc.ts`): identical reads share one request for 2 s; a read of one part of an issue is kept through writes that cannot change it (`services/contracts/issueWrites.ts`), up to 5 minutes and only while the event stream is open and unbroken. While the stream is down it is retried after 1 s, 2 s, then every 3 s.
- **Catch-up** (`catchUp: true`, for lists that must see others' new items): the event stream reopens, the tab returns after 30 s or more hidden, the browser comes back `online`, or the 60 s re-read. Never set it for a secret ballot's read, which keeps its own rhythm (`useSecretVote`). Home and the Issues page catch up as well (`useAllInitiatives`): the communities' lists, every issue's step, and the cards' snapshots, the same reads for every reader. They also follow the communities' own writes, so a new issue shows on an open page.
- **A node that is off or slow** (`services/issueReads.ts`): a list waits 10 s for each issue, then shows the others; home and Issues say "Some issues did not load" with "Try again", and a later answer is still taken.
- **The person's own node away or silent** (`services/ibc.ts`): opening it is given up after 20 s, the list of contracts after 30 s, a read after 60 s. A write, deploy, join or leave waits 15 s for the event stream and is then not sent at all; once sent, it waits 150 s (a join 120 s), and a write with no answer says that nobody knows. No limit runs while the person approves on their node. While any of them is on its way the page is not reloaded by itself for a new version (`writeStarted` in `services/appUpdate.ts`). A kept session that finds its node away shows `ResumeFailed.tsx`, not the sign-in page: "Try again", and once by itself when the browser is online again.
- **Steps that change without an event**, the same reads for every reader: a vote with a kept closing time is read again just after it, then each minute until it has turned (`services/pathway/closeWatch.ts`; `useCloseWatch` for the lists, `useIssueSnapshot` for the page); a new issue without dates after about 5, 15 and 45 s, because its starter's app writes them just after it is listed (`services/pathway/listRereads.ts`, `useListRereads`, shared by the lists and every card).
- **Readers who hold nothing** get no events. The issue page on screen re-reads every 60 s while visible, and stops once the reader's node holds the issue. Nothing joins to get updates, which would tell the issue's node who reads. A page that shows a vote planned as secret looks for its ballot by itself, every 30 s until an author has set it up and once just after the planned close, the same for every member (`useSecretVote`).
- **A new stage** shows in the box at once ("Just now: … moved this issue to …") while the content below stays until the reader taps "Show {stage}".
- **New items wait** (`useHeldBack`, `NewItemsPill`): other people's new causes and solutions sit behind "New causes: 2 · Show"; your own show at once.
- **Drafts** (`useDraft`, `services/drafts.ts`): a form's text is kept in `sessionStorage` under `gloki.draft.{issueId}.{form}` across a remount or reload in the same tab, and forgotten once sent. Closing a form that holds text asks first (`DiscardDraftDialog`).
- **One status region** per page speaks live changes politely, one message per burst.

**Identity** (`IdentityView.tsx`): At `/identity/*`, default `/identity/communities`. Communities list (two states: the real list, `Communities.tsx`; the seeded demo communities at `?demo=true`, `Communities.demo.tsx`) with "Your Communities" title/description, single-column cards with description, member count (Users icon), mandate count (ScrollText icon), star/hide controls (high-contrast buttons), and "Create a community" dashed card linking to `/create-community`. Profile page with identity info hints. Join page with tutorial text. About, Contact pages.

**Create Initiative** (`CreateInitiativePage.tsx`): Full onboarding page at `/community/:communityId/create-initiative`. The short pathway's steps, then the form (title, description, sources, countries, how long it takes). Works on the demo too since 26 Dec 2026. Replaces the old `CreateInitiativeDialog` modal.

**Create Community** (`CreateCommunityPage.tsx`): Full onboarding page at `/create-community`. Explains communities, features, then form (name, description). Replaces the old `CreateCommunityDialog` modal.

**Identity & Trust** (`IdentityTrust.tsx`): Dedicated page at `/community/:communityId/identity`. QR-based identity verification, ID cards, sharing. Extracted from Members page.

**Collab**: Template-based workspaces via `CollaborationPage`. Navigates from community collab tab to `/community/:communityId/collab/:collabId`. Templates in `collabTemplates.ts`. Per-user contracts.

**Chat**: `ChatTopicList` + `ChatTopic` in `community/chat/`. On-chain via `chat_contract.py` using `useFlowContract` shared mode (`stageKey='chatContractId'`). Topics and messages persist across sessions and sync across community members. Light polling (10s list, 5s topic view) for liveness. Optimistic send with rollback. `ActivityHub` preview card reads the chat contract read-only — it does not auto-deploy.

**Currency**: Balance display, send payment, median-voted mint/burn preferences. Explainer card at top. Single-column card layout.

**Public pages and messages** (26 Dec 2026, behind `profiles` and `messages` in `features.ts`, off on the main site): `PersonPage`
shows what a person chose to publish; `/identity/messages` holds requests, conversations and settings. Each person has a
public `PersonCard` and an `Inbox` on their own node; a `Conversation` is deployed on the node of whoever accepts, with the
other as its one guest. Text is encrypted on the device, by Matrix's Olm (`tools/olm-wasm`) inside a layer of ours; one
device at a time reads, and a `Backup` contract holds an encrypted copy for those who chose one. Design, formats and limits: [docs/MESSAGES.md](docs/MESSAGES.md).

## Flows

**Blockchain-backed** (contract methods match Python ↔ TypeScript):
1. **ProblemVoteFlow** — upvote/downvote with tally + threshold progress bar
2. **DiscussionFlow** — threaded comments, participation threshold. Contract: `discussion_contract.py` (shared via community `stage_contracts`).
3. **ApprovalFlow** — proposals + approve/withdraw + country-segmented results
4. **QVFlow** — proposals + credit allocation + sqrt voting + results
5. **ConvictionStaking** — removed 27 Dec 2026 (the result page's "I agree with the result" replaced it). `convictionApi.ts` and the demo's conviction contract remain.
6. **ConcernsFlow** — raise concerns, propose resolutions, author resolves (removed from pipeline UI, component retained). Contract: `concerns_contract.py` (timestamp-keyed, no counters).
7. **ModificationSuggestions** — suggest changes to title/description, community votes, original author accept/reject. Used in Discussion (Stage 2) and Proposals (Stage 3). Contract: `modification_contract.py`.
8. **Chat** — community topics + messages. Contract: `chat_contract.py` (shared via community `stage_contracts`). See Chat under App Structure.

**Local (in-memory)**: Document, Q&A, Roles, Scheduling, Taskboard — keyed by `instanceId` (next targets for on-chain migration)

**AI Tools** (`components/shared/AITools.tsx`): `ShowInMyLanguage`, the demo's "show in my language" toggle over seeded translations (no AI call).

**Shared UI**: `EarthFlag` (`components/shared/EarthFlag.tsx`) — International Flag of Planet Earth SVG (flower of life pattern), used in `PageHeader` as logo.

## Architecture Learnings

- **Flow components are reusable across contexts**: `QVFlow` and `ProblemVoteFlow` are placed by the issue page's sections. Feed cards hold no flow: they link to the page (22 Dec 2026).
- **Shared contract mode is the standard for initiative flows**: All initiative stage flows use `parentContractId={collaborationId}` + `stageKey` to share one contract per stage across all community members. Per-user mode is only for Collab workspaces.
- **Community-hosted sub-contracts**: `community_contract.py` exposes generic `register_stage_contract(stage_key, contract_id, address, agent)` + `get_stage_contract(stage_key)` so communities host arbitrary sub-contracts without needing the community contract to know about them in advance. Used by Chat and (from initiative parents) Discussion. No allowlist — any `stage_key` is accepted.
- **Read-only sub-contract access**: `resolveInitiativeStageContract` (in `services/contracts/initiative.ts`) is generic despite the name — it calls `get_stage_contract` on any parent. Use it when you want to *read* a sub-contract without triggering the full `useFlowContract` deploy path (e.g., `ActivityHub` chat preview).
- **Gloki contracts re-run `__init__` on every invocation AND disallow writes during read calls**: never do `if not self.counter.exists(): self.counter['x'] = 0` in `__init__` — it will 500 on the first read. Prefer `timestamp()`-keyed IDs over counters (pattern: `discussion_contract.py`, `chat_contract.py`, `concerns_contract.py`).
- **`deployContract` return value handling**: Returns either `{ id: string }` object or a plain string. Pattern: `const id = (response as { id?: string }).id || (response as string)`.
- **Optimistic UI pattern**: Snapshot state before async write, update UI immediately, rollback on error. Used in ProblemVoteFlow, StageFeedView inline voting, and ChatTopic message send.
- **Route sub-views via pathname check**: `InitiativeView` checks the path for `/discussion` (the issue page, at Causes), `/suggest` and `/collaboration` (demo only). No extra route entries needed since the parent route uses `/*` wildcard.

## Known Limitations

- **Collab contracts are per-user** — need shared mode (like Pipeline) to be truly collaborative
- **Collab Document / Taskboard / Q&A / Roles / Scheduling** — still in-memory; ephemeral on refresh, not shared across users. Migrate to on-chain using the Chat/Discussion template (`useFlowContract` shared mode + stage_contracts registration).
- **The issue page cannot enforce its rules**: any author can rewrite `vote_plan`; the contract takes ballots at Vote whatever the closing time says; it does not know who is a member. See `docs/FOR_OURI_seam.md`, the 22 Dec pathway section.
- **Test data seeding** — auto-seeds 5 initiatives in communities with "test" in name on first load
- **Top 3 carry-over** from Proposals → Vote not yet implemented
- **Old communities can't host Chat/Discussion sub-contracts** — any community deployed before `register_stage_contract` was added silently no-ops. The `useFlowContract` shared mode shows the "feature isn't available on this community" error card in those cases. Fresh communities work.
- **`chat_contract.get_messages` is O(N)** — scans all messages, filters in Python. Fine at community-scale; add a per-topic index if it bites.
- **Activity/quorum thresholds use raw member count** — current 67% / 33% thresholds operate on total community members, not "active" members. No last-seen tracking yet.
- **Modification Suggestions author-decide**: `originalAuthor` prop not yet wired — author accept/reject buttons won't show until initiative contract stores author in details
