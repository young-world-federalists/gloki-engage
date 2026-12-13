# Secret ballot

**Status, 12 December 2026:** built for the pilot and walked through in the app with three members
and two ballot boxes on a local node. Not audited by anyone outside, not deployed, ibc-go unchanged.
Off unless a build names ballot boxes (`VITE_BALLOT_NETWORK`); the demo layer is untouched.

It is the ballot box from the 8 December call: the ledger shows that a member took a ballot paper,
never how they voted, and no one sees totals before the close.

## What a member sees

An issue's authors can make its vote secret on the Vote stage, as long as nobody has voted. Each
member then takes a ballot paper (one passkey approval), fills in the same hearts ballot as before
and casts it. The page says that the ballot boxes hold the ballot and by when it will be in the
box, then that it is in, and after the close shows the totals. A member can also make the ballot
without sending it and paste its code into a box's own page, for instance in Tor Browser.

## How it works

1. **Roll.** The organizer's node holds `SecretBallot.sol`, one per issue, linked from the issue by
   one property. A member enrols a Semaphore identity in their own name; people can still enrol
   while the poll runs.
2. **Ballot.** The device commits to its choices, seals them to a future round of the boxes' drand
   chain (tlock) and proves in zero knowledge: "I hold a ballot paper on this roll, and this is my
   one ballot." It seals only to the chain the app was built with, and only if the round comes at
   least a minute and at most an hour after the close.
3. **Box.** A ballot box is a small program beside an ordinary node and a drand daemon, with its
   own agent, a guest of the contract. It hands ballots in under its own name. The contract checks
   the proof and ignores the sender.
4. **Hand-in.** Where the build gives two boxes with hand-in keys, the device seals the ballot to
   one box (HPKE, X-Wing) and gives it to the other, once each way round. The box that receives it
   cannot read it and keeps no address or time of arrival. At a collection (hourly by default, the last one
   ten minutes before the close) it passes a poll's ballots on, shuffled, in groups of three or
   more. The box they are sealed to opens them, checks them and hands them in together, shuffled.
   After the last collection nothing waits: a ballot is passed on and handed in by itself, at
   once. `handin.ts` holds the rules; both boxes and the device
   read them from there.
5. **Close.** The drand daemons sign the closing round together, when its time has come and not
   before. Then the boxes (or any member) decrypt the ballots and hand the openings to the contract,
   which checks each against its commitment and counts.

## Who can see what

- **Everyone:** who is on the voter list, who took a ballot paper, how many ballots are in, and
  after the close every opened ballot's choices, with no name on it.
- **The organizer's node:** the same, plus the network address of every reader. The app asks it one
  question (`get_vote`), the same for every member, every 15 seconds; nothing in it names the member
  or their ballot. It asks nothing at the moment a ballot is handed in.
- **A ballot box, with sealed hand-in:** the addresses that gave it sealed ballots it cannot read,
  and, from the other box, the same people's ballots in a shuffled group of three or more. Not
  which ballot is whose, and no choices before the close. After the last collection, ten minutes
  before the close, there is no group: a box sees an address and then that one ballot. The two
  boxes' stewards together could work it out at any time.
- **A ballot box, without it** (one box, no keys, or the fallback below): the address a ballot came
  from together with the ballot, unless the member pasted it in through Tor.
- **Someone reading the ledger:** ballots arriving in groups at collection times, in an order the
  box made up.
- **The member's own node:** that they took a ballot paper. The ballot never passes through it.

## Run it

```sh
npm ci
npm run test:ballot                  # 41 tests, no node needed (fetches 5 MB of Semaphore files once)
node tools/ibc-check/ballot.mjs      # the contract on a local node: 62 checks
node tools/ibc-check/ballot-box.mjs  # two whole votes through two pairs of boxes: 48 checks
```

`tools/ballot-box/README.md` is the stewards' guide (drand ceremony, box, reverse proxy). The app's
side is `src/services/contracts/secretBallot.ts`, `src/hooks/useSecretVote.ts` and the
`SecretVote*` components of the voting flow.

## Checked

- **On ibc-go v0.2.0 (51a1f8f):** Semaphore's own Groth16 verifier, unchanged, runs on the node's
  EVM; `cast` answers in about 0.1 s. The contract's Merkle root matches the device's after every
  enrolment.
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
- **Review of the ballot itself:** two independent model reviews. The first found that the page
  told the organizer's
  node which ballot was whose, that an unusable link fell back to an open vote, and that an
  enrolled "commitment" could hide several identities. All three are fixed and tested. The second
  confirmed those fixes and found that an author could remove the link in mid-vote; the app now
  refuses that (the issue contract itself does not; the note for Ouri says so).

## Decided for now, easy to change

- Tree depth 16 (65,536 voters). The organizer's voter list is the community's members who may vote.
- A vote needs at least 3 ballot papers before the app makes a ballot; the organizer can ask for more.
- Hand-in rules (`HANDIN_RULES`): a collection every hour, the last one 10 minutes before the
  close, groups of 3 or more. A steward can set others in the box's settings, the same on each box
  of a pair.
- When a box of the pair does not take its part, the device also hands the ballot to every box
  unsealed, and so does "Send it again". The vote is put before hiding the address from one box.
- Ballots can be opened for 24 hours after the close. A result is shown once every ballot is
  counted, or when that time is over.
- The app's build names the boxes and their chain. Where a community keeps that list is open.

## Known limits

- A voter with a changed app can seal text that does not match their commitment. Only they can open
  that ballot, so they can decide after the close whether it counts, and the result waits up to 24
  hours for it. Closing this needs a larger circuit.
- A voter can prove how they voted, so this does not stop vote buying or coercion.
- The ballot is a public contract, also for an issue of a members-only community: whoever has its
  address (the members, and the ballot boxes they send it to) can read the voter roll as agent ids,
  who took a ballot paper, and the count. Its title is then the neutral "Vote", and its subject is
  the issue's id. No one can join it as a partner.
- The organizer's node keeps the time. It can let a ballot in after the close or keep one out; the
  boxes note how many ballots were in at the close, so a late one shows.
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
  member's page says so once the promised time has passed, says that sending again gives the
  ballot to each box directly, and sends it that way if the member chooses. A member who does not
  come back loses that vote. A box's `/health` shows `"pair":"waiting"` meanwhile. With
  three boxes or more each ballot has a way that avoids any one box: the code already sends
  through every box with a key, sealed to the next. We ran it with two only.
- If the drand daemons lose their shares, the round never comes and no ballot can be opened.
- Soundness rests on BN254 and Semaphore's trusted setup. Neither is post-quantum.

What was built, checked and decided, written for Ouri, is in GDI-Private:
`notes/2026-12-12-secret-ballot-questions.md` (branch `claude/project-thread-xq3aa7`).

Files: `src/assets/contracts/sol/ballot/` (contract; `vendor/` is Semaphore and poseidon-solidity,
MIT), this folder (device, box and counting code), `tools/ballot-box/`, `tools/ibc-check/ballot*.mjs`.
