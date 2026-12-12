# Secret ballot (prototype)

**Status, 12 December 2026:** a first working ballot for Ouri to review, change or reject. Not audited,
not for real votes. Nothing in the app imports it, nothing is deployed, ibc-go is unchanged.

It is the ballot box from the 8 December call (GDI-Private issue 1): the ledger shows that a member
voted once, never who or how, and no one sees totals before the close.

## How it works

1. **Roll.** Each voter enrols a Semaphore identity commitment in their own name. The organizer
   closes the roll before a poll opens.
2. **Ballot.** The device commits to its choices, seals them to a future beacon round (drand's tlock)
   and proves in zero knowledge: "I am on the roll, and this is my one ballot". It seals only to a
   beacon it was told to trust, checked against the boxes' own proofs, with the round at least a
   minute after the close.
3. **Box.** A ballot box is a small program beside an ordinary node, with its own agent, a guest of
   the contract. It hands ballots in under its own name. `SecretBallot.sol` checks the proof and
   ignores the sender. A voter can also paste a ballot code into a box's script-free page (Tor Browser).
4. **Close.** Each box holds one share of the beacon key and signs the closing round only when its
   time has come. All shares are needed. Then anyone decrypts the ballots and hands the openings to
   the contract, which checks each against its commitment and counts.

## Run it

```sh
npm ci
npm run test:ballot                  # 34 tests, no node needed (fetches 5 MB of Semaphore files once)
node tools/ibc-check/ballot.mjs      # the contract on a local node: 48 checks
node tools/ibc-check/ballot-box.mjs  # a whole vote through two boxes: 18 checks
```

## Checked on ibc-go v0.2.0 (51a1f8f), built from source

- **Groth16 on the EVM:** Semaphore's own verifier, unchanged, accepts and refuses as it should.
  `cast` answers in about 0.1 s. The contract's Merkle root matches the device's after every enrolment.
- **Timelock:** works in a browser. The same code opens a text sealed to drand quicknet round 1000
  with that round's real signature, so public drand is a drop-in fallback.
- **Phone:** a ballot takes about 2.5 s in Chromium slowed 6 times and 5 s slowed 20 times, plus a
  one-time 5 MB download. That is emulated; `tools/ballot-box/bench/` is the page for a real phone.
- **Vocdoni:** not reusable here. Its current protocol settles on Ethereum with its own sequencers.

## Questions for Ouri

1. **How a box signs.** Its agent signs with a P-256 root key in a file, as `tools/ibc-check` does.
   Right for a service, or should a box be an app under a grant?
2. **Whose clock.** `cast` refuses a ballot once `block.timestamp` reaches the close. With one
   partner, is that the host node's clock alone? Should boxes be partners, so one node can neither
   bend the close nor drop ballots?
3. **Deploy size.** The root's init code is 58 KB (it creates the verifier and Poseidon). The node
   took it; Ethereum caps init code at 49 KB. Will ibc keep accepting it?
4. **Poseidon.** The node's compiler does not link libraries ("code must be hex bytecode"), so
   Poseidon is a contract the root creates. Fine, or do you plan linking?
5. **Where it lives.** A separate agreement per issue, as here, or a fourth part of
   `GlokiEngageInitiative`?

## Decided for now, easy to change

- The boxes' beacon is 150 lines on noble-curves in drand's quicknet format, not the drand daemon.
  For "all boxes needed" that is enough, with no key ceremony. "3 of 5" would need real drand;
  ballots and contract would not change.
- Tree depth 16 (65,536 voters). The organizer admits who may enrol.
- The app tells the device which beacons to trust, as a list of hashes. Where a community keeps
  that list is open.

## Known limits

- A voter can seal text that does not match their commitment. Only they can open that ballot, so
  they can decide after the close whether it counts. Closing this needs a larger circuit.
- If a box loses its key, the round never comes; voters can then open their own ballots by hand.
- A voter can prove how they voted, so this does not stop vote buying or coercion.
- A box sees the sender's network address, and timing can link a member's signed action to a
  ballot. Tor and several boxes reduce this; they do not remove it.
- Soundness rests on BN254 and Semaphore's trusted setup. Neither is post-quantum.

Files: `src/assets/contracts/sol/ballot/` (contract; `vendor/` is Semaphore and poseidon-solidity,
MIT), this folder (device, box and counting code), `tools/ballot-box/`, `tools/ibc-check/ballot*.mjs`.
