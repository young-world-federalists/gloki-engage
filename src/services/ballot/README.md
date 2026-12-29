# Secret ballot

**Status, 14 December 2026:** built for the pilot and walked through in the app with five members
and two ballot boxes on a local node. Not audited by anyone outside, not deployed, ibc-go unchanged.
Off unless a build names ballot boxes (`VITE_BALLOT_NETWORK`); the demo layer is untouched.

It is the ballot box from the 8 December call: the ledger never shows how a member voted, and no
one sees totals before the close. Since 14 December a member has one ballot paper per community,
taken when they join, so a vote is one visit.

## What a member sees

A member does nothing ahead of a vote. When they join a community the app registers a ballot
paper for them there, without a prompt (a member from before gets it the first time they open the
community). An issue's authors can make its vote secret on the Vote stage, as long as nobody has
voted: they choose when voting closes, and the vote is open at once. Its voter list is the members
who may vote and have a ballot paper at that moment, and it does not change afterwards. A member
fills in the same hearts ballot as before and casts it: one visit, no approval window, about two
seconds. The page says that the ballot boxes hold the ballot and by when it will be in the box,
then that it is in, and after the close shows the totals. Someone who joined after the vote was
set up is told they are not on its list; every later vote has them. A member can also make the
ballot without sending it and paste its code into a box's own page, for instance in Tor Browser.

The ballot paper's key lives in the browser. A member who opens the community in another browser
is told so, and can bring the key over (copy and paste) or, if the first browser is gone, take a
new paper there with a passkey approval. A new paper counts from the next vote set up; a running
vote goes by the paper they had.

## How it works

1. **Ballot papers and roll.** A community's contract keeps its members' ballot papers: the
   public key of a Semaphore identity each, registered by the member in their own name
   (`take_ballot_paper`; `replace_ballot_paper` for a new one, up to ten in all). The device
   derives the key from one secret it keeps and the community's id, so papers in two communities
   cannot be matched. The organizer's node holds `SecretBallot.sol`, one per issue, linked from
   the issue by one property. Setting a vote up copies the current paper of every member who may
   vote onto its roll (`add_voters`, forty at a time) and opens the poll; from the first poll on
   the contract takes no one new. So every ballot of a poll proves membership in the same roll.
   A roll that still grew would date a ballot to the gap between two additions, and that was the
   reason for the earlier "papers first, then voting", which cost every voter a second visit.
   **The roll is the organizer's word, checked on every device:** a member's device reads the
   community's papers from its own copy of the community and compares. It counts as fellow voters
   only members who may vote and whose current paper is on the roll, makes no ballot among fewer
   than three, warns when the roll holds papers it cannot place, and says how many of the members
   who may vote are on it (`crowd.ts`).
2. **Ballot.** The device commits to its choices, seals them to a future round of the boxes' drand
   chain (tlock) and proves in zero knowledge: "I hold a ballot paper on this roll, and this is my
   one ballot." It seals only to the chain the app was built with, and only if the round comes at
   least a minute and at most an hour after the close. **Before it makes a ballot it has asked both
   boxes for a digest of the vote** (`voteDigest`: contract, poll, subject, roll root, scope,
   choices, credits, closing time, chain and round) and compares it with its own reading. A box
   works the digest out from what it reads on its own rounds, so the question asks the
   organizer's node nothing. The page asks when it shows an open vote, for every member who opens
   it, voter or not, so the question says nothing about who is about to vote; the ballot uses that
   answer. If the boxes' digests differ from the device's, it makes no ballot and says something
   about the vote does not add up; if a box cannot answer, it makes no ballot yet. An
   organizer's node that showed one member a vote of their own (another roll, another scope) to
   recognise their ballot is caught here. The poll's scope is no longer chosen at set-up: the
   contract derives it from the issue and the poll's number, and the device works it out too.
3. **Box.** A ballot box is a small program beside an ordinary node and a drand daemon, with its
   own agent, a guest of the contract. It hands ballots in under its own name. The contract checks
   the proof and ignores the sender.
4. **Hand-in.** Where the build gives two boxes with hand-in keys, the device seals the ballot to
   one box (HPKE, X-Wing) and gives it to the other, once each way round. The box that receives it
   cannot read it and keeps no address or time of arrival. **Each sealed ballot carries a ticket:**
   a second Semaphore proof, on the same roll, under a scope of its own (`ticketScope`), whose
   message names the one sealed envelope that box carries. One ticket per box (`ticketsFor`), never
   one for both: the envelope a box carries is sealed to the other box, and the envelope sealed to
   itself reaches it through the other box, so a ticket that named both would let it tie that
   envelope to the address the ticket came from. (Until 22 December 2026 a device made one ticket
   naming both; a ballot made before then keeps its ticket.) The carrying box checks the ticket, keeps one
   envelope per ticket and poll (and remembers the ticket until the close, so an envelope it has
   passed on cannot come back to be carried again), and never passes the ticket on. So a box cannot pad its
   partner's group with junk of its own making, and nobody can fill a box with junk to crowd real
   ballots out: every envelope takes a real voter's ticket, and one voter's tickets all have the
   same nullifier. At a collection (hourly by default, the last one
   ten minutes before the close) it passes a poll's ballots on, shuffled, in groups of three or
   more. The box they are sealed to opens them, checks them and hands them in together, shuffled.
   After the last collection nothing waits: a ballot is passed on and handed in by itself, at
   once. `handin.ts` holds the rules; both boxes and the device
   read them from there.
5. **Close.** The drand daemons sign the closing round together, when its time has come and not
   before. Then the boxes (or any member) decrypt the ballots and hand the openings to the contract,
   which checks each against its commitment and counts.
6. **Counted again on each phone.** The contract keeps every ballot's proof. Once the result is
   out, each member's device fetches the round's signature, checks every ballot's proof against
   the roll, refuses a repeated nullifier, opens each ballot itself and compares its totals, the
   counted and the spoiled with what the ledger says (`recount` in `tally.ts`). A ballot the ledger
   still shows sealed but that opens on the device also makes it disagree: a result cannot leave
   valid ballots out by never opening them. Each device does this once per finished vote and keeps
   the verdict. The page then
   says "Counted again on this device: the result agrees", or warns in red that it does not. The
   result is no longer only the organizer's node's word.

## Who can see what

- **Whoever has the ballot's address:** the roll as keys with no names, how many ballots are in,
  and after the close every opened ballot's choices, with no name on it.
- **Whoever can read the community** (its members, for a members-only one): which member holds
  which ballot paper, and with the ballot's address who is on a vote's roll.
- **The organizer's node:** the same, plus the network address of every reader. The app asks it one
  question (`get_vote`), the same for every member, every 15 seconds; nothing in it names the member
  or their ballot. It asks nothing at the moment a ballot is handed in. Its answer can differ per
  reader, so the device compares it with the boxes' digest before voting (above).
- **A ballot box, with sealed hand-in:** the addresses that gave it sealed ballots it cannot read,
  and, from the other box, the same people's ballots in a shuffled group of three or more. Not
  which ballot is whose, and no choices before the close. After the last collection, ten minutes
  before the close, there is no group: a box sees an address and then that one ballot. The two
  boxes' stewards together could work it out at any time.
- **A ballot box, without it** (one box, no keys, or the fallback below): the address a ballot came
  from together with the ballot, unless the member pasted it in through Tor.
- **What a box asks the organizer's node:** nothing at the moment a ballot arrives, on the sealed
  and on the direct way. It reads the roll and the ballots on the ledger on its own rounds (every
  15 seconds) and checks an arriving ballot against that. It asks about single ballots only when it hands a group in. A ballot for a
  vote the box has not read yet is turned away with "not ready" and asks the node nothing; the box
  looks at a vote when it starts serving it and when it starts up, so that lasts seconds.
- **Someone reading the ledger:** ballots arriving in groups at collection times, in an order the
  box made up.
- **The member's own node:** that they took a ballot paper for the community, once. Nothing per
  vote: the ballot never passes through it.
- **The website's host:** the network address and the time of a device that fetches the two proof
  files (5 MB), which happens when it makes a ballot (under Known limits).

## Run it

```sh
npm ci
npm run test:ballot                  # 57 tests, no node needed (fetches 5 MB of Semaphore files once)
node tools/ibc-check/ballot.mjs      # the contract on a local node: 72 checks, recount included
node tools/ibc-check/community.mjs   # the community's ballot papers among its checks: 27
node tools/ibc-check/ballot-box.mjs  # two whole votes through two pairs of boxes: 60 checks
```

Two build settings are read by the app:

- `VITE_BALLOT_NETWORK` is one line of JSON: `chain`, `boxes` (shape in
  `tools/ballot-box/README.md`, section 3) and, optionally, `sources`, a list of the addresses a
  round's signature is fetched from when a device counts. Without `sources` the boxes are the
  sources.
- `VITE_BALLOT_CHECK` says in plain words who checked the ballot code and when. It is shown on the
  pilot's pages only; empty, they say the software has not yet been checked by an outside party.
  Leave it empty until a check has happened. `tools/pilot-site/publish.yml` and
  `tools/main-site/publish.yml` pass it on (the main site has no pilot pages);
  `.github/workflows/deploy.yml` does not, so staging's pilot pages always say the software is
  unchecked.

`tools/ballot-box/README.md` is the stewards' guide (drand ceremony, box, reverse proxy). The app's
side is `src/services/contracts/secretBallot.ts`, `src/hooks/useSecretVote.ts` and the
`SecretVote*` components of the voting flow.

## Checked

- **On ibc-go v0.2.0 (51a1f8f):** Semaphore's own Groth16 verifier, unchanged, runs on the node's
  EVM; `cast` answers in about 0.1 s. The contract's Merkle root matches the device's after every
  write to the roll, also forty keys in one write.
- **With two real drand daemons (v2.1.9):** key ceremony, rounds, a vote sealed to a round and
  counted by the boxes on their own within about 80 s of the close.
- **In the app, at 360 px, in English, French and Swahili:** set-up by an author, three members
  enrolling, a ballot cast from the app (1.7 s on a desktop), one pasted into a box's page from
  another browser, a ballot key carried to a second browser, the count, the totals.
- **Sealed hand-in, in the app** (two boxes with keys, collections every 90 s for the test): three
  members cast in English, French and Swahili, about 1.7 s each. The device made two requests to
  the boxes and none to the organizer's node. Each page showed "The ballot boxes are holding your
  ballot" with a time. The boxes held two ballots over a collection, and put all three on the
  ledger together after the third came. Then the pages showed "Your ballot is in the box".
- **One box down, in the app:** a second vote. The first member cast with both boxes up, then one
  box was stopped. The next two devices found it away and handed their ballots to the other box
  unsealed as well, by themselves; that box put them in after the last collection. The first
  member's ballot stayed stuck between the boxes. Once the promised time had passed the page said
  "Your ballot has not arrived yet"; "Send it again" put it in within seconds. The stopped box
  was started again, both emptied what they held, and the count was 3 of 3 with the right totals.
- **Phone:** about 2.5 s per ballot in Chromium slowed 6 times, 5 s slowed 20 times, plus a
  one-time 5 MB download. Emulated only; `tools/ballot-box/bench/` is the page for a real phone.
- **Review of the sealed hand-in:** one independent model review of commit d95554a. It found the
  encryption used correctly (base mode, fresh each time, bound to contract, poll and box). It
  found that anyone could make devices fall back to a direct hand-in by keeping a box busy, that
  a box could drop ballots its partner passed on when busy or when its node did not answer, that
  oversized junk could block a box's requests to its partner, that a second try was counted as
  another ballot in a group, and that a pasted sealed code could land on the one box able to
  read it. All of these are fixed and checked. Not fixed, and stated under Known limits: no cover
  in the last ten minutes, and the need for both boxes.
- **Ballot papers first, then voting (2026-12-13), in the app; replaced the next day, kept as
  the record of what was run:** a vote inside a members-only
  community with four verified members, two boxes and two real drand daemons. Three took a ballot
  paper in English, French and Swahili and saw when voting opens. "Move to Mandate" before the
  count was refused with a plain message. Thirty seconds after the opening the three cast; the
  fourth, who had waited, was told that ballot papers are no longer given out, and the contract
  refused the enrolment. The boxes put the three ballots on the ledger together at the next
  collection and counted them after the close: 6 and 3 votes, 3 of 3. The issue then moved to
  Mandate.
- **Review of the whole branch before the handover (2026-12-13):** two independent model reviews.
  The main finding: the list of voters grew while ballots were cast, each ballot named the list
  as it stood, and whoever saw a ballot arrive (a box, or the organizer's node on the unsealed
  path) could narrow down who cast it by the size of the list it named. Papers first closes that:
  every ballot of a poll names the same list. Also fixed: an empty count named a winner, an issue
  could move to Mandate before the count, a box asked the organizer's node about a ballot the
  moment it arrived, what the app had read for one person stayed in memory after sign-out, and
  the deploy workflow did not pass on the ballot setting.
- **One ballot paper per community (2026-12-14), in the app, twice.** First walk: a new
  members-only community, four verified members. Each got a paper when joining, with no window
  from their node. The author set the vote up in 8 seconds (one field). Four members voted in
  English, French and Swahili, one visit each, about 2 seconds, no window; one of them first
  carried their key to an emptied browser. A fifth, verified and let in after the set-up, was told
  they are not on the voter list. The boxes put the ballots on the ledger together and counted 13
  and 15 votes, 4 of 4; the issue moved to Mandate. A member whose browser was emptied saw the
  notice on the community page in three languages and took a new paper (one passkey window).
  Second walk, after the review below: five members; three voted; a copied key was shown not to be
  the device's secret and worked in an emptied browser; a device refused a vote whose scope it had
  already used ("carries the same mark"); three members then replaced their papers, and the
  member who had not voted was refused ("Only 2 of the voters on the list..."), with the footer
  reading "On the voter list: 2 of the 5 members who may vote"; a member back on their first
  browser took a third paper with a fresh key.
- **Review of one paper per community (2026-12-14):** one independent model review of the
  change. Found and fixed: a device counted a replaced paper as a fellow voter, so an organizer
  could have listed one real voter beside papers nobody holds (now only current papers count, and
  the page says how many members who may vote are on the list); with one key per community, a
  lying organizer's node could repeat a poll's scope and link one member's ballots across two
  votes (a device now remembers every scope it voted under and refuses a repeat); the key a
  member copied out was the device's secret for every community (now the key of that one
  community); a box asked the organizer's node for a poll it did not know when a ballot arrived
  (now it answers "not ready" and asks nothing; the check counts the box's reads); a member could
  replace papers without end (ten at most); taking a paper again on a device that had one failed
  for good (each paper has its own key); two tabs could make two device secrets; the keys of no
  secret (points with a zero coordinate) were accepted; the organizer's card could sit disabled
  after a failed read. Stated under Known limits, not fixed: what a lying organizer's node can
  still do to a member who votes from two devices.
- **Last review before the handover (2026-12-14):** three independent model reviews, given the
  code and no conclusions (security, bugs, design). Security found that an organizer's node could
  show one member a vote of their own (a roll or scope nobody else has) and recognise their ballot
  at a box; that a box could pad its partner's group with junk so that a single real ballot stood
  alone; that a flood of junk could crowd real ballots out of the sealed way; that a box still
  read the ledger when a direct ballot arrived; that the result rested on the organizer's word;
  and that made-up ids could spend a box's allowance for new votes. Fixed by the boxes' digest,
  the derived scope, tickets, the stored proofs and the recount on each device, and a separate
  allowance for look-ups. The bug review found that "Move to Mandate" let an unreadable secret vote
  through, that a failed read made an issue look unlisted, that "Send it again" failed silently,
  that a node that hangs a read held up every other read of it, that the organizer's card counted
  voters before everyone's standing was known, and smaller things; all fixed. The browser walk
  after them found that the home page asked the nodes for every community again at every change
  of state: for a person in a dozen communities, over 2,000 reads in 4 seconds, without end. Fixed
  (each read once per page and person; changes come through the contracts' events). A fourth
  review, of these fixes, found gaps in them, now closed: a ticket could be sent back to a box
  after its envelope had gone on, so a box could still pad its partner's groups; a result could
  leave valid ballots out by never opening them and still pass the recount; the boxes were asked
  about the vote at the moment of voting, also on the Tor path; the organizer's voter count could
  treat a member as unverified when a read failed; votes set up before the derived scope could
  no longer be read or move on. Checked again: `ballot.mjs`, `ballot-box.mjs` (58), and a second
  browser vote in three languages, where each page asked the boxes about the vote when it
  opened and asked them nothing more than to take the ballot when its member voted; counted 3
  and 5, 3 of 3, and each page's recount agreed.
- **The same day, in the app, at 360 px:** five members took new papers (English, French,
  Swahili), the author set a vote up through the one-field form, four voted in three languages in
  about 2.5 s each (two proofs and the boxes' digests now), the boxes put the four in together at
  the next collection, counted them after the close, and every member's page said the count
  agrees.
- **Review of the ballot itself:** two independent model reviews. The first found that the page
  told the organizer's
  node which ballot was whose, that an unusable link fell back to an open vote, and that an
  enrolled "commitment" could hide several identities. All three are fixed and tested. The second
  confirmed those fixes and found that an author could remove the link in mid-vote; the app now
  refuses that (the issue contract itself does not; the note for Ouri says so).

## Decided for now, easy to change

- Tree depth 16 (65,536 voters). The organizer's voter list is the community's members who may vote.
- A vote needs at least 3 voters on its roll, and a device makes a ballot only among 3 members who
  may vote and hold the paper the roll names for them.
- A member can take ten ballot papers in a community in all (`MAX_PAPERS`, `IDENTITIES_PER_GROUP`).
- The form asks for the closing time only (at least 10 minutes ahead; it suggests 7 days).
- Hand-in rules (`HANDIN_RULES`): a collection every hour, the last one 10 minutes before the
  close, groups of 3 or more. A steward can set others in the box's settings, the same on each box
  of a pair.
- A ballot goes sealed between the two boxes or waits, in every secret vote (Eston, 26 December
  2026; before that only the pilot did). No ballot is made until both boxes confirm the vote; the
  page names a box that has not and asks again each minute (every five seconds, for a minute at
  most, while every missing box says it carries the vote and is only still reading it). When a box does not take its part, the
  send has failed and the ballot stays on the device, sealed, for "Send it again". A build with
  fewer than two boxes that have hand-in keys still hands ballots straight to every box.
- Ballots can be opened for 24 hours after the close. A result is shown once every ballot is
  counted, or when that time is over.
- The app's build names the boxes and their chain. Where a community keeps that list is open.

## Known limits

- A voter with a changed app can seal text that does not match their commitment. Only they can open
  that ballot, so they can decide after the close whether it counts, and the result waits up to 24
  hours for it. The same voter can commit to one choice and seal another, and open the committed
  one by hand. The contract counts it, and a device recounting can then only check that the totals
  leave room for that ballot (certain for one approval or quadratic ballot when it says no, not
  proof for two or more quadratic ones when it says yes). Closing this needs a larger circuit.
- A voter can prove how they voted, so this does not stop vote buying or coercion.
- The ballot is a public contract, also for an issue of a members-only community: whoever has its
  address (the members, and the ballot boxes they send it to) can read the roll as keys and the
  count. The keys carry no names; whoever can also read the community's ballot papers can tell
  whose they are. Its title is then the neutral "Vote", and its subject is the issue's id. No one
  can join it as a partner.
- The organizer's node keeps the time. It can let a ballot in after the close or keep one out; the
  boxes note how many ballots were in at the close, so a late one shows.
- Who comes after a vote was set up cannot vote in it: a member who joins, or becomes able to
  vote, later is on the list of every vote set up from then on. This is the price of every ballot
  naming the same roll. The same goes for a member who had no ballot paper at that moment (the
  organizer's card says how many).
- The organizer writes the roll, and the contract does not know the community. Each device checks
  the roll against the community's papers, refuses among fewer than three fellow voters, warns of
  entries it cannot place and of a list that leaves most members out, and shows "N of M members
  who may vote" under the turnout. That detects a padded or shortened list; nothing prevents it,
  and an organizer with two accomplices on a list of three learns the third person's vote, as in
  any vote of three.
- A replaced paper counts for nobody. A member who takes a new paper during a vote is no longer
  counted as a fellow voter in it (they replaced it because they no longer hold it). In a small
  vote that can bring the count under three, and the members who have not voted yet are then
  refused. Votes close to the minimum are fragile this way.
- One key per community means a member's ballots in two of its votes come from the same secret.
  They cannot be linked as long as every poll has its own scope, which the contract guarantees;
  but the scope reaches a device through the organizer's node. A device refuses a scope it has
  voted under before. A member who votes from two devices is not covered by that: an organizer's
  node running changed code could show the second device an earlier vote's scope and link the two
  ballots (not to a name). Their ballot would then also fail to count, which they would see.
- The ballot paper's key is in the browser's storage. A cleared browser or a lost phone means a
  new paper (one passkey approval), which counts from the next vote: the running vote is lost to
  that member unless they carried the key to another device before.
- A community created before 14 December 2026 has no ballot papers and can hold no secret vote.
- A signed-in person who is not a member of the issue's community sees that the issue votes in
  secret, and not the vote: the check of the roll needs the community's papers.
- The open vote stays in force at the Vote stage until an author sets up the secret one, and one
  open ballot is enough to rule the secret one out. An issue meant to vote in secret should have
  it set up as soon as it reaches the stage.
- A device keeps what it voted (choices and the ballot's opening) in the browser's storage, also
  after sign-out, to show "your vote" and to hand the ballot in again. Whoever uses that browser
  profile afterwards can read it. A shared phone is not a safe place to vote from.
- Every open page asks the organizer's node for the whole vote every 15 seconds, and the answer
  grows with the number of members. A node limits unsigned reads per address: about fifty people
  behind one address (a workshop on one Wi-Fi) come near it. The app waits and asks again.
- A vote's one read (`get_vote`, what every voter's page asks for) grows with the roll and the
  ballots, and a node gives an unsigned read limited gas. On a local ibc-go 0.3.0 node it passed
  with 3,120 voters and 250 ballots and failed with 4,120 and 250. So above roughly 4,000 voters
  (fewer with many ballots) nobody can open the vote. The roll holds 65,536, but that is not the
  size of vote the pages can show. Nothing in the app refuses such a set-up.
- The two files a proof is made with (`semaphore-16.wasm` and `.zkey`, 5 MB together) come from the
  website's host at the moment someone makes a secret ballot, not before. That host can therefore
  see the address and the time of someone about to vote, though not the vote. A browser that still
  has the files may not ask again (not measured). Fetching them for everyone who opens a vote
  would cost 5 MB of data also to people who only look.
- Sealed hand-in assumes boxes that run this code and stewards who do not pool their records. The
  two stewards of a pair together see address and ballot, as one box did before; a box running
  changed code can let one ballot through alone; someone watching a member's own connection sees
  when they voted. A member's home node sees who connects from which address, so whoever has both
  boxes' records and that node's can match a ballot to a member and, after the close, read how
  they voted. In the pilot Eston and Ouri run the boxes and the nodes. Tor for the hand-in prevents
  it; boxes run by people who run no member nodes make it harder.
- The group a single box can narrow a ballot down to is three or more, not the whole roll. A
  ballot cast in the last ten minutes has no group at all: each box can match it to an address.
  On a vote with few voters per hour the groups form slowly: a ballot can wait until the last
  collection.
- The boxes take a bounded number of ballots a minute and hold a bounded number (the stewards'
  guide lists them). Someone who floods both boxes can keep ballots from being handed in while
  it lasts, as they could before, and a flood kept up until the close loses the ballots still
  waiting. They cannot make devices give up the sealed way, and they cannot read a ballot.
- With two boxes a sealed ballot needs both of them to be up at some time between its hand-in and
  the close. If one stays down, the ballots the other holds for it do not reach the ledger. The
  member's page says so once the promised time has passed and offers to send it again, which
  hands in the same sealed ballot: with two keyed boxes no ballot goes to a box unsealed. A member
  who does not come back loses that vote. A box's `/health` shows `"pair":"waiting"` meanwhile. With
  three boxes or more each ballot has a way that avoids any one box: the code already sends
  through every box with a key, sealed to the next. We ran it with two only.
- A box that answers with another digest stops members from voting, and it can do so for chosen
  addresses. That is the price of the check: going ahead through the box that agrees would let an
  organizer who also runs a box (Eston in the pilot) single out a voter. The page says plainly
  that something about the vote does not add up and to tell the stewards.
- A poll's scope comes from the issue and the poll's number, not from the ballot contract (on
  ibc-go every agreement one agent deploys has the same address). Two ballot contracts for one
  issue therefore share poll 1's scope. The app follows the issue's one link and a device refuses
  a scope it used before; a member who votes in both from two devices could have the two ballots
  linked (not named), as under the two-device limit above.
- A box reads the organizer's node on its own rounds. A node that answers slowly slows the box's
  rounds with it, for every vote that box serves. Not fixed for the pilot (one organizer's node
  per vote, few votes).
- Every box must agree to carry a secret vote before its poll opens. A box whose keeper has not
  allowed the author as an organizer stops the set-up.
- A poll that was opened and then never linked to the issue cannot be withdrawn. The boxes that
  carry it watch it until its time is over.
- The signature that opens ballots comes from the boxes (from the addresses in `sources`, where the
  build names others). So "Count the ballots" on a member's phone needs one of those addresses to
  answer.
- If the drand daemons lose their shares, the round never comes and no ballot can be opened.
- Soundness rests on BN254 and Semaphore's trusted setup. Neither is post-quantum.

What was built, checked and decided, written for Ouri, is in GDI-Private:
`notes/2026-12-13-pilot-build-for-ouri.md` (branch `claude/project-thread-xq3aa7`).

Files: `src/assets/contracts/sol/ballot/` (contract; `vendor/` is Semaphore and poseidon-solidity,
MIT), this folder (device, box and counting code), `tools/ballot-box/`, `tools/ibc-check/ballot*.mjs`.
