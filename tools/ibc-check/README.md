# Contract checks

Checks for the Solidity contracts in `src/assets/contracts/sol/`, run against a real ibc-go node:
each script makes a few agents (P-256 keys in place of passkeys), deploys a contract, calls it as
users would — including the calls it must refuse — and prints `ok` or `FAIL` per step.

| Script | Contract |
|---|---|
| `profile.mjs` | `DigitalAgent.sol` |
| `verification.mjs` | `ApplicationSettings.sol` (who may start the list, its one host) and `GlokiVerification.sol` (all three phases, and its limits with some 170 agents, which take most of its minutes) |
| `community.mjs` | `GlokiEngageCommunity.sol`, with its members' ballot papers |
| `initiative.mjs` | `GlokiEngageInitiative.sol` (every stage and its guards) |
| `forum.mjs` | `Forum.sol` |
| `members-only.mjs` | A members-only community and one of its issues: who gets in, who reads, who acts, what a stranger is left with |
| `invitations.mjs` | Invitations to a members-only community: one person each, with an end, taken back, nothing for a stranger (`IBC_URL_2` puts the invited person on another node) |
| `door.mjs` | A person's door: anyone with an invitation knocks as a guest, only the owner reads the knocks, nothing public |
| `messages.mjs` | `PersonCard.sol`, `Inbox.sol`, `Conversation.sol` (`IBC_URL_2`, `IBC_URL_3` for other nodes; `IBC_STOP_URL`, `IBC_STOP`, `IBC_START` to check with a node stopped; docs/MESSAGES.md) |
| `ballot.mjs` | `ballot/SecretBallot.sol`: roll, polls, ballots, the count, and 150 ballots read back unsigned page by page; takes several minutes |
| `ballot-box.mjs` | The same contract through two ballot boxes (`tools/ballot-box/box.mjs`) over HTTP |
| `pilot.mjs` | A pilot round (docs/PILOT.md) on the unchanged issue and community contracts: settings, drafts and revisions, co-signing, credit choices, let-in, the published record read unsigned |
| `pilot-ballot.mjs` | A round's two polls (approval and quadratic) in one ballot contract, through two standing boxes and their drand daemons; takes about eight minutes |

Run a node (ibc-go's README), then from the repo root:

```sh
node tools/ibc-check/initiative.mjs              # one contract
node tools/ibc-check/all.mjs                     # all, each one's result at the end (the ballot ones first need: node tools/ballot-box/fetch-artifacts.mjs)
IBC_URL=http://localhost:2612 node tools/ibc-check/forum.mjs     # another node
```

`all.mjs` goes on after a script has failed. `pilot-ballot.mjs` reports `FAILED` unless
`VITE_BALLOT_NETWORK` (the environment, else `.env.local`) names two running boxes; `ballot-box.mjs` uses a stand-in for drand unless
`DRAND_URLS` is set.

Each run makes new agents and contracts on the node; nothing is cleaned up. Exit status 1 if a check
failed. Run them after changing a contract: a deployed contract can't be fixed.
