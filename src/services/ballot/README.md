# Secret ballot

**Status, 12 December 2026:** built for the pilot and walked through in the app with three members
and two ballot boxes on a local node. Not audited by anyone outside, not deployed, ibc-go unchanged.
Off unless a build names ballot boxes (`VITE_BALLOT_NETWORK`); the demo layer is untouched.

It is the ballot box from the 8 December call: the ledger shows that a member took a ballot paper,
never how they voted, and no one sees totals before the close.

## What a member sees

An issue's authors can make its vote secret on the Vote stage, as long as nobody has voted. Each
member then takes a ballot paper (one passkey approval), fills in the same hearts ballot as before
and casts it. The page says when the ballot is in the box, and after the close shows the totals.
A member can also make the ballot without sending it and paste its code into a box's own page, for
instance in Tor Browser.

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
4. **Close.** The drand daemons sign the closing round together, when its time has come and not
   before. Then the boxes (or any member) decrypt the ballots and hand the openings to the contract,
   which checks each against its commitment and counts.

## Who can see what

- **Everyone:** who is on the voter list, who took a ballot paper, how many ballots are in, and
  after the close every opened ballot's choices, with no name on it.
- **The organizer's node:** the same, plus the network address of every reader. The app asks it one
  question (`get_vote`), the same for every member, every 15 seconds; nothing in it names the member
  or their ballot. It asks nothing at the moment a ballot is handed in.
- **A ballot box:** the address a ballot came from, unless the member pasted it in through Tor. Not
  the choices before the close, and not which member.
- **The member's own node:** that they took a ballot paper. The ballot never passes through it.

## Run it

```sh
npm ci
npm run test:ballot                  # 33 tests, no node needed (fetches 5 MB of Semaphore files once)
node tools/ibc-check/ballot.mjs      # the contract on a local node: 61 checks
node tools/ibc-check/ballot-box.mjs  # a whole vote through two boxes: 33 checks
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
- **Phone:** about 2.5 s per ballot in Chromium slowed 6 times, 5 s slowed 20 times, plus a
  one-time 5 MB download. Emulated only; `tools/ballot-box/bench/` is the page for a real phone.
- **Review:** two independent model reviews. The first found that the page told the organizer's
  node which ballot was whose, that an unusable link fell back to an open vote, and that an
  enrolled "commitment" could hide several identities. All three are fixed and tested. The second
  confirmed those fixes and found that an author could remove the link in mid-vote; the app now
  refuses that (the issue contract itself does not, see the questions).

## Decided for now, easy to change

- Tree depth 16 (65,536 voters). The organizer's voter list is the community's members who may vote.
- A vote needs at least 3 ballot papers before the app makes a ballot; the organizer can ask for more.
- Ballots can be opened for 24 hours after the close. A result is shown once every ballot is
  counted, or when that time is over.
- The app's build names the boxes and their chain. Where a community keeps that list is open.

## Known limits

- A voter with a changed app can seal text that does not match their commitment. Only they can open
  that ballot, so they can decide after the close whether it counts, and the result waits up to 24
  hours for it. Closing this needs a larger circuit.
- A voter can prove how they voted, so this does not stop vote buying or coercion.
- The organizer's node keeps the time. It can let a ballot in after the close or keep one out; the
  boxes note how many ballots were in at the close, so a late one shows.
- A box sees the address a ballot comes from, and a member's home node sees who connects from
  which address. Whoever runs both can match a ballot to a member and, after the close, read how
  they voted. In the pilot Eston and Ouri run both. Handing the ballot in through Tor prevents it;
  so would boxes run by people who run no member nodes.
- If the drand daemons lose their shares, the round never comes and no ballot can be opened.
- Soundness rests on BN254 and Semaphore's trusted setup. Neither is post-quantum.

Open questions for Ouri, with suggested answers, are in GDI-Private:
`notes/2026-12-12-secret-ballot-questions.md` (branch `claude/project-thread-xq3aa7`).

Files: `src/assets/contracts/sol/ballot/` (contract; `vendor/` is Semaphore and poseidon-solidity,
MIT), this folder (device, box and counting code), `tools/ballot-box/`, `tools/ibc-check/ballot*.mjs`.
