# FOR OURI — Contract Seam Hand-off

This is the single source of truth for the contract methods and fields the UI relies
on: what a page's demo variant does on the demo layer (`src/services/demo/`), and what
its real variant needs from a real Python contract. Since the trunk `unified`
(2026-10-29), both live in one app, per page: `/page` is real, `/page?demo=true` is the
demo variant ([DEMO_MODE.md](DEMO_MODE.md)). The addenda below were written in the
two-branch era (`ui` = stubs, `server-side` = real); where an addendum says "on `ui`" it
means the demo variant, and "on `server-side`" the real one. Each addendum marks what has
been built for real.

## The one rule that must not break

UI contract **method names and field names MUST match Ouri's real contract
exactly** — `add_proposal`/`proposal_id`/`get_results`/`get_proposals` etc. The
words "solution" and "mandate" are **presentation vocabulary only**; the wire
names stay `proposal`. (e.g. the add-solution popup calls `add_proposal`.)


## 2026-12-31: who starts the verified list, who takes the one place, and limits on what a guest may write (`ApplicationSettings.sol`, `GlokiVerification.sol`, source changed)

**Why.** Both contracts took text of any length from any guest. Enough long entries made the public
read of the settings, and from four verified people on the read of the list, run out of gas, and past
a few entries the owner's reset ran out too. No names and no votes were readable this way:
verification would have stopped. Three reviews of the first repair then found that, right after a
deploy or a reset, any stranger could still decide where the list is; that while fewer than four are
verified a script could hold the one place for ever; and that 100 free accounts could hide a real
request. Found on a local node; nothing of the kind was seen on the live network. These contracts
cannot be changed later without starting the list again, so all of it is in this one change. Not
audited. Every earlier signature and every rule about who reads what is kept.

**`ApplicationSettings`: only the named founder starts the list.**

- `set_founder(address)`, the application account only. `get_founder()`, public: the zero address
  while nobody is named.
- The first `register_verification` (no list recorded, also after `reset_verification`) is taken from
  the founder alone: "Only the named founder can start verification". While nobody is named, nobody
  can start it. So the first host, the one the app reads from, is always the founder's.
- Afterwards the agent who started the list may change their own node's address, by the same call with
  the same id. Everyone else is refused ("Only the founder's node holds the list"), and another id is
  refused as before. The list takes no partners, so no other node ever holds it: there is one host
  entry, or none.
- Naming another founder while a list is recorded changes nothing about it. It counts at the next
  start, after a reset. A reset keeps the name.
- `server` at most 200 bytes, `contract_id` at most 100 ("Too long"). `set_forum`: id at most 100.

**`GlokiVerification` while fewer than four are verified: the first vouch takes the one place, asking does not.**

- Anyone may ask any verified person at any time (`request_vouch`), also while someone else is being
  verified. Asking makes nobody the candidate.
- The first `vouch` for a person makes them the candidate. Until they register or the steward resets
  them, a vouch for anyone else is refused ("Someone else is being verified right now"). Other
  people's requests stay as they are and can be answered once the place is free.
- `get_summary`'s `candidate_taken` and `get_mine`'s `candidateTaken` say that someone holds a first
  vouch; `candidate` that it is the reader. `candidateSince` is the time of that first vouch.
- `decline_vouch` never frees the place: a candidate always has a vouch, so the steward decides.
  Someone who was declined and is then vouched for after all is the candidate and can register.
- `reset_candidate` drops the candidate's requests and vouches and frees the place. Nobody else's
  requests change. They may ask again.
- New: `free_place(address expected)`, the steward only, does the same for one named person. If somebody
  else has the place by now ("Someone else holds the place now"), or nobody ("Nobody holds the place
  now"), nothing changes, so a late tap cannot drop a new candidate. The app uses this one, with the
  person its page showed, and the node asks for the passkey each time, as for `reset_candidate`.

**Requests, in every phase.**

- A node's address at most 200 bytes, a profile id at most 100 (constructor, `request_vouch`,
  `register`). One person asks at most 50 people at a time ("You have asked as many people as you
  can"). New: `withdraw_request(approver)` takes back a request that is waiting or was declined, and
  makes room for another; not one that was answered with a vouch ("This person has vouched for you").
- A verified person reads the newest 100 requests that wait on them, in the order they were made, and
  always the candidate's. Asking again makes a request the newest and moves nobody else's, so a real
  person whom strangers have buried is seen again.
- There is no cap on how many requests wait on one approver, on purpose: strangers could use it to
  keep a real person out. No read or write walks a list that strangers can grow.
- New reads for verified people only: `get_verified(from)`, `get_vouches(from)` and
  `get_requests(approver, from)`, 100 a page (the last in no order), `get_asked(requester)`, and
  `get_waiting()`: the same requests, in the same order, as `get_status` gives the reader, alone, so a
  verified person can still see who waits on them when `get_status` has grown too large to answer. The
  app does not call any of them yet. **`get_status` still returns everyone verified and holds for about 1,000
  people.** Measured in the node's EVM library: with addresses of the usual length and four vouchers
  each it ran out of gas between 2,200 and 2,600, with the longest addresses between 1,200 and 1,600,
  and with 50 vouchers each between 400 and 600. The app must page with `get_verified` and read
  `get_waiting` before then.

**Deploying it.** In this order, in one sitting:

1. End every vote of verified members that a person must end by hand and that is still at the Vote,
   also one that people think of as over: those with a `v: 1` plan or none, in open communities and
   on older issues. Ended after the switch, such a vote records for good that hardly anyone could
   vote. An open or secret vote of verified members that still runs has no voters until people are
   verified again, so let none run.
2. On the node: `node tools/setup-application.mjs <node url> <the same key file> <founder's agent id>`.
   Use the tool of this version: the one published on main before it ignores a founder's id or `--reset`
   and does an ordinary run. Check that it prints "account: already registered" and "Forum: already
   deployed". If it says "made a new key", the path of the key file is wrong and it has made a new, empty
   account: do not use the settings it prints.
   The founder finds their agent id on their profile page in the app. Same account, the same forum
   (its posts stay), a new `ApplicationSettings` and so a new `VITE_APPLICATION_SETTINGS_CONTRACT`. The
   tool reads the founder back unsigned and says who may start the list, or that nobody can. Copy the
   id with its capital letters: they are its check, and the tool warns when there are none.
3. Set the new value for staging, main and the pilot site. Publish staging.
4. The founder presses "Get verified" there ("For the project team") and sees that they are verified. At
   this first press their node opens its own page once, to ask them to trust the new sources.
5. Check with an unsigned `get_verification` that the settings name that list and the founder's node
   (running the setup tool again, with nothing after the key file, prints both).
6. Publish main and the pilot site, and check the value in each published site: one left on the old
   value keeps showing the old list, which people could still join.

**Starting the list again later.** `node tools/setup-application.mjs <node url> <key file> --reset` takes
the recorded list out of the settings and does nothing else; it prints what it did and reads it back
unsigned. It cannot be undone: in a page loaded after it nobody is verified until the founder presses "Get
verified" again. **Everyone reloads first, the founder too**: a page that was open keeps showing and using
the old list until it is reloaded, so the founder finds no button there, and a request, vouch or registration
made there goes to the old list and is lost. To change the founder, name the new one first (the same command with their
agent id in place of `--reset`), then reset; the other way round the old founder could start in between.
While a list started by someone else is recorded, the tool says that the new name counts only after a
reset. The founder's button never brings back a list that was in use: `becomeFounder` takes up a list this
person deployed earlier only if it is of today's source, visitors can still read it, nobody else is on it or
waiting, and it lists them under the node and profile they have now; otherwise it deploys a new one. So
after a reset, or with a new `ApplicationSettings`, the list is a new one, or the same one again if the
founder was alone on it and nobody else was waiting (a request the founder had declined stays declined
there, and that person may ask again). This deploy always makes a new one, because the list's source changed.

**The founder's node moves.** The contract lets the founder change the address recorded for the list, but
neither the app nor a tool offers it. Until then the app reads the list at the old address. The way out today
is a reset and a new list.

**What people notice.** The list of verified people starts again, and nobody is told so: tell the ones
who were on it. The first four are verified one at a time, each with a vouch from everyone verified so
far. People who used the app before see no badges and no "k of m members are verified" until their own
node trusts the new source: it asks them once, the first time they do something on "Get verified". Until
people are verified again, open communities and older issues (`v: 1` or no plan) have no voters, and on
their results nobody can agree or pledge; a result's "Verified: k of m" is read live, so it falls and
comes back. **Pilot rounds are not affected**: a member votes there with a ballot paper, verified or not
([PILOT.md](PILOT.md)). Communities, issues, the forum and ballots are not touched. A member letting in
someone who asked a different verified person to vouch no longer learns that person's name from the
list: the page uses the name in the link, or says "Let them in".

**In the app.** "Get verified" and the request page say when nobody is verified yet. The founder's
button asks the settings first and tells anyone else why it is refused, before anything is deployed.
While someone else holds the place a person can already ask, and a verified person sees that they can
say yes later, on the let-in page too. The menu's dot and number count the requests a person can say yes to
now, and the steward's "held for more than a day" comes before them. "Ask again" is offered after an hour without an answer, "Take back" at 50 requests. Each
new refusal has its own sentence in English, French and Swahili (`services/errorText.ts`).

**Still open.** `Forum.sol`, `GlokiEngageInitiative.sol` and `GlokiEngageCommunity.sol` take text without
a length limit from guests or members; changing the forum's source would start the forum again.
A refused call is still recorded by the node, whatever its size, and every write is sent to every guest.

- **The first people decide.** While fewer than four are verified, one verified person who will not vouch,
  or who keeps vouching for a throwaway account, can hold everyone up. The steward's reset does not help
  for long, because that person can give the place away again at once. The only way out is the owner's
  reset and a new list. So the first three people after the founder should be chosen with care.
- **Nothing is taken back.** Nobody can be removed from the list and no vouch can be taken back. This is
  unchanged from before.
- **Requests can still be pushed out of view.** A hundred free accounts can push a request out of an
  approver's view until the person asks again, which the app offers after an hour. The contract lets a
  verified person look up one asker (`get_asked`) and vouch for a request that is out of view (`vouch`);
  the app has no way yet to open a request by the asker's id.
- **Each request names a node, and the app contacts it.** To show a name, the app of a verified person
  reads the profile at the node address given in each request it shows. Whoever runs that node sees the
  reader's network address and when they looked, and one that never answers delays the names.
- **`free_place` names a person, not a turn.** A tap from a page that is out of date is refused when somebody
  else holds the place by now, but if the same person lost it and holds it again, it frees their later turn.
  They can ask again.
- **The settings cannot tell whether an id is a list.** A founder who calls `register_verification` by hand
  could record an id that is not one. Only the owner's reset corrects that. The app deploys the list itself
  and records that id.

Check: `tools/ibc-check/verification.mjs` (117).

## 2026-12-29: after the voting bug hunt, no contract or node change

`get_config` of an issue with a secret vote (app adapter) also returns `count` (`'unread'` when the ballot
did not answer, `'unusable'` when asking again would not help), `roll`, `cast`, `counted`, `spoiled`,
`results` and `missed` (this device's own ballot, from its own storage), all from one reading. For an open
vote it returns `by_itself`. `get_stage` answers `mandate` once a kept closing time has passed, though the
ledger still says `vote`.

Two app-side fields came in during the review:

- `vote_plan` of a new vote of verified members (`v: 1`) now carries `couldVote`: how many could vote when it
  started, when the starter's app knew it. An open vote's result reads it (`ResultReach`); an older plan without it says "not recorded".
- `castSecretVote` can also answer `'closed'`: every ballot box that answered said the poll is closed, so
  the ballot is not sent again.

**Wishes for a future contract or client version. They ask nothing of you now.**

- An open ballot with a time: `Ballot` with a timestamp, or `allocate` refusing after the kept close.
- In the client, `approve` with a deadline, or giving back its window.
- A contract that refuses to change `vote_plan` once the issue is at the Vote, and `secret_ballot` once it
  is set.
- The gas limit of an unsigned `get_vote`: with 250 ballots it ran out at 4,120 voters (3,120 passed).

## 2026-12-27: a result shows by itself, no contract or node change

Eston: after a secret vote closed and was counted he still had to press "Publish the result". Now an
issue whose vote closes at a kept time (a secret vote, or an open one with a fixed close) is at its
Result for every reader once that time has passed. Nobody writes anything at the close.

- The ledger's stage stays `vote`. `set_stage` is in the issue source's `exclude` list (it always asks
  for a passkey), so the app cannot move it on by itself, and it does not need to.
- The issue adapter (`glokiEngageInitiative.ts`) and the demo layer answer `get_stage` with
  `shownStage(stage, properties)` (`services/pathway/plan.ts`); an open vote's `get_config` says
  `closed` from then on. Every screen follows, as before, from that one read.
- A secret vote's `get_config` now also says where its count stands (`count`: `out`, `counting`,
  `failed`) and how many were on its roll (`roll`), so the result knows who could vote without the
  `stage_log` entry a mover used to write.
- Limit: an open vote's contract still takes a ballot after the closing time from a client that skips
  the app's checks (the contract keeps no closing time). Before, the same was true until someone
  published. A vote with only a planned close, or none, still ends by a mover's hand.
- A members vote's result also says how many of the people who could vote are verified, read from
  the verification list as the reader may (`get_trust` for ids they hold). Nothing new is asked of it.

## 2026-12-26: public pages and messages (`PersonCard.sol`, `Inbox.sol`, `Conversation.sol`, `Backup.sol`, new)

Four new contracts, no change to any old one. How they are used, the limits and the checks:
[MESSAGES.md](./MESSAGES.md). Sources in `services/contractSources.ts` (`PEOPLE_SOURCES`), in
`TRUSTED_SOURCES` only in a build that shows the parts. All are used by the owner and guests; all answer
`approve_partner` with false; no write returns a value and none emits.

No function of the four is on an `exclude` list, `set_messages` included: the node's page would show
2,500 characters of hex nobody can judge, a passkey does not stop a dishonest node, and readers are
protected by the key each device pins and the warning when it changes.

| Contract | Functions |
|---|---|
| `PersonCard` (public, no guests) | `set_page(text, urls)`, `set_messages(record, box, next, deviceRecord)`, `set_device(next, deviceRecord)`, `put_notes(next, sealedNotes)`, `get_card()` (anyone), `get_notes()` and `get_device()` (owner) |
| `Inbox` | `introduce(data)` (never reverts), `set_open(on)`, `get_state()` and `get_intros(from, limit <= 20)` (owner) |
| `Conversation(peer, thread, epoch1, first)` | `send(seq, envelope)`, `new_epoch(n, record)`, `get_state()`, `get_epochs(from, limit <= 4)`, `get_messages(from, limit <= 50)` (the two) |
| `Backup(key)` (no one joins) | `add(index, chunk)`, `set_open(on)`, `get_state()`, `get_chunks(from, limit <= 10)` (owner) |

`from` counts from 0 in all three paged views (slots in the inbox, so order by `serial`; arrival order in a
conversation). The client returns a view with several outputs as an array in their order, and `uint64`
values as decimal strings.

**A guest sees every record's event** (action, result, selector, revert text, state root), not only its
own calls'. The comment in `CommunityDoor.sol` and the Doors section below say otherwise; that source is
not edited, since a changed source would stop newcomers joining the doors already made. A door's guests
see that others knock, not who or with what.

## 2026-12-26: the short pathway, no contract or node change

New issues can carry one more property, `timetable` (JSON `{ v: 1, kind, agreeBy, solutionsUntil, voteUntil }`,
times in ISO 8601), written with the existing `set_property` (silent, authors only) and read in `get_properties`.
Such an issue shows three steps; see [SHORT_PATHWAY.md](SHORT_PATHWAY.md).

- **Two `set_stage` calls in a row.** "Open solutions" moves `problem` to `discussion` and then to `proposals`,
  under one hold, each with the passkey. An issue left at `discussion` is a normal state: members add and back
  solutions there, and the app offers to make the second call later.
- **Causes are written at the problem stage** (`add_comment`, `vote_comment`), and solutions may be added and
  backed at `discussion`. The contract already takes both. Please tell us before that changes.
- The contract checks none of the dates or the agree rule, and any author can rewrite the property.

## 2026-12-26: pledges, updates, aim and review date on a result, no contract or node change

A result page (`/mandate/:communityId/:mandateId`) now takes pledges. Everything is written with methods the
issue contract already has (`add_comment` with a category, `set_property`); **no file in `sol/` changed**.

**Three comment categories** (`services/pathway/pledges.ts`), the comment's `text` being this JSON:

- `pledge`, a top-level comment:
  `{ "v": 1, "part": 0, "text": "…", "scope": "…", "cond": "…", "by": "2027-03-01", "every": "3m", "show": "full" }`.
  `part` is the step's index in the winning solution's list, or -1 for the result as a whole; `scope` and
  `cond` may be missing; `every` is `1m`, `3m`, `6m` or `once`; `show` is `full`, `first` or `member`.
- `pledge-update`, a reply to a pledge:
  `{ "v": 1, "status": "underway", "text": "…", "count": "…", "link": "https://…", "logged": true }`.
  `status` is `done`, `underway`, `stuck` or `notstarted`; `count` and `link` may be missing; `logged` is there
  only when the starter or a co-author writes it for the pledger.
- `pledge-change`, a reply to a pledge: `{ "v": 1, "kind": "date", "to": "2027-04-01", "why": "…" }`.
  `kind` is `date`, `pause` or `end`; `end` has no `to`; `why` may be missing.

These are never counted or listed as causes.

**Issue properties**, a new key for every change (`services/pathway/resultDates.ts`), the latest wins:

- `aim_<ms>_<writer8>` = `{ "v": 1, "aim": "…", "setAt": "<ISO>", "by": "<agent id>", "n": 2 }` (`n`: one more than the aim it replaces; it settles which is latest)
- `review_<ms>_<writer8>` = `{ "v": 1, "on": "2027-06-01", "setAt": "<ISO>", "by": "<agent id>", "n": 2 }`. Any
  day from tomorrow to two years ahead, earlier or later than before; the page lists every change. `n` works as for the
  aim, and a number more than one above the highest valid one is ignored. A value without `n` is still read.

**`stage_log`**: the entry for leaving Problem may carry `members`, the number of members the community had
then. A result without it says the number was not recorded.

**These rules are kept by the app, not the contract.** The contract takes a comment with any category and any
reply from anyone who may comment, and a property from any co-author. The app ignores what breaks the rules (an
update by someone who is neither the pledger nor, with `logged`, a mover; a change by anyone but the pledger;
JSON it cannot read). A person with their own tool can still write such a comment, or a pledge in an open
community, and a co-author can put any id in `by`. "A member" or a first name changes only what the page shows:
the comment keeps its author's id. The next update day is also kept in the reader's browser
(`services/pledgeDue.ts`) for home; it is never sent anywhere. The same holds for what a result waits for from its
authors (`services/resultTodo.ts`).

**Pledges from accounts that are not members** are shown apart and counted nowhere, when the page holds the community's
member list. No request was added for this.

**A fact we found: one read returns the whole discussion, and the node's gas limits stop it.** `get_discussion` gives every
comment in one call; ibc-go allows an unsigned read 10,000,000 gas and a signed one 100,000,000 (`common/state.go`).
Measured on the present source:

| Average comment | Unsigned read fails at | Signed read fails at |
|---|---|---|
| 230 characters | 250 comments | not reached at 2,000 |
| 400 characters | 195 comments | 1,650 comments |
| 650 characters | 145 comments | 1,250 comments |

Two comments of 100 KB are enough for the unsigned limit, since the source sets no length limit. The first to meet it are
people whose node does not hold the issue yet. The app tells an issue's authors above 120 comments and points to a
follow-up issue. A paged read (comments after an id) and a length limit in a future issue source would lift it. Nothing is
needed now.

## 2026-12-26: news after a vote, no contract or node change

- Under a result, the issue's author and co-authors can post short dated notes ("Sent to the council
  today"). Each note is one issue property, `followup_<ms>_<writer>`, written with the existing
  `set_property` (silent, authors only) and read with `get_properties`. Value: JSON
  `{ v: 1, text, at, by }`, text at most 280 characters (`src/services/pathway/followUps.ts`). A note is
  taken back by writing `''` to its key; the node keeps the earlier value.
- The starter can now add a co-author at the Mandate too, so news does not stop when the starter moves
  on. `add_co_author` always allowed it; only the app held back.
- The contract checks none of this: `by` is what the writer's app says, and any author can overwrite any
  note. Fine for a trial; a later contract could keep notes with their sender.
- Home reads `get_overview` of the six newest results to find new notes. Nothing else new is asked of a node.

## 2026-12-25: members vote in members-only communities, no contract or node change

- `vote_plan` has a second form, `v: 2`, with `who: "members"`, `listed` (how many members the community had when
  the vote started) and, when join times could be read, `recent` (how many joined in the 7 days before). The
  voters are the leading `listed` entries of `get_members`. This rests on that list keeping its order and only
  growing, as it does today. Please tell us before that changes.
- The app writes it only for issues created from `MEMBERS_VOTE_FROM` on in a members-only community. Every
  other vote keeps `v: 1`.
- The contract checks none of it. An author with their own tools can raise `listed`, or write a `v: 2` plan on
  an older issue, and the app would follow it. `allocate` still takes a ballot from anyone; the app leaves out
  ballots from people who are not on the list and says how many.
- `let_in` is now called with up to 20 ids in one transaction. `get_members` is read for its `at`, and
  `get_status` for `candidateSince`.
- Joining a community no longer files a vouch request.

## 2026-12-22 (the issue pathway): three issue properties, no contract or node change

An issue now has its own page and five steps. Nothing is deployed differently: the app writes three
new keys with the issue's existing `set_property` (silent, authors only) and reads them in
`get_properties` (part of `get_overview`). One function list changes (the passkey list, below). Shapes:
`src/types/pathway.ts`; reading, checking and size limits: `src/services/pathway/plan.ts`; reads and
writes: `src/services/contracts/issuePlan.ts`. Each value is a JSON string. Times are ISO 8601; `by` and
`setBy` are agent ids. Nothing in them names members or the voter roll (`by`, `setBy` are the person
who moved it on).

**`stage_log`** (`StageLogEntry[]`): who moved the issue on, and when. Read fresh and appended after each
move; at most 200 entries; an unreadable entry is skipped; a failed append never blocks the move.

```ts
{ stage: 'problem' | 'discussion' | 'proposals' | 'vote' | 'mandate', at: string, by: string,
  // the 'mandate' entry only, counts only:
  eligible?: number, voters?: number, nonVerifiedBallots?: number, offBallotBallots?: number,
  ended?: 'atClose' | 'allVoted' | 'byMover' }
```

**`stage_plan`** (`StagePlanV1`): an advisory date for Causes or Solutions. It counts only while `stage`
is the issue's stage.

```ts
{ v: 1, stage: 'discussion' | 'proposals', until: string | null }   // null: the date was taken away
```

**`vote_plan`** (`VotePlanV1`): the vote's record. It counts only in Vote or Mandate, so one left by a
failed move is rewritten on the next try. Order: write it (silent), `set_stage('vote')` (passkey), work
the ballot out again and, if backings changed in between, rewrite `ballot`, `leftOff` and `ballotAt`
once, then append `stage_log`.

```ts
{ v: 1,
  mode: 'open' | 'secret',
  rules: { needsBacker: boolean, close: 'fixed' | 'advisory', resultsAfterVoting: boolean },
  closesAt: string | null,      // required when close is 'fixed'; at least 24 h ahead when written
  setAt: string, setBy: string,
  ballot: string[],             // proposal ids, in creation order
  leftOff: { id: string, why: 'merged' | 'noBacker' }[],
  ballotAt?: string,            // set once, if the ballot was written again after the move
  changes: { at: string, by: string, closesAt: string }[] }   // later closing times only, appended
```

The closing time is `closesAt` moved by the `changes` that hold (each later than the one before and made
before it passed; open votes only). An issue at Vote with no `vote_plan` (the running TEST vote) behaves
exactly as before. A `vote_plan` the app cannot read shows no open ballot. A planned vote counts hearts
for the ids in `ballot` only; a secret vote's poll is built from `ballot`. A plan whose move to Vote is
not on record (no `stage_log` entry at or after `setAt`, no `ballotAt`, no moved close, no ballot link)
stops counting a day after `setAt` if it is open, so a failed try cannot fix an old closing time on a vote
that started another way. A secret plan never stops counting: time never turns a vote planned secret into
an open one (an author finishes the set-up). `stage_log`'s `voters` and `nonVerifiedBallots` at the end of
a vote count only people who could vote, when the app knows them.

**The adapter's guard.** `allocate` (`glokiEngageInitiative.ts`) is refused ("This issue votes by secret
ballot") when the issue has a ballot link, and also while `vote_plan.mode` reads `secret` and no link
exists yet: a vote planned as secret never takes an open ballot during its set-up.

**Read rule.** No read may be added, skipped or changed because of what a device did with a ballot. While
an issue says its vote is or is about to be secret, the page does not ask `get_my_allocation`. The box
reads no secret ballot: its numbers come from the page's one `useSecretVote`.

**Told, not asked: a re-read every 60 s.** A reader whose node does not hold the issue gets no events, so
the issue page on screen reads again every 60 s while it is visible (`hooks/useIssueSnapshot.ts`). It
stops once the reader's node holds the issue. Joining them to get events would tell the issue's node who
reads, so nothing joins.

**Told, not asked: fewer reads, faster reconnect** (`services/ibc.ts`, `services/liveSync.ts`). Identical
reads from one page share one request for 2 s. A read of one part of an issue (root, `Solutions`,
`Decision`) keeps its answer through writes that cannot change it (`services/contracts/issueWrites.ts`,
checked against the Solidity by `issueWrites.test.ts`) for up to 5 minutes, only while the event stream
stays open and unbroken; a lost stream, a tab back from 30 s hidden or the browser coming back online
forgets it. After a person's own write their reads skip the sharing until the write's event arrives. A
page that moves an issue reads once per move. While the stream is down the app retries it after 1 s, 2 s,
then every 3 s for 10 minutes, then leaves it to the client's own back-off. All of this is the same for
every member and never touches a secret ballot's reads, which keep their own rhythm.

**Passkey list (please agree).** `add_co_author` and `mark_merged_into` are now in `INITIATIVE.exclude`
(`contractSources.ts`): a co-author can do everything the starter can, ending the vote too, for good.
The app lets only the starter add one, from the members, after a warning. **Residual:** people who trusted
the app before keep their old permissions until they approve again; the app's warning still guards them.

**What the contract cannot enforce** (the app only makes it visible):
- Any author or co-author can rewrite any property, `vote_plan` included, silently and at any time.
- Ballots are taken at Vote whatever `closesAt` says; a ballot records no time.
- The contract does not know members, so who backs and who counts is checked by each app.
- A solution's co-authors are typed by its writer (`co_authors` in `add_proposal`).
- A co-author can add further co-authors and cannot be removed; "only the starter adds" is the app's rule.

**For the next contract version** (new issues only; nothing waits for it): `remove_co_author`;
`set_stage` stamps its time; `decide_merge_suggestion` refused once the vote starts; `set_details`
refused after another person has seconded; a close the contract keeps (ballots carry a time and late
ones are refused); `ready()` and `unready()`; membership and verification checked on each act; expert
naming that refuses yourself, or removed.

## 2026-12-22 (later) — Invitations that let a person in (`GlokiEngageCommunity.sol`, source changed)

Making an invitation to a members-only community is now the member's approval of one person, given
ahead. No node change.

- `invite(ticket, valid_for)`: members only; asks for the passkey each time. `ticket` is the address
  of a key made for this invitation; the link carries the key after its `#`. 30 days at most (the app
  uses 7). `take_back_invitation(ticket)`: its maker, while unused. `get_my_invitations()`: its maker's own.
- `accept_invitation(ticket, v, r, s)`: the key's signature of `invitation_message(msg.sender)`, so
  neither the node that passes the call on nor a reader of the ledger can use it for someone else. One
  person per invitation. It sets `letIn`.
- A join carries nothing the contract can see but the agent, so the newcomer first joins as a guest.
  `approve_guest` answers true to anyone while at least one invitation is open. The newcomer accepts,
  leaves as a guest, joins as a partner and enrolls. On one node: about 5 to 8 seconds.
- What a stranger who knows the community's id gets while an invitation is open: the deploy, and the
  outcomes of calls (not their arguments). So a members-only deploy now holds only the name
  (`constructor(name, description, node, profile, members_only)`, the middle three empty), and
  `set_up(reader_pass, description, node, profile)` follows, once, by the founder. Every read still
  answers members alone. A guest who came in the open window stays one: nobody removes a guest.
- A node lets a person join only with the source a contract was deployed from, so the app keeps the
  earlier source (`sol/earlier/`) for communities made before; those use doors. Invitation codes start
  with 2 for communities of the new source, 1 for earlier ones.

Seen on the way, on ibc-go 0.2.0: an app that calls `leave_contract` for a contract its user is a guest
of gets no outcome on its stream; the app watches the contract list instead (`leave` in
`services/ibc.ts`). And every refused join is a transaction the community keeps: about 1,500 of them
(eight pages waiting an hour) kept a test node busy for many minutes, so the join page now tries less
and less often. Checked: `tools/ibc-check/invitations.mjs` (38, also with the newcomer on a second node).

## 2026-12-22 — Doors: a newcomer knocks instead of sending a link (`CommunityDoor.sol`)

A members-only community refuses a join from anyone no member has let in, before the newcomer can
say anything to it. Each member who invites now has one door, a small contract on their own node,
and the invitation link names it. No change to the community or issue contracts, none to the node.

- `CommunityDoor()` (no arguments), deployed by the inviter when they first copy an invitation to a
  members-only community; found again by name in their node's contract list. Never public.
- `approve_partner` answers false; `approve_guest(who)` answers true for anyone but the zero address.
- `knock(community, node, profile, name)`: the newcomer, as a guest, after their join was refused.
  One knock per (person, community), updated when repeated; 500 at most; strings capped.
- `get_knocks()`: the owner only. Their app shows knocks for communities they belong to whose
  knocker is not let in yet (`is_let_in`), in the menu, with the red dot.

A knock lets no one in; `let_in` (with the passkey) still does. The guest receives the deploy (which
holds nothing) and the outcome of its own calls; the knocks stay on the owner's node. Anyone holding
an invitation can knock, so the owner may see names they do not know: the let-in page says to let in
only people they know. Checked: `tools/ibc-check/door.mjs` (11) and a browser walk on a local node.
## 2026-12-14 (later) — Last review before the handover (`ballot/SecretBallot.sol`, ballot boxes)

Three independent model reviews and a browser walk. What changed at the seam; the reasons are in
`src/services/ballot/README.md`, "Checked". Not audited.

**`SecretBallot.sol` (source changed again).**

- `open_poll(question, kind, labels, credits, min_roll, times, timelock)`: the `salt` argument is
  gone. A poll's scope is `uint256(keccak256(abi.encode(subject, poll_id))) >> 8`, so an
  organizer cannot choose it, and a device works it out itself (`pollScope` in
  `services/ballot/encoding.ts`) and treats a poll whose scope differs as unreadable.
  `address(this)` is not in it: every agreement an agent deploys has the same address on ibc-go.
- `Ballot` keeps the proof (`uint256[8] points`). `get_ballots` and `get_vote` return it, so any
  member can check every ballot again.

**Ballot boxes.**

- `GET /vote/<contract>/<poll>` answers `{ digest }`, a keccak hash of what the box read about the
  vote on its own rounds (contract, poll, subject, roll root, scope, kind, labels, credits, minimum,
  closing times, chain and round; `voteDigest` in `services/ballot/handin.ts`), or 429 "not ready".
  It asks the organizer's node nothing. A device asks both boxes before it makes a ballot and
  makes none if they differ from its own reading or cannot answer.
- A sealed ballot passed between boxes carries a ticket `{ root, nullifier, points, envelopes }`:
  a Semaphore proof on the same roll under `ticketScope(pollScope)`, whose message commits to the
  sealed envelopes (`ticketMessage`). The carrying box checks it, keeps one envelope per ticket
  nullifier and poll ("This voter has already voted" otherwise), remembers it until the close
  (`tickets.json`), and does not pass the ticket on.
- A direct ballot that arrives before the last collection is held like a passed one; no node read
  at arrival on either way. A separate allowance (`lookups`, 60) bounds how often a box looks up a
  vote it has not read; the joins allowance is spent only on votes the organizer really runs.

**What the app does with it.** The vote page asks both boxes for their digest when it shows an
open vote, for every member who opens it; a ballot uses that answer (`checkWithBoxes`), so the
moment of voting sends the boxes nothing but the ballot. A poll whose scope is not the derived one
can be read but not voted in. After the count each device fetches the closing round's signature
from the boxes' chain, checks every ballot's proof against the roll, refuses a repeated nullifier,
opens every ballot itself (also those the ledger shows still sealed) and compares totals, counted
and spoiled with the ledger (`recount` in `services/ballot/tally.ts`); the page shows the outcome
under the turnout, and the device keeps the verdict. "Move to Mandate" now
fails closed: any secret-ballot link must give a readable poll whose result is out.

Checked on a local node: `ballot.mjs` 68 (scope, stored proofs, recount; a changed total, a bent
proof and a duplicate each fail it), `ballot-box.mjs` 58 (digest, tickets, junk, flood and replay refused,
no node read at arrival; with the stand-in and with two real drand daemons), all other contract
checks, `npm run test:ballot` 57, and a browser vote at 360 px in three languages.

## 2026-12-14 — One ballot paper per community (`GlokiEngageCommunity.sol`, `ballot/SecretBallot.sol`)

Replaces "ballot papers first, then voting" of 13 December (next section, kept as the record). That
design cost every voter two visits: one to take a paper before a deadline, one to vote. Now a
member has one ballot paper per community, taken when they join, and a vote is one visit with no
approval window. Not audited.

**`GlokiEngageCommunity.sol` (source changed: communities made before take no new people).**

- `take_ballot_paper(uint256 key_x, uint256 key_y)`: members only, first paper only. Not in the
  source's `exclude` list, so the node signs it without asking (the app calls it right after
  `enroll`, and on the community's page for a member who has none).
- `replace_ballot_paper(key_x, key_y)`: members only, needs a paper, at most ten papers per member
  in all. In `exclude`: the node asks for the passkey.
- `get_ballot_papers()` returns `BallotPaper { agent, key_x, key_y, at }[]` in order, to the
  community's readers (`insiders`). A member's last entry is their paper; earlier ones stay,
  because votes set up before go by them.
- A key must be a point of Baby Jubjub with no zero coordinate, and no key is taken twice.

**`SecretBallot.sol` (source changed).**

- Gone: `enroll`, `admit`, `get_admitted`, `get_roll_members`, `open_to_all`, `voting_opens_at`.
  Voters never write to the ballot, so it holds no agent ids at all.
- `add_voters(uint256[] key_xs, uint256[] key_ys)`: organizer only, only while no poll exists
  ("The roll is closed: a poll has been opened"). The contract hashes each key itself (Poseidon),
  so a leaf is always one identity.
- `open_poll(question, kind, labels, credits, min_roll, times, timelock, salt)` with
  `times = [closes_at, opening_ends_at]`; it needs `roll.size >= min_roll >= 3`. Voting is open
  from that moment.
- `cast` requires `now < closes_at` and `root == roll.root`. `get_vote` returns
  `{ subject, commitments, poll, ballots }`; `get_roll_commitments()` the roll alone.
- Constructor `(title_, subject_)`. `approve_partner` answers false, as before.

**What the app does with it.**

- The device derives each community's key from one secret in the browser and the community's
  contract id (`identityKeyFor` in `services/ballot/identity.ts`); each replacement has its own
  key. What a member can copy to another device is that one community's key.
- Set-up (`setUpSecretVote`): reads the papers from the author's own copy of the community, takes
  the current paper of each member who may vote, writes them forty at a time, waits until every ballot
  box has agreed to carry the ballot (where two or more seal ballots between them), then opens the poll.
  A contract that refused to change `vote_plan` once the issue is at the Vote, and `secret_ballot` once
  it is set, would close the last second in which two authors can still cross.
- Before a ballot is made, the device holds the roll against the community's papers, read from
  the member's own copy (`crowd` in `services/ballot/crowd.ts`): fellow voters are members who may
  vote whose current paper is on the roll; fewer than three, no ballot; entries it cannot place,
  a warning; and the page shows how many of the members who may vote are on the list. The issue
  must be one the community lists (`listsIssue`).
- A device remembers every poll scope it made a ballot for and refuses to use one twice: with one
  key per community, a repeated scope would give two ballots the same nullifier.
- Box: a ballot for a poll or roll the box has not read on its own rounds gets 429 "not ready";
  nothing is asked of the organizer's node when a ballot arrives, sealed or not. The box looks
  when it starts and when it begins to serve a ballot.

**Times are not compared across contracts.** Block time is the creator's clock, so `at` on a
ballot paper and a poll's times come from different nodes. The device's check of a roll uses the
order of the papers only.

**Limits (the ballot README has the full list):** a member who comes after a set-up is not in
that vote; the organizer writes the roll and devices can only detect a bad one; a member who
replaces their paper during a vote no longer counts as a fellow voter in it; an organizer's node
that lies about a poll's scope could link the two ballots of a member who votes from two devices;
a cleared browser means a new paper, which counts from the next vote.

Checked on a local node: `tools/ibc-check/community.mjs` (27), `members-only.mjs` (122),
`ballot.mjs` (64, with a roll of 45 written in batches), `ballot-box.mjs` (50, also against two
real drand daemons), `npm run test:ballot` (52), and two browser votes at 360 px in English,
French and Swahili. One independent model review; its findings are fixed or listed above.

## 2026-12-13 — Review before the handover: ballot papers first, then voting (`ballot/SecretBallot.sol`)

Two independent reviews of the whole branch. Their findings, and what was done. Not audited.

**The roll closes when voting opens (contract change).** `cast` takes the roll's root as an
argument, and the device proved against the roll as it stood, which changed with every enrolment.
The ledger does not store the root, but the organizer's node holds the arguments and the boxes
hand the ballot in: both could date a ballot to the gap between two enrolments, and where people
took a paper and voted at once, to a person. Now:

- `Poll` has `voting_opens_at`. `open_poll(question, kind, labels, credits, min_roll, times,
  timelock, salt)` takes `times = [voting_opens_at, closes_at, opening_ends_at]` (one array: a
  tenth separate argument does not compile without the IR pipeline).
- `enroll` is refused ("Voting has opened: the roll is closed") while any poll has
  `voting_opens_at <= now < closes_at` and the roll holds its `min_roll`. A poll whose time comes
  with too few voters opens when the last of them enrols.
- `cast` requires `now >= voting_opens_at`, `roll.size >= min_roll` and `root == roll.root`. So
  every ballot of a poll names the same root. `root_size` and the list of earlier roots are gone.
- App: the organizer's form asks for both times; a member's page shows "take it before", "voting
  opens", and to someone who comes late "ballot papers are no longer given out". A device makes a
  ballot only for a roll read 30 seconds or more after `voting_opens_at`
  (`votingIsOpen` in `services/contracts/secretBallot.ts`); a ballot made too early by a fast clock
  is dropped by the device once the roll it was made for has grown (`outdated`).
- A ballot made from the source before this change has no `voting_opens_at`: the app reads its poll
  as one it cannot use, and offers no vote (never the open one).
- Cost: whoever takes no ballot paper before voting opens cannot vote in that poll.

**The box asks nothing when a ballot arrives.** On the unsealed way a box read `root_size` and
`ballot_of(nullifier)` on the organizer's node as each ballot came in, which told that node when a
voter was at the box. It now reads `get_roll` and `get_ballots` on its own rounds and checks
arrivals against that; `ballot_of` is asked only when a group is handed in.

**App-side fixes.** The adapter refuses `set_stage` to `mandate` while an issue's secret vote is
neither counted nor past its time for counting (the contract does not: an author with another
client still can). A secret poll with no counted ballot names no winner. Sign-out reloads the
page, so reader passes and what the last person read do not stay in memory. A refused join whose
community cannot be reached says so instead of guessing. `VotePreview` shows the secret vote's
privacy line. The deploy workflow passes `VITE_BALLOT_NETWORK` from the `github-pages` variables.

**Found and not changed (limits; the ballot README lists them):**

- Nothing ties the roll to the community: the organizer admits whom they like until voting opens.
  Devices count ballot papers among members they know, and the lists are readable.
- `get_admitted` and `get_vote` give the voter list of a members-only community's vote, as agent
  ids, to anyone who has the ballot's address. Ids can then be tried on `get_trust` by a signed-in
  person.
- The open vote is in force at the Vote stage until an author sets up the secret one.
- A device keeps its ballot's choices in the browser after sign-out.
- `get_vote` every 15 seconds from every open page, and `get_discussion` with all comments in one
  answer, grow with the community; about fifty people behind one address come near a node's limit
  on unsigned reads.
- A contract source change strands what was made before: a community or an issue of an earlier
  source refuses new people (the node answers "the members refused the join"). The join page says
  so for a community; an action on such an issue fails with the page's general message. Worth
  avoiding once the pilot has started.

Checked on a local node: `tools/ibc-check/ballot.mjs` (70), `ballot-box.mjs` (51), and a browser
vote with four people in a members-only community at 360 px, in English, French and Swahili.

## 2026-12-13 — The list of verified people is closed (`GlokiVerification.sol`)

**Why.** The list names people: each record points to a node and a profile contract, and it said who
vouched for whom. Any visitor could read all of it with one unsigned read. Some pilot members are at
risk if it is known that they take part. Eston left the choice to this work ("do what you think is
best for the GDI values"); nothing here needs a node change. Not audited.

**Who reads what now** (the write rules and the three phases are unchanged):

| Function | Who | Answers |
|---|---|---|
| `get_summary()` | anyone, unsigned too | `(steward, verified_count, candidate_taken)` |
| `get_status()` | a verified sender only ("Only verified people can read the list") | the whole list, as before. Since 2026-12-31: every verified person, the requests that wait on the reader (the newest 100) plus the candidate's, and the newest 100 vouches; `get_waiting` gives those requests alone, the paged reads the rest |
| `get_mine()` | any signed sender ("Sign in to read this") | `{steward, verifiedCount, verified, candidateTaken, candidate, people, requests, vouches}`: the reader's own requests and vouches, and `people` = the verified people they asked, each with `vouchers` emptied |
| `get_trust(address[] who)` | any signed sender | `bool[]`: whether each id is verified. Nothing about people on their way |

In the sequential phase the candidate must ask every verified person, so `get_mine` gives the
candidate all of them, but only once one verified person has vouched for them. Asking alone opens
nothing: anyone can ask. (Since 2026-12-31 that first vouch is also what makes a person the candidate;
before, asking did.)

**How a person finds someone to ask.** There is no directory any more. A verified person's hub shows
their own link, `/identity/verification/request?ask=<agent id>` (`utils/vouchRequest.ts`), which they
send to someone they know. That person opens it (it survives the sign-in page) or pastes it, and
`request_vouch` goes to that id (`components/identity/verification/AskByLink.tsx`). In the sequential
phase the others show once the first has vouched.

**App side (`services/verificationRegistry.ts`, `hooks/useVerificationRegistry.ts`).**
- Reads must be signed, so the app joins the list as a guest with no click behind it
  (`holdsOrJoinsQuietly` in `services/ibc.ts`: `joinSilently` only, never the node's page). Where the
  node would ask its person, the app shows the count and tries again later (1 minute, doubling to 16).
  The first act (`request_vouch`) joins with the node's page as before.
- `RegistryStatus` gained `verifiedCount` and `whole`. Only a verified reader has the whole list;
  `phaseOf` and `requiredVouches` use the count.
- A page that needs to know whether another person is verified (badges, a community's rules) asks
  through `isVerified(agent)`; for a reader who is not verified the hook collects the ids of one
  moment into one `get_trust` read (50 ids a read) and asks again when the contract changes.
  `vouchCountOf` answers for other people only to a verified reader.
- Everything read is one person's: the hook and the service drop it when another person signs in.
- `becomeFounder` reuses a list the person deployed earlier only if it is of today's source (since
  2026-12-31 also only if nobody else came to it: section 2026-12-31), and asks
  the node (silently, where allowed) to stop showing an earlier list to visitors.
- A guest join also settles from the node's own contract list: a page that reloads while its node is
  joining asks again, the answer names the first request, and the second wait ran its full two minutes.

**Limits.**
- Nothing is hidden from the steward's node, which holds the contract, or from a verified person.
  Every verified person can read every other one and who vouched for whom.
- The steward is known to everyone: the settings name their node and agent so the list can be
  reached, and the list's deploy record, sent to every guest node, holds their node and profile.
- A signed-in person can test ids they already hold (`get_trust`; `request_vouch` answers "Only
  verified people can vouch" for an id that is not verified). The list cannot be walked.
- A profile (`DigitalAgent.sol`) still answers anyone who holds its id. The id no longer comes from
  the list; a community's member list still gives it to that community's readers.
- A guest's node is sent, per transaction, the function and its result, never who asked whom.
- A list deployed before this stays as it was, readable by anyone, on whoever holds it. On node1
  that list has one record, the founder's, and the next deploy starts a new list in any case (below).

**Deploy.** No extra step: the steps under "What a deploy of this branch needs" already start a new
list, and the first person to press "Get verified" deploys it from this source.

**Checked.** `tools/ibc-check/verification.mjs` (42, with the unsigned refusals, each reader's view in
each phase, and the candidate before and after a first vouch). Browser at 360 px, en/fr/sw: founder,
four more people through the sequential and open phases by link, a new person arriving signed out
from a link, a person who is not verified seeing a verified badge in a community, an id that is not
verified. Not tested in a browser: two different people signing in one after the other in one tab
(the node resumed the first person's session); the code drops the first person's reads.

## 2026-12-13 — Members-only communities (`GlokiEngageCommunity.sol`, `GlokiEngageInitiative.sol`)

**Built on Eston's side with Claude; for Ouri to review. Not audited.** The node is unchanged: it
rests on what ibc-go already gives a contract (`approve_partner`, `approve_guest`, a public read
running with `msg.sender` zero, a private copy answering no unsigned read). A community's founder
chooses "Members only" or "Anyone" when creating it, for good. Checked on a node by
`tools/ibc-check/members-only.mjs` (121 checks).

**Community contract.** Constructor gains `bool members_only, bytes32 reader_pass` (a random 32
bytes from the founder's browser; zero for an open community). In a members-only community:

- `approve_partner(address)` and `approve_guest(address)` answer true only for a member or a person
  a member has let in: `let_in(address[] who)` (members only; the node asks for the passkey each
  time, `exclude: ['let_in']`), `keep_out(address who)`, `is_let_in(address who)`.
- Every read (`get_details`, `get_members`, `is_member`, `get_initiatives`, `get_access`,
  `is_let_in`) and `enroll` answer members and let-in people only. `get_access()` returns
  `(members_only, reader_pass)`.
- It is deployed **not public**. Its name and description are in the deploy, which only nodes that
  were let in receive.
- An open community behaves as before (`get_access` answers `(false, 0)`).

**Issue contract.** Constructor gains `bool members_only`. A members-only issue is deployed with no
text and under the name `Issue`, then its author calls `set_up(reader_pass, description,
explanation, links, countries)` once. Reason: a node sends a contract's deploy record to every guest
(`consensus/guest.go`), and an issue cannot know its community's members, so it cannot choose its
guests; a transaction's arguments are not sent to guests.

- Every read the app makes now takes `bytes32 pass` as its last argument, in the root, `Solutions`
  and `Decision` (`get_my_vote(agent, pass)` and so on). A members-only issue refuses a wrong pass
  ("This issue is for its community's members only"); an open issue takes any value.
- `enter(pass)` once before acting; `has_entered(agent, pass)`. Every acting function refuses a
  person who has not entered ("Enter this issue with your community's pass first"). The author and
  co-authors need not enter. The app enters silently before a member's first act.
- `get_stage()`, `is_expert`, `may_act`, `proposal_count` answer only the issue's own parts in a
  members-only issue. `is_members_only()` and `get_parts()` answer anyone.
- **`approve_partner(address)` now answers false in every contract the app uses through guests
  alone:** issues, `SecretBallot.sol`, `ApplicationSettings.sol`, `GlokiVerification.sol`,
  `Forum.sol` and `DigitalAgent.sol` (Eston's decision of 13 December for the last four). ibc-go
  approves a partner's join when a contract has no such function, so before this anyone with a
  contract's id could join it as a partner from their own node, be sent its whole ledger (every
  text, argument and sender), and, as one of two partners, stop it by going offline. Tested with two
  local nodes on the earlier `Forum.sol`: the join was approved, and once the joiner's node was
  stopped the creator's next write got no answer. Each check in `tools/ibc-check/` now has a
  stranger's partner join refused. Only a community has partners (its members).

**What the next deploy to the live site needs, because the settings and forum sources changed:**

1. On node1, `node tools/setup-application.mjs <node url> <key file>` with the same key file. The
   script now leaves a contract of an earlier source where it is, deploys `ApplicationSettings` and
   `Forum` from this source, and prints the settings. The account and its agent id stay the same.
2. Set the `github-pages` variable `VITE_APPLICATION_SETTINGS_CONTRACT` to the new id (the other
   two do not change), then run the deploy workflow.
3. The verification list starts again: the first person signs in, approves the app's contracts
   once more on their node, and presses "Get verified". Today that is one person.

Walked through on a local node: second run of the script changes nothing, sign-in, "Get verified",
a forum post by a second person. Profiles made before this keep the earlier source: they still
answer readers, and still accept a partner, who could stop their owner from editing them.

**In the app.** The pass is read from the community (`communityAccess`) and sent only to an issue
the community itself lists at that node under that agent (`issuePass`), never on a link's word. An
issue is not created when the community does not answer whether it is members-only. Issues deployed
before this take no pass: the adapter sees "unexpected argument" once, remembers it per issue and
node in localStorage (`gloki.issues.passlessReads`) and reads as before. A secret vote set up in a
members-only issue gets the neutral title `Vote`.

**Joining.** A person the community refuses sees a link to send to a member
(`/community/<id>/members?letIn=<their agent id>`); the member opens it, presses "Let them in", and
the person presses Join again.

**What it does not do** (say these as they are):

- It hides nothing from the nodes: every member's node holds the community, the author's node holds
  the issue and sees every read.
- One pass per community, for all its issues, for good. A person who was let in and joined holds it
  (it is in the deploy their node received) whether or not they enroll. No one is removed and the
  pass cannot be changed. `keep_out` helps only before the person joins.
- The pass travels in the query of each unsigned read (`public_read&values={"pass":…}`). ibc-go's
  journal leaves values out; a reverse proxy's access log in front of an issue's node would not.
- A stranger who has an issue's link can still become its guest. Their node is sent the bare deploy
  and, for each transaction, which function ran, what it returned and when (so how many comments and
  proposals, and the rhythm of activity); never a text, an argument or who acted.
- A secret ballot of a members-only issue is still a public contract: whoever has its address (the
  members and the ballot boxes) can read the voter roll as agent ids, and the count.
- `DigitalAgent.sol` profiles answer anyone who holds a profile's id (name, photo, country). The
  list of verified people no longer gives those ids to strangers (section above).
- The community source changed, so a community or issue deployed before this cannot be joined by
  new people with this app (the node refuses a join made with another source hash); their present
  members carry on. The join page says so. People who trusted the app earlier are asked once more.

## 2026-12-12 — Secret ballot: sealed hand-in through two boxes (no contract change)

`SecretBallot.sol` and every wire name are unchanged. What changed is how a ballot travels from a
device to `cast`: with two boxes that have hand-in keys, the device seals the ballot code to one box
and posts it to the other (`POST /pass` on the box, not on a node); the boxes pass ballots on and
call `cast` in shuffled groups of three or more, at collection times counted back from the poll's
`closes_at`. So `cast` calls for one poll now arrive in bursts from the boxes' agents, and each
ballot may be offered by both boxes (the second `cast` reverts with "This voter has already voted",
as it did before). Nothing new is read from or written to the organizer's node. Details and
limits: `src/services/ballot/README.md`, "Hand-in".

## 2026-12-12 — Fewer reads per page (`GlokiEngageInitiative.sol`, `services/readGate.ts`)

A node allows each client address 10 public reads a second (bursts of 20). A community page with three
issues sent 30 and had 4 refused; an open issue at the Vote stage sent 47 and had 13 refused.

- **Two new views on the issue's root contract**, nothing else changed in it (+2 KB, 9.5 KB left):
  `get_overview()` returns `{details, stage, roles, up, down, properties}` and `get_discussion()`
  returns `{comments, votes}`, each field exactly what `get_details`, `get_stage`, `get_roles`,
  `get_tally`, `get_properties`, `get_comments` and `get_comment_votes` return (checked in
  `tools/ibc-check/initiative.mjs`). Those four views became `public` so the new ones can call them.
- **The adapter answers the old names from the new views.** No flow or component changed. Readers that
  mount together share one answer (300 ms). An issue deployed before this has no such views: the first
  try fails with "unknown method", the issue is remembered in localStorage (`gloki.issues.plainReads`)
  and read function by function as before.
- **`get_initiative` is answered without asking.** The Solidity contract never had it; the card's
  loader still asked, failed and fell back. Same result now, no request.
- **Public reads wait their turn** (`services/readGate.ts`, `npm run test:reads`): per node at most 14
  at once in a burst, then 8 a second, 6 in flight. When the node refuses one, every waiting read of
  that node holds back together, then the refused one is asked again (7 tries).
- **Measured after:** the same pages send 8 and 15 public reads for new issues, 21 and 29 for older
  ones, none refused.
- A new source hash for the issue contract: people who trusted the app before are asked once more at
  their next sign-in, as for any contract change.

## 2026-12-12 — An issue's secret vote (`ballot/SecretBallot.sol`)

**Built on Eston's side with Claude; for Ouri to review.** The node is unchanged, and so is
`GlokiEngageInitiative.sol`. Design, limits and how to run it: `src/services/ballot/README.md`.

- **One new agreement per issue**, deployed by one of the issue's authors on their own node and made
  public: `SecretBallot` (it creates its own Groth16 verifier and Poseidon contracts; init code about
  60 KB). The issue points to it with one property, set through the existing `set_property`:
  key `secret_ballot`, value JSON `{ contract, server, agent, poll }`.
- **Any value in that property means the issue votes in secret.** The initiative adapter then answers
  `get_config`, `get_allocations`, `get_my_allocation` and `get_results` from the ballot, in the
  shapes the flows already read, and refuses `allocate`. When the app cannot use the link (a build
  without ballot boxes, a poll it cannot read, a ballot whose `subject` is another issue) those
  readers answer closed and empty. It never falls back to the open vote.
- **Organizer** (signed by their node): `admit(address[] agents)`, `open_poll(question, kind, labels,
  credits, min_roll, times, timelock, salt) → poll_id`, where `times` is
  `[voting_opens_at, closes_at, opening_ends_at]` (changed 2026-12-13, see the section of that day).
- **Member** (signed, passkey every time: `enroll` and `cast` are on the source's `exclude` list):
  `enroll(uint256 key_x, uint256 key_y) → root`. The contract checks the point is on Baby Jubjub and
  takes its Poseidon hash as the roll's leaf.
- **Anyone** (a ballot box's agent in practice; `msg.sender` is not checked or stored):
  `cast(poll_id, root, nullifier, commitment, sealed_choices, points[8])`, and after the close
  `open_ballots(poll_id, ballot_numbers, choices, salts)`.
- **Public reads the app makes** (the same for every member, none names the reader):
  `get_vote(poll_id)` every 15 seconds while the Vote stage is open (the subject, the roll, the
  voter list, the poll and every ballot's commitment in one answer), and for a count
  `get_ballots(poll_id, first, limit)`.
  Others: `organizer()`, `title()`, `subject()`, `get_roll()`, `get_roll_members()`,
  `get_admitted()`, `get_poll(poll_id)`, `poll_count()` (`root_size(root)` is gone since 2026-12-13),
  `ballot_of(poll_id, nullifier)` (used by the boxes, never by a member's page).
- **The link is kept.** The adapter refuses `set_property` for `secret_ballot` once it holds a value,
  and a device that saw an issue's ballot treats a missing or different link as unusable. The issue
  contract itself still lets an author overwrite the property: making it write-once there is a
  question for Ouri (GDI-Private, `notes/2026-12-12-secret-ballot-questions.md`).
- **Not through the member's node:** the ballot itself goes from the browser to the ballot boxes
  over HTTPS (`POST <box>/ballot`), or by hand into a box's page.
- The demo layer has no secret vote: `?demo=true` pages are untouched.

## 2026-11-19 — The real network is now ibc-go (branch `ibc-go-migration`)

**Built by Ouri; read this before the older addenda below**, which describe the Python ibc. The plan
and its decisions: [IBC_GO_MIGRATION.md](IBC_GO_MIGRATION.md).

- **The seam is unchanged for the UI.** Flows still call `contractRead`/`contractWrite` with the same
  method names, values and result shapes; the demo stubs are untouched. Real initiative and forum
  calls go through an adapter (`services/contracts/glokiEngageInitiative.ts`) onto Solidity contracts
  in `src/assets/contracts/sol/`.
- **Every action is signed by the user** (a passkey on their own node, or their node under the
  permissions they gave the app). The contracts use `msg.sender`; the `agent` arguments are gone.
  This settles every impersonation gap listed in the ballot-guards addendum and in the verification
  addenda, and the signpost overwrite (an agent can only write its own host entry).
- **Settled by typed storage:** the S35 D1 question (`x in self.proposals`): ids are counters now.
  The creation race: the author is the deployer.
- **Gates added while porting:** `add_expert_review` needs an endorsed expert; `decide_merge_suggestion`
  only the source solution's author; `mark_merged_into` and `set_property` only the author or a
  co-author; no new solutions or approvals during the vote or the mandate.
- **Refusals** throw an `Error` whose message is the contract's text (same wording as before), instead
  of returning `{error}`. `throwIfContractError` still passes; callers that ignored `{error}` now get
  an exception.
- **Ids** of comments and proposals are counters, sent to the UI as strings (`'1'`, `'2'`).
  Timestamps reach the UI in milliseconds.
- **Still UI-gated, as before:** voter eligibility (members only, verified only) — an initiative is its
  own agreement and can't read the community's member list or the verification list; D12 assessor
  eligibility; anyone can still deploy initiative code of their own and reference it.
- **Membership** is the community contract's own list (`enroll`), not its partners: a member joins (as a
  partner today) and enrolls. **The forum** (S42/S43) has its real side: `Forum.sol` on the application
  account; each post records its author's profile, which gives the bylines.
- **New UI moments (Eston):** sign-in is the node's page (no key to type or save; the beta's "Save
  your key" step is removed); approvals open the node's page in a popup — deploys, joins, and a
  member's first action on an issue or on verification (a guest join).

## Seam methods & fields by stage

### S2 — Discussion (`demoContracts/discussion.ts`)

- **`like_comment(comment_id)`** — 1p1v toggle. Appends the caller's public key
  to the comment's `likes` list if not present; removes it if already there
  (dedup). Surfaces "top" replies in the UI. Does **NOT** gate stage advancement
  in any way; purely advisory signal.

### S3 — Write Together (`demoContracts/discussion.ts`, `demoContracts/approval.ts`)

- **`set_statement(title, body)`** — initialises a co-owned draft with the
  caller as sole co-author (`coAuthors: [caller]`). Used once when a draft is
  created; subsequent fold-ins via `support_edit` extend `coAuthors`. Stored on
  the discussion sub-contract's `statement` field.
- **`add_proposal` gains optional `co_authors`** (string list) — credited
  co-authors carried from a co-owned draft into the approval/solutions contract.
  Stored on the proposal as `coAuthors`.

> **Production note:** the `wtdraft_<id>` JSON draft registry is stored as a
> community property in the stub (`demoState`). Production should use a
> **dedicated draft-registry contract**, not community props, so drafts are
> portable across community members.

### S4 — Solutions + commitments/metrics spine (`demoContracts/approval.ts`)

- **`add_proposal(..., commitments?)`** — `add_proposal` gains an optional
  `commitments` string list (the stub caps it at 3 items × 280 chars; ≥1 is
  enforced in the UI, not the contract). The winning proposal's commitments
  become the Mandate's "What we commit to" (S6). Stored as `proposal.commitments`.

- **`request_expert_review(proposal_id)`** — 1p1v toggle. Appends/removes the
  caller's public key from `proposal.expertReviewRequests`. Signals the Gloki
  Team narratively to solicit experts; does **NOT** mark the solution as
  expert-reviewed.

- **`add_expert_review(proposal_id, metrics, note?)`** — an expert attaches
  success metrics ("how we'll know it's working") to a solution. `metrics` is a
  string list (up to 5 items × 280 chars); `note` is an optional short text.
  The winning proposal's `expertReviews[].metrics` become the Mandate's "How
  we'll know it's working" (S6). One review per expert per proposal — **upsert**
  (re-submitting replaces the prior entry). **The real contract MUST gate this on
  the caller holding the expert role.** The demo stub is permissive.

- **`suggest_proposal_merge(source_id, target_id)`** — advisory suggest-only;
  never auto-merges. Records the suggestion on `source_proposal.mergeSuggestions`
  pointing at `target_id`. Idempotent per `{suggester, target}` pair.

- **`decide_merge_suggestion(source_id, target_id, decision)`** — **new in S33.**
  `decision` is `'accepted' | 'declined'`. Sets `decision` on the matching entry in
  `source_proposal.mergeSuggestions`, and on accept sets `source_proposal.mergedInto
  = target_id`. **The real contract MUST gate this on `caller === source_proposal.author`**
  — the suggestion asks to fold the caller's own solution into someone else's, so
  only its author may answer. The demo stub enforces this (it is the one demo
  handler that does), but the server must not rely on the client.
  Deliberately does **not** move approval counts: folding tallies is a governance
  change, not a display one.
  *Context:* before S33 `suggest_proposal_merge` was write-only — stored by the
  contract and read by no UI at all, so the author it was addressed to could never
  learn it existed. This method plus `SolutionAuthorPanel` closes that loop.

- **New proposal fields added** (all optional, backward-compatible):
  - `commitments: string[]`
  - `co_authors: string[]` (stored as `coAuthors`)
  - `expertReviewRequests: string[]` (public keys of requesters)
  - `expertReviews: { expert: string; metrics: string[]; note?: string; timestamp: number }[]`
  - `mergeSuggestions: { target: string; suggester: string; timestamp: number; decision?: 'accepted' | 'declined' }[]`
  - `mergedInto?: string` (S33 — set when the author accepts a merge suggestion)

### S5 — Vote (`src/components/collaboration/flows/voting/QVFlow.tsx`)

- **Vote lock is derived client-side** from a non-empty `get_my_allocation`
  response. If the caller has already allocated credits (voted), the UI
  hard-locks the ballot — no toggle, no un-vote. **No new contract method or
  state is required** on the QV contract for this.
- The 75% community-turnout footer figure is also a client-side derivation
  (voters ÷ `communityMemberCount`). Not a contract method.
- The vote card **reads** the approval (proposals) contract to display
  commitments/metrics on the ballot — it **never writes** to it.

### S6 — Mandate consume (`src/hooks/useMandate.ts`, `src/components/mandate/MandatePage.tsx`)

- **Read path only — no new contract methods.** `useMandate` calls:
  - `qv.get_results` — to identify the winner (highest QV score)
  - `approval.get_proposals` — to fetch the winning proposal's `commitments` and
    `expertReviews[].metrics`
- The winning proposal's `commitments` map to mandate **articles** ("What we
  commit to"); its `expertReviews[].metrics` map to mandate **indicators** ("How
  we'll know it's working"). Falls back to the hand-authored fixture when no
  spine exists (graceful degradation).
- **Route note:** the `:mandateId` URL parameter IS the initiative contract id —
  the same id the vote card uses. The derivation resolves both contracts from
  that single id.

### 1:1 DM (`src/components/collaboration/SuggestionDmView.tsx`)

- The "suggestion to the author" DM reuses the flat chat contract (`chatApi`) as
  a **private per-requester contract** deployed via `useFlowContract` in per-user
  mode. In the single-user demo the author is a seeded persona (one-way).
- **Production:** implement as a real 1:1 contract keyed by the **unordered
  `{author, requester}` pair** so both parties see the same thread regardless of
  who opens it first.

### S13 addendum — initiative property bag (`demoContracts/initiative.ts`)

Added in S13 for mandate ratification, previously missing from this doc:

- `get_properties` (read, no args) → the initiative's string-keyed property map.
- `set_property` (write, `{ key, value }`) → upserts one property. The stub is
  permissive; **the real contract must gate this to the initiative host /
  authorised experts** (it stores ratification decisions).
- Property in use: **`mandate_ratification`** — a JSON string written/read by
  `src/services/mandateRatification.ts` (indicator targets/baselines/cadence,
  ratification state for the RatificationPanel).

### S16 addendum — Discussion pill (read-only, no new methods)

The per-initiative Discussion button (`src/components/initiative/DiscussionPill.tsx`)
only READS: `initiative.get_stage_contract { stage_key: 'discussionContractId' }`,
then `discussion.get_comments` for the live count. It never deploys or writes —
the discussion page itself remains the deploy-on-intent surface. No contract work
needed beyond what already exists.

### Conviction / backing (`demoContracts/conviction.ts`) — S33 + S40 handoff

**This subsystem was missing from this doc entirely** (it predates it). Full surface,
including the two methods S33 adds. Resolved in **shared mode** from the initiative
contract: `initiative.get_stage_contract { stage_key: 'convictionContractId' }`.
Client wrappers live in `src/components/collaboration/flows/voting/convictionApi.ts`.

#### S40 addendum — time-accrued strength

The server target is `server-side/src/assets/contracts/gloki_engage_initiative_contract.py`.
Its conviction block was re-verified against the current `origin/server-side` baseline
`a81218f` on 2026-09-16. **Applied by Ouri on `server-side` on 2026-10-28** (the
replacement block in `docs/contracts/s40-conviction-accrual.py`, verbatim). Only initiatives
deployed after that report `model: 'time_accrual_v1'`; see "Deployment compatibility" below.

All public method names and argument lists remain exactly as documented in S33; S40 only
tightens `stake` validation and adds derived fields/semantics to the existing reads.

Stake record shape: `{ amount, duration, timestamp, country, voter }`.
`duration` is one of `1w | 1m | 3m | 6m | 1y`, with maximum strengths
**1 / 2 / 4 / 7 / 12**.

Reads:

- `get_my_stake` (no args) → the caller's stake record plus additive `weight`, or
  `null`. `weight` is derived for the response only; it is never persisted.
- `get_stakes` (no args) → `{ [voter]: stake }`.
- `get_total_conviction` (no args) →
  `{ total, count, model: 'time_accrual_v1' }`. `model` is additive and is the UI's
  compatibility signal; `count` is the number of backers.
- `get_conviction_by_country` (no args) → `{ [ISO-alpha-2]: weight }`.

All strength reads use the same formula:

```text
cap = {1w: 1, 1m: 2, 3m: 4, 6m: 7, 1y: 12}[duration]
strength = min(cap, 1 + max(0, elapsed_seconds) / (30 * 24 * 60 * 60))
```

Missing/invalid/future timestamps safely return strength `1`. Totals and country
breakdowns sum this strength directly and never multiply by stored `amount`.

Writes:

- `stake` (`{ amount, duration, country }`) — creates the caller's backing.
  The contract must require **exactly** `amount == 1`; any other value returns
  `{ error: 'Stake amount must be exactly 1' }`. Conviction is time-only and support
  can never be wealth-weighted.
  **Rejects a second `stake` from the same caller** (`{ error: 'Already backing —
  use update_stake' }`). It previously *added* to the existing amount, which made
  one-person-one-commitment depend on the client having read `get_my_stake` first
  — a failed read silently doubled the caller's weight. The real contract must
  reject it server-side too.
- `update_stake` (`{ duration, country }`) — **new in S33.** Changes the caller's
  duration and nothing else; the amount is never touched, so re-committing cannot
  inflate one person's weight. Returns `{ error }` if the caller has no stake.
  **Timestamp handling:** changing to an equal or longer commitment preserves the
  original `timestamp`; shortening resets it to now, so current strength returns to
  `1`. With S40 the timestamp is authoritative input to strength, not display-only
  metadata.
- `withdraw_stake` (no args) — **new in S33.** Removes the caller's stake. Returns
  `{ error }` if there is none.

**Auth the real contract must enforce:** all three writes act on `caller` only — a
caller must never be able to create, change, or withdraw another key's backing.

**Deployment compatibility.** Initiative contracts are immutable after deployment.
`global-v20` only resets UI demo fixtures; it is not a server migration. Newly
deployed contracts containing the S40 replacement report `model: 'time_accrual_v1'`.
Existing contracts omit `model` and remain legacy instant-strength contracts. The UI
detects that absence, retains usable controls and totals, and states that the chosen
strength applies immediately instead of making a false accrual claim.

**Two UI surfaces, one contract.** `MandateStage` (community page / stage feed) and
`MandateBacking` (the published mandate page, S33) both mount `ConvictionStaking`
with the same `instanceId`/`parentContractId`/`stageKey` triple, because the mandate
route's `:mandateId` IS the initiative contract id. They are the same contract, not
two copies — backing on one surface must show on the other.

### S35 addendum — Causes, discussion status, impact assessment (`docs/contracts/s34-initiative-contract-additions.py`)

Wire truth for these methods is the patch file above. **Applied by Ouri to `gloki_engage_initiative_contract.py` on `server-side` on 2026-10-28** (all hunks, verbatim). Only initiatives deployed after that have these methods. Rulings: `docs/superpowers/specs/2026-09-02-s34-decision-record.md`.

- **`__init__` first:** add `self.comment_votes = Storage('comment_votes')` and `self.impact_assessments = Storage('impact_assessments')` to `GlokiEngageInitiative.__init__`. The other four methods raise `AttributeError` on first call without them.
- **`vote_comment(comment_id, direction)`** — `'up' | 'down' | 'none'`; ROOT comments only (the contract returns without writing when the comment has a `parentId`). Storage: flat `comment_votes` collection keyed `caller + ':' + comment_id` → `{voter, commentId, direction}`. Read: **`get_comment_votes()`**. Ranking (top 15 / top 5) and the five-band discussion status are computed client-side from this read; no status method on chain. Votes on soft-deleted roots are also refused.
- **`add_proposal(..., cause_id='')`** — trailing optional arg, stored as `causeId`; immutable; `''` means "proposed before any cause was ranked". The UI sends `cause_id` unconditionally from this merge onward. Until the patch was applied (2026-10-28), every solution submission on `server-side` failed (the server rejected the unexpected `cause_id`, and `SolutionsBoard` only logged it to the console). Initiatives deployed before 2026-10-28 keep the old signature, so adding a solution to them still fails.
- **`add_impact_assessment(proposal_id, target, targets_cause, mechanism, broader_effects, risks, opportunity_costs, time_horizon)`** — flat `impact_assessments` collection keyed `proposal_id + ':' + caller`; contract guards: proposal exists, max 3 per proposal, one per author. Read: **`get_impact_assessments()`**.
- **D12 (on the record):** assessor eligibility (top-10 writers, `causeScore > 0`, no self-dealing on the same solution or the same cause) and cause alignment are **UI-gated only** in this wave, exactly like the `add_expert_review` expert gate. Server-side eligibility checks belong on the contract roadmap.
- S13 property bag is documented in the S13 addendum above: `set_property` / `get_properties` on
  the initiative contract, including the `mandate_ratification` property in use.
- **Question for Ouri (not a patch change):** `vote_comment` and `add_impact_assessment` guard with `if <id> not in self.comments / self.proposals`, the same form as the live `delete_comment`, `like_comment`, `request_expert_review` and `add_expert_review`. If the storage bridge's `Collection.__contains__` does not coerce a hex string to an `ObjectId` on an `append()`-keyed collection, all of these — old and new — refuse silently. Please confirm on a live community; if it bites, the one-word fix for all six is `self.comments[comment_id].exists()`.

### S36 addendum — Community verification, Wave 1 (`src/services/verification.ts`)

Verification is **platform-wide on the Digital Agent** (S34 D8), not per community. The UI's seam is
`src/services/verification.ts`; today it delegates to a localStorage demo module
(`src/services/demo/verificationDemo.ts`). Neither `digital_agent_contract.py` nor
`gloki_engage_community_contract.py` has these methods yet — they are what the real layer needs:

- **`request_vouch(public_key)`** — the caller asks `public_key` to vouch for them. Creates a pending
  request addressed to `public_key`. UI: `requestVouch(ctx, approverKey)`.
- **`vouch(public_key, method)`** — the caller vouches for `public_key`. `method` is one of
  `direct | call | invitation | daily` (Wave 1 only ever sends `direct`; `call`/`daily` arrive with
  Waves 2–3). Settles any pending request from `public_key` to the caller as approved. UI:
  `respondToRequest(ctx, requestId, true)`. **The real contract must record the vouch as BY THE CALLER
  only — no key may vouch on another's behalf.** One vouch per (voucher, vouchee) pair; re-vouching is
  a no-op.
- **`decline_vouch(public_key)`** — settles the pending request from `public_key` as declined. UI:
  `respondToRequest(ctx, requestId, false)`.
- **`get_vouches()`** (read) → `{ approvals: [{ approver, method, at }], pending: [{ id, requester, at }],
  sent: [{ id, approver, at, status }] }` — vouches the caller holds, requests waiting on the caller, and
  the caller's own requests. UI: `getVerificationState(ctx)`. The UI derives Verified as
  `approvals.length >= 4` (`VERIFIED_THRESHOLD`, locked at Batch 4). Only verified members should
  receive requests; the demo hides `pending` below the threshold — the contract may enforce it.
- **Invitations** (`sendInvitation`, `requestInvitation`) are off-platform (email) and need no contract
  method; the demo records them locally and sends nothing.
- **`listVerifiedMembers(query)`** (read) — the directory a newcomer picks approvers from. No contract
  method exists for this yet: the demo serves a 30-person fixture. The real layer needs a platform-wide
  read of verified members (proposed **`list_verified_members(query)`** on the Digital Agent side, or a
  union of community member lists filtered to `approvals.length >= 4`) — until one exists this call
  stays fixture-backed.
- **Request ids vs public keys:** the UI's `respondToRequest(ctx, requestId, approve)` carries the
  request's id; `vouch` / `decline_vouch` take the requester's `public_key`. The seam resolves
  `requestId → requester` from `get_vouches().pending` before calling either — one extra read, no
  change to the method surface.
- **Demo-only, not for production:** the four simulated outcomes (`declines` flags in
  `src/services/demo/fixtures/verification.ts`) and the dev scenario switcher.

### S37 addendum — Verification call, Wave 2 (`src/services/verification.ts`, `src/services/demo/verificationSim.ts`)

The verification call (S37 spec §3–4) is a **UI simulation with no contract counterpart** — an
in-memory `CallSession` (`src/services/demo/verificationSim.ts`) that dies with the tab, with no
localStorage and no fixture edit either. I4 (§8 above) says every seam function gets a wire-name
row even when the row is "none needed"; this addendum is that row, times eight, specifically so
nothing here gets invented later:

- **`inviteToCall(ctx, verifierKeys)`** — simulation only, no contract method.
- **`availableVerifiers(ctx, excludeKeys)`** — simulation only, no contract method.
- **`joinCallStream(sessionId, onUpdate)`** — simulation only, no contract method.
- **`startCall(ctx, sessionId)`** — simulation only, no contract method.
- **`verifyInCall(ctx, sessionId, verifierKey)`** — simulation only, no contract method of its
  own (see below for its one durable effect).
- **`leaveCall(ctx, sessionId)`** — simulation only, no contract method.
- **`pendingCandidate(ctx)`** — simulation only, no contract method.
- **`joinAsVerifier(ctx)`** — simulation only, no contract method. The C1 amendment: an eighth
  seam function, added because `inviteToCall` assumes the caller is the candidate and the
  verifier role (E6) inverts that — no signature above `pendingCandidate` could express it.

**The one durable effect.** Every in-call verification (`verifyInCall`) calls
`addUserVouch(verifierKey, { method: 'call', at })` — the same Digital Agent write the
request/approve path uses, through the same **`vouch(public_key, method)`** the S36 addendum
above already documents, with `method: 'call'` (an accepted value already, not a new one).
Subject to the same rule as every other vouch: **the vouch is always BY THE CALLER.** Concretely
here, that means it lands on the session's candidate only when the candidate IS the local user
(the normal candidate-role call); a verified user verifying a fixture candidate (`joinAsVerifier`)
never banks anything onto their own agent — there is nothing on the other end of that vouch to
receive it, since the fixture candidate has no persistent store in this demo.

**Do not add `start_call` / `join_call` (or any call-lifecycle method) to the contract.** A call
session is UI-only and disposable by design; the only thing a real call needs to leave behind is
the vouch, and `vouch(public_key, 'call')` already covers it. This row exists specifically to stop
that method from being invented by a future session that sees eight new seam functions and assumes
one of them needs a wire counterpart.

### S38 addendum — Daily verification session, Wave 3

The 21:00 UTC daily session is also an in-memory UI simulation. Every public
daily seam function has **no contract counterpart**:

- `dailySessionState(ctx)` — simulation only.
- `joinDailyStream(id, onUpdate)` — simulation-only subscription.
- `joinDaily(ctx, id)` — simulation-only opt-in.
- `selectVerifiers(ctx, id)` — simulation-only deterministic assignment.
- `enterDailyCall(ctx, id)` — simulation-only child-call creation.
- `finishDailyCall(ctx, id)` — simulation-only result snapshot and cleanup.
- `setDailyReminder(ctx, id, enabled)` — tab-only demo preference. As of S39 it schedules or
  cancels an in-app notification while this tab remains open; see the S39 addendum below.
- `leaveDaily(ctx, id)` — simulation-only cleanup.

**Do not add `join_daily`, `select_verifiers`, or any session-lifecycle method.**
The one durable effect uses the existing `vouch(public_key, method)` method
with `method: 'daily'`, always by the verifier/caller for the candidate. The
demo's schedule, roster, assignments, local result count, reminder and dev
clock have no production wire meaning.

### S39 addendum — Notification centre and authenticated simulation lifecycle

The notification centre adds **no contract method and no browser/OS notification**. Every function
below has wire method **none — simulation/UI lifecycle only**. The owner is always the authenticated
`{ serverUrl, publicKey }` pair; the demo store persists at most 100 sanitized rows under that scope.

- `publishNotification(owner, event)` — owner-guarded stable-id upsert into the active Redux/storage
  scope. Wire method: **none — simulation/UI lifecycle only**.
- `updateNotificationEvent(owner, id, status, payload?)` — owner-guarded transition to `active`,
  `consumed` or `expired`. Wire method: **none — simulation/UI lifecycle only**.
- `startNotificationRuntime(owner)` — starts the authenticated W1/W2 producer lifecycle and returns
  its cleanup. `startDemoNotificationRuntime(owner)` is the demo implementation. Wire method:
  **none — simulation/UI lifecycle only**.
- `recordMergeAbsorbed(owner, input)` — records the UI event after the existing merge workflow
  succeeds. It adds no merge or notification contract call. Wire method:
  **none — simulation/UI lifecycle only**.
- `simOfferCallInvite(owner)`, `simExpireCallOffers(owner)`, `simRestoreCallOffers(owner)` and
  `simForgetExpiredCallOffers(owner)` — create and reconcile one stable daily call-offer event for
  the active owner, including React StrictMode restoration. Wire method:
  **none — simulation/UI lifecycle only**.
- `scheduleDemoDailyReminder(owner, { dayKey, joinOpensAt })` and
  `cancelDemoDailyReminder(owner, dayKey)` — schedule/cancel the off-route, tab-lifetime in-app
  reminder. Reload, tab closure, logout or owner change cancels it. Wire method:
  **none — simulation/UI lifecycle only**.
- `simDailySessionState(owner)`, `simSelectVerifiers(owner, id)`,
  `simFinishDailyCall(owner, id)` and `simLeaveDaily(owner, id)` now publish or expire the stable
  W3 reminder/selection/thank-you event family. The public daily seam names remain the S38 names.
  Wire method: **none — simulation/UI lifecycle only**.

**What a real notification system still needs.** Authenticated recipient routing must happen on the
server, with stable server event ids, replay/cursor semantics, strict account isolation and delivery
while the notifications route is not mounted. This UI-only tab runtime proves the product lifecycle;
it is not that backend. **Do not invent `create_notification`, `schedule_reminder`, `join_daily`,
`select_verifiers`, or any call/session lifecycle wire method.** Existing durable domain writes stay
on their documented methods (`vouch`, merge methods, and so on); notifications describe those events
but do not replace them.

### S42 addendum — Account kind on the Digital Agent profile (`src/components/identity/agent/digitalAgentStore.ts`)

The beta (the network, not the pipeline — 15 Oct thread) asks each newcomer which of three things
they are. One new optional profile field, no new method, wire names unchanged:

- **`accountKind`** — `'person' | 'organisation' | 'contributor'` (`AccountKind` in
  `src/services/interfaces.ts`). Written once at sign-up through the existing **`set_values`** items
  (`{ accountKind }`) and read back from **`get_profile`** alongside `firstName` / `lastName` /
  `userPhoto` / `userBio` / `country` / `displayName`. Absent on every profile created before S42;
  the UI treats absent as "not stated", never as `person`.
- **Meaning.** `person` is the default door. `organisation` is **declared, not verified** in the
  beta — nothing checks it, and the UI says so. `contributor` records **interest in hosting a
  node**; there is no node runtime to point at yet, so the contract stores the kind and nothing
  else (no address, no endpoint). When the runtime exists, that is a new field, not a change to
  this one.
- **Today** the field lives on the localStorage Digital Agent record (`gloki.digitalAgent`) like
  every other profile field on `ui`; your `digitalAgentStore.ts` read path on `server-side` only
  needs to carry it through the mapper.
- **Not in scope:** the forum. The beta mounts `ThreadedDiscussion` on one discussion contract
  found through `src/services/forum.ts` (`getForumContractId()`); today that is a single seeded
  demo contract (`demo-forum-beta`, `discussion_contract.py`). The real layer returns the id of the
  one discussion contract the network shares — no new contract methods; `add_comment` /
  `get_comments` / `like_comment` / `delete_comment` as documented under S2.
- **S43 — forum bylines (`src/services/forum.ts`, `getForumParticipants(ctx)`).** Posts in the
  forum carry a name and a country flag. `ThreadedDiscussion` reads bylines from
  `state.communities.profiles`, which only a community's member list fills, and the beta has no
  communities. So the forum seam grows one read: `getForumParticipants({ serverUrl, publicKey,
  contractId })` returns the forum's authors as **`get_partners` rows** — `IPartner`,
  `{ address, agent, profile }` — and `ForumPage` dispatches the existing `fetchMemberProfile`
  thunk for each row that carries a `profile`, exactly as the community member flow does. Nothing
  in `ThreadedDiscussion` changes. **Your layer:** read the forum contract's `get_comments`, take
  the distinct non-deleted `author` keys, and for each return its Digital Agent profile contract
  (the same `address` / `profile` pair `get_partners` gives for a member). A row with an empty
  `profile` is skipped by the UI and that author shows as a truncated key. **No new contract
  method, wire names unchanged.** The demo stub (`src/services/demo/betaForum.ts`) answers with
  the comment authors and `profile = publicKey`, and seeds one welcome post from a persona so the
  path has something to show on `ui`; the real forum opens empty — nothing here asks you to seed.
- **S46 note — where `accountKind` lives on `server-side`.** The S42 text above assumed the
  `set_values` / `get_profile` community-profile shape. On `server-side` the Digital Agent profile is
  your `digital_agent_contract.py`, whose `set_profile(display_name, photo, country, languages)` has
  no slot for it, and contracts are yours. So the integration merge keeps `accountKind` in your
  identity-scoped local cache (`digitalAgentStore.ts`, persisted next to `vouchedBy` / `invitedBy` /
  `vouchMeta`; `useDigitalAgent` surfaces it). It survives a reload on the same browser and is lost
  on another device. **Your call, when you want it on the wire:** an optional `account_kind`
  argument on `set_profile`, or a separate `set_account_kind(kind)` beside it. The separate method
  is the safer of the two: contracts are immutable once deployed, so profiles that already exist
  would reject a `set_profile` call carrying a new argument, while a missing method fails only that
  one write. `get_profile` returning `accountKind` is then the only read change; the UI already
  treats absent as "not stated".
- **2026-10-28 — `set_account_kind(kind)` added (Eston, PR on `server-side`).** The separate method
  above, in `digital_agent_contract.py`: accepts `'person' | 'organisation' | 'contributor'`, refuses
  anything else with `{'error': 'unknown account kind'}` and writes nothing, and otherwise merges
  `accountKind` into the same `profile` document, so `get_profile` returns it with no read change and
  a later `set_profile` keeps it. The UI calls it right after `set_profile` (sign-up and profile edit)
  and reads it back through `readDigitalAgentProfile`; the local cache stays as the fallback. Only
  profiles deployed after this carry the method. Checked on a local node
  (`ghcr.io/ouripoupko/ibc:latest`): on a new profile, a valid kind is stored and survives a later
  `set_profile`, an invalid one comes back as the error reply on the `contract_write` event (which
  also answers the ballot guards' "Please confirm": the SSE `reply` does carry the return value);
  on an older profile the node acks `set_account_kind` with a `null` reply and stores nothing, so
  nothing breaks. In the app, a sign-up stored the kind on the contract, it came back after
  clearing the browser and logging in again, and a profile edit updated it.

### 2026-09-25 addendum — Initiative ballot guards (`docs/contracts/2026-09-25-initiative-ballot-guards.py`)

**Status: applied by Ouri on `server-side` on 2026-10-28** (four helpers + ten replaced methods,
verbatim). Initiatives deployed before that keep the open methods described below; see "Deployment
compatibility". The "Please confirm" question and the remaining gaps further down are still open.

Before the patch, the live `gloki_engage_initiative_contract.py` enforced none of the ballot rules the UI enforces
(re-verified 2026-09-25 on `origin/server-side` @ `d930a9e`, byte-identical to `3b563fa`). Any identity
key can move the stage, rewrite the text, change the budget, flip the vote's status flag (which nothing
reads), or `allocate` any number of credits. Because `get_results` sums √credits per voter, one caller
with 10,000 credits casts 100 votes, as many as ten rule-following voters together. A write sends its
identity key in the URL with no signature (`/ibc/app/<key>/<contract>/<method>?action=contract_write`),
so all of this takes nothing but curl, and any non-UI client (an MCP server, a bot) inherits none of
the UI's gates.

**Rulings (Eston, 2026-09-25).**
- **R1:** `set_stage` and `set_details` are open to the initiative's author or a co-author only (the
  UI's `isAuthorOrCoAuthor`). `add_co_author` gets the same guard; otherwise any key could make itself
  a co-author and pass the rest.
- **R2:** after creation, `set_details` changes the text only in the Problem stage.
- **R3:** `set_credits` / `set_status` are fixed at 100 credits per voter, and the vote is open exactly
  while the stage is `vote`.
- **R4:** one final ballot per person.
- Beyond R1–R4, and matching what the UI and the demo stub already do: `set_stage` only accepts the
  next stage in order, and `remove_vote` closes with `upvote` / `downvote`.

**How to apply it:**
- Add four private helpers and replace ten methods, as listed in the patch header.
- No imports, no new `Storage()` entry, no `__init__` change, no signature change.
- The only builtin used is `str()`, which the contract already relies on (`get_proposals`). The type
  checks avoid `isinstance` / `int` / `dict` on purpose, since those are unconfirmed in the sandbox and
  a missing name would stop every ballot.
- The patch shares no method with the S34 or S40 patches, so the three apply in any order.
- Every refusal returns `{'error': …}` and writes nothing (the `stake` convention); success returns
  `None`.
- Refusal strings reuse the demo stubs' wording wherever the rule is the same.

Each guard, and what the UI does with its refusal today:

- **`set_details`.** Creation is unchanged: with no `details` yet, the first writer becomes `author`.
  After that the caller must be the author or a co-author (`'Only the author or a co-author can edit
  this initiative'`), and the stage must be `problem` (`'The initiative text is frozen after the
  Problem stage'`). *UI:* the UI calls it only at creation (`createInitiativeOnChain` on
  `server-side`, `createInitiative` in `src/services/contracts/community.ts` for the demo), and there
  is no edit screen, so in normal use it never meets this refusal. The exception is the creation race
  under the gaps below: `createInitiativeOnChain` ignores the refusal and publishes the initiative
  anyway.
- **`set_stage`.** The caller must be the author or a co-author (`'Only the author or a co-author can
  advance the stage'`), and the stage id must be known (`'Invalid stage'`). The stage may advance only
  one step along `problem → discussion → proposals → vote → mandate` (`'Stages can only advance one
  step at a time'`), the same order and messages as the demo stub. *UI:* `StageAdvanceBar` and
  `InitiativeStagePanel` only offer an author or co-author a one-step advance, so only a race (two
  co-authors clicking at once) or a stale view meets the refusal. **Neither component reads the write's result**, so
  the UI shows a refused advance as successful until the next fetch.
- **`add_co_author`.** The caller must be the author or a co-author (`'Only the author or a co-author
  can add a co-author'`). *UI:* both callers already run as author or co-author: accepting a
  modification suggestion, and accepting a merge *into* this initiative. Both treat a failure as
  non-fatal. Both flows need suggestion and merge-proposal methods the live initiative contract doesn't
  have, so today they only run in the demo.
- **`upvote` / `downvote` / `remove_vote`.** Allowed only in the `problem` stage (`'Problem voting is
  closed'`). `remove_vote` closes with the other two, so the tally that justified the advance can't
  change afterwards. *UI:* the vote control only mounts at `problem`, so only a stale view meets the
  refusal. `problemVoteApi` returns the
  result unchecked, and the optimistic tally corrects itself on the next fetch (a direct refetch on
  `ui`, the SSE-driven `useContractSync` on `server-side`).
- **`get_config`.** Now computed, never stored: `{credits_per_voter: 100, status: 'open' | 'closed'}`,
  with `'open'` only in the `vote` stage. The shape is unchanged and it is still a pure read. *UI:*
  QVFlow uses `credits_per_voter` as the heart pool (still 100); nothing reads `status`.
- **`set_credits` / `set_status`.** Always refused (`'The vote budget is fixed at 100 credits per
  voter'` / `'Voting opens and closes with the Vote stage'`). *UI:* nothing calls them; `qvApi`'s
  `setCredits` / `setStatus` are unused exports.
- **`allocate`.** Every rule, with its refusal:
  - The stage must be `vote`: `'Voting is not open'`.
  - The caller must have no earlier ballot: `'You have already voted'`.
  - The allocations must be a JSON object: `'Allocations must be an object'`.
  - Every key must be a proposal id as `get_proposals` returns it: `'Unknown proposal'`.
  - Every value must be a whole number ≥ 0, and JSON booleans are refused: `'Credits must be whole
    numbers'`.
  - Zero entries are dropped, and at least one entry must remain: `'Ballot is empty'`.
  - The total must be ≤ 100: `'Exceeds credit budget'`.

  *UI:* QVFlow sends one ballot, only at `vote`, with h² credits per solution and a total within the
  pool. It then locks ("votes can't be changed"). `qvApi`'s `throwIfContractError` turns a refusal into
  a thrown error, which QVFlow catches with **`console.error` only**: no message is shown and the
  ballot stays open.

**How this was checked.** A scratch harness (not committed) ran the live contract and the patched one
on the real `storage_interface.py`, with in-memory stand-ins for pymongo/bson. Every UI call sequence
above still succeeds, every exploit is refused with nothing written, and every read stays write-free
(76/76 checks). It passes 76/76 again when the contract code gets only the builtins production
contracts use (`len`, `range`, `round`, `str`). A control run with an `isinstance` check put back
fails there with `NameError`, so the restricted run does catch unconfirmed builtins. An independent
review found no way past R1–R4 for a caller using their own key, and no UI call that the patch
refuses.

**Please confirm (Ouri):** does the `contract_write` SSE event's `reply` carry the method's return
value? On `server-side`, `contractWrite` resolves with `event.reply` (`watchForChainAck` in
`eventStream.ts`). If `reply` is only an acknowledgement, the guards still hold, but the UI can't see
any refusal. The harness can't answer this.

**D1, answered by the bridge code.** In the in-repo `storage_interface.py`, `Collection.__contains__`
is `find_one({'_id': item})` and does not coerce a hex string to an `ObjectId`; `Document(...)` does
coerce. So `x in self.proposals` and `x in self.comments` are always False for an `append()` id, and
`allocate` instead checks ids against `str(key)` over `self.proposals` (the `get_proposals` pattern).

If the server runs this bridge, every live method that uses this test does nothing on every call
today. That is the four named in the S35 question (`delete_comment`, `like_comment`,
`request_expert_review`, `add_expert_review`), plus `suggest_proposal_merge` and
`decide_merge_suggestion`, which use the same test. S34's `vote_comment` and `add_impact_assessment`
behave the same now that S34 is applied (2026-10-28). The `.exists()` fix given there applies to all eight; it is not part
of this patch.

**Deployment compatibility.** Each initiative contract keeps the source it was deployed with. Only
initiatives deployed by an updated client after this lands are guarded. Existing ones keep the open
methods, and so does anything a stale cached bundle deploys (see "The client supplies the contract
source" below). The UI needs no change for either generation, because every call it makes passes the
guards. The demo stubs are unchanged and stay permissive.

**Known remaining gaps (not in this patch):**
- **Voter eligibility.** The Members-only and Verified-only stage rules (`DEFAULT_STAGE_PERMISSIONS`,
  `src/services/trustModel.ts`) are enforced only in the UI. Membership lives on the community contract
  and verification on the Digital Agent. The authoritative trust root, the signature and key-custody
  model, and the protected-operation matrix are all part of the open **G2** decision in Eston's
  production web-of-trust record (`docs/superpowers/specs/2026-09-17-production-wot-decisions.md`).
  They are deliberately not designed here.
- **Identity keys are public, so the guards don't stop impersonation.** The guards check *which key*
  is calling, but the contract publishes the keys it checks:
  - `get_roles` returns the author and co-authors.
  - `get_votes`, `get_allocations` and `get_stakes` return every participant's key.
  - The community's initiative references carry the author's key as `agent`.

  A write sends its key in the URL with no signature, so anyone who reads a key can act as its holder.
  They can advance stages as the author, or cast a participant's ballot. R4 then makes that forged
  ballot final, and the real voter gets `'You have already voted'`. The guards still enforce the
  budget, the vote window and one ballot per key. Stopping a deliberate impersonator is the G2
  signature and key-custody decision.
- **Creation race.** Whoever calls `set_details` first becomes the author, and with it gets stage,
  text and co-author control. A new contract's id can be seen before the creator's `set_details`
  lands, because the author's `?action=get_contracts` lists it. `createInitiativeOnChain` ignores the
  `set_details` reply and calls `add_initiative` regardless, so an initiative whose race was lost still
  gets published. This survives G2.
  - UI fix: before `add_initiative`, check the reply, or check that `get_roles().author` is the caller.
  - Question for Ouri: can the runtime fix the author at deploy time? The deploy request already
    carries `pid`.
- **The client supplies the contract source.** The deploy request carries the code (a `?raw` import),
  and the community's `add_initiative` appends any object. So anyone can deploy the old unguarded
  source, or a modified one with invented results, and register it in any community. A stale cached
  bundle will also deploy the old source. Closing this needs the server to pin the initiative code
  (for example, with a hash allow-list), or the UI to check the code before listing an initiative.
- **Stage readiness is not enforced by the contract.** The member count lives on the community
  contract, so thresholds such as half the active members seconding before `problem` → `discussion`
  stay UI-only. Moving from `vote` to `mandate` has no readiness check even in the UI
  (`VoteActivityCard` passes none), although the ballot says "The vote completes when 75% of members
  have taken part". With R3, when voting ends is the author's call alone.
- **`allocate` accepts any stored proposal,** including merged ones and the unreviewed ones the
  ballot hides (QVFlow shows only expert-reviewed solutions once any exist). `useMandate` picks the
  winner from all results. This can't happen today, because reviews and merges don't work until the
  D1 fix, but it can once they do.
- **`mark_merged_into`** is still open to any key, so anyone can put a "merged into X" banner, linking
  to X, in front of an initiative's visitors. It can't be author-gated without changing the merge
  flow, because the *target's* author marks the *source*. It needs a flow decision (for example, the
  source's author confirms).
- **`endorse_expert`:** one endorsement, including a self-endorsement, adds a key to `experts`. Any
  future expert gate (such as `add_expert_review` above) is only as strong as this.
- **`add_proposal`, `approve` and `withdraw_approval`** have no stage check. A solution added during the
  vote can appear on the ballot, because the ballot falls back to all solutions when none is
  expert-reviewed.
- **Still open from earlier sections:** `add_expert_review` (needs an expert gate) and
  `decide_merge_suggestion` (needs an author gate) have no caller check on the live contract.
- **Future writers.** Any new method that writes the `details` or `roles` documents needs the same
  author/co-author guard, or it reopens R1.
- **Refusal codes.** Refusals are English strings with no stable code. The seam-wide convention is
  item 41 in §B of `docs/superpowers/specs/2026-09-06-s35-panel-verdict.md`.

### 2026-10-28 addendum — App-wide verification contract, three phases (`src/services/verificationRegistry.ts`)

> **2026-12-13:** `get_status` now answers verified people only; see "The list of verified people is
> closed" near the top for the reads that replaced the public one.

**Built on `server-side` by Ouri.** The verified list in `src/assets/contracts/gloki_verification_contract.py`
is now the **only** source of truth for "verified", across the whole app and independent of communities.
The local `vouchedBy` count (Digital Agent store) and the community contract's `get_vouches` no longer
decide trust: `useVerification`, `useCommunityTrust`, the hub, the community Identity page and the stage
gates all read it through `src/hooks/useVerificationRegistry.ts`.

**Why three phases.** "Four verified people vouch for you" can't verify the first four people. By V (people
verified app-wide):

| V | Phase | Unverified person sees | Needed to register |
|---|---|---|---|
| no contract | founder | one **Get verified** button ("If you are Eston or Ouri…", a deliberate reminder that this bootstrap is an open issue) | nothing — deploys the contract and becomes its steward |
| 1–3 | sequential (#2–#4) | every verified person, each with **Ask**; one candidate at a time, everyone else sees "someone else is being verified" | a vouch from **every** verified person |
| ≥ 4 | open (#5 on) | the existing four-option page | 4 vouches from verified people |

**Where it lives (revised 2026-10-29).** The founder deploys the verification contract on **their own
agent and node**. Where it lives is published on the central application account (`.env`:
`VITE_APPLICATION_SERVER_URL`, default `https://gdi.gloki.contact`; `VITE_APPLICATION_AGENT`, default
`gloki-application`; read only in `src/services/applicationServer.ts`; overridden by `.env.local` or the
`github-pages` environment variables in `deploy.yml`) in a second contract,
**`gloki_engage_application_settings.py`** ("gloki engage application settings",
`src/services/applicationSettings.ts`):
- `get_verification()` → `{contract, hosts: [{server, agent}]}`; `contract: ''` means verification
  hasn't started (the founder phase).
- `register_verification(server, agent, contract)`: the first call fixes the contract id; a different id
  later is refused (`'Verification has already started'`, which settles two founders racing); the same id
  adds another host. That is the slot for future stewards who join the verification contract, so no
  single account is the only way in.

Every client reads the settings first, then calls the verification contract on a listed host (today the
first). Users **don't join** it: every call goes through the host agent, so `master()` is always the
host and each method takes the acting key as an argument (no signatures — the same trust model as
everything else today). Write acks arrive on the host agent's stream, so writes use
`openScopedAckStream` (`src/services/eventStream.ts`). Founder sequence (`becomeFounder`): deploy on own
agent → `initialize` → deploy the settings contract on the central account if it doesn't exist yet
(registering the account on first use) → `register_verification`. Verification contracts deployed under
`gloki-application` by the first version of this code are ignored.

**Contract methods** (every refusal returns `{error}` and writes nothing):
- `initialize(steward, address, profile)` — first call only; the steward is verified (`method: 'founder'`).
- `get_status()` → `{ steward, verified: [{key, at, method, vouchers, address, profile}], candidate,
  candidateSince, requests: [{requester, approver, address, profile, at, status}], vouches: [{voucher,
  requester, at}] }`. `address`/`profile` are the person's node and Digital Agent profile contract, so
  names resolve without any community (`personSummary`).
- `request_vouch(requester, approver, address, profile)` — approver verified, requester not; while
  V ≤ 3 the first request claims the one candidate slot and others are refused.
- `vouch(voucher, requester)` / `decline_vouch(approver, requester)` — records the answer; a vouch alone
  verifies no one.
- `register(newcomer, vouchers, address, profile)` — **the only way onto the list after the founder.**
  Every voucher verified, listed once and with a recorded vouch; while V ≤ 3 the newcomer must hold the
  slot and the vouchers must be exactly the verified list; at V ≥ 4, at least 4. The app calls it
  automatically once the vouches are in (`useVerificationRegistry`), with a **Complete verification**
  button as a fallback.
- `reset_candidate(steward)` — steward only; frees the slot and drops that candidate's requests.

**Seam.** `src/services/verification.ts`: `getVerificationState`, `listVerifiedMembers`, `requestVouch`,
`respondToRequest` now run on this contract. Invitations, the video call and the daily session stay
simulated and **can't verify anyone** (their vouches never reach the contract). `requestVouch` now
resolves at once with a `pending` request; there is no simulated reply.

**For the `ui` branch (Eston).** There is no demo support for the founder and sequential phases. A stub of
`src/services/verificationRegistry.ts` that reports V ≥ 4 with the 30 demo personas as the verified list
keeps the demo on the familiar four-option page.

**Checked.** An in-memory harness (40 checks) and a walk on a local IBC node (20 checks, throwaway agent)
covered all three phases and every refusal. The node walk also answers the ballot-guards question
above: the `contract_write` event's `reply` **does** carry the method's return value (refusals arrived
through it).

### 2026-10-28 addendum — Initiatives are used without joining them (`src/services/contractHosts.ts`)

**Built on `server-side` by Ouri.** Members never join an initiative contract: joining would put every
transaction through consensus. Every read and write goes to the creator's node through the creator's
agent: the `{address, agent}` in the community's initiative reference, or the `:host/:agent` in the
`/initiative/...` route. Because `master()` is then always the creator, **every member-specific method of
`gloki_engage_initiative_contract.py` takes the acting member's key as an explicit `agent` argument**
(27 methods: `set_details`, `set_stage`, the endorsements, the problem vote, comments and cause votes,
proposals and approvals, expert reviews, merge suggestions, impact assessments, `allocate` /
`get_my_allocation`, and the conviction methods). The ballot guards above check `agent` where they used
`master()`.

**Seam.** `contractHosts.ts` keeps `{contractId → host server, host agent, member methods}`;
`contractRead`/`contractWrite` (`api.ts`) route a registered contract to its host and add
`agent: <signed-in key>` to exactly the methods in `INITIATIVE_MEMBER_METHODS`
(`services/contracts/glokiEngageInitiative.ts`). No flow API or component changed. Registration happens
when a community's initiative list loads (`fetchCollaborations`), on the initiative route
(`InitiativeView`, from the URL), at creation, and, for `/mandate/:communityId/:mandateId`, through
`useInitiativeHostReady`, which loads the list first. Writes through the host are confirmed on the host
agent's stream (`openScopedAckStream`), and `eventStreamService.watchContract` follows each foreign-hosted
initiative's events on its host node, so `useContractSync` still sees other people's writes.

**For the `ui` branch (Eston).** The demo stubs ignore the extra `agent` value, so no stub change is
needed; demo initiatives are never registered.

**Compatibility.** Initiatives created before this keep the old contract (no `agent` parameters); member
actions on them fail. Create new issues.

**Trust model.** Same as everywhere today: anyone can send any key as `agent`. Signatures are the G2 / H1
work.
