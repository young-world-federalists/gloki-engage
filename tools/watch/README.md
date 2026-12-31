# Watching the boxes and nodes

A ballot box or a node cannot report its own outage. `watch.mjs` looks at
them from somewhere else and tells their keepers.

On 25 December 2026 box1 was down for 31 hours and no one knew until a
secret vote's set-up hung. On 26 December a partner box answered `ok` while it
did not carry the live vote. This catches both.

## What it checks

- Each **box**: `GET /health`. Down if it does not answer, or a web front
  answers for it (502). Trouble if its node, its drand daemon or its last
  count is not ok, if it holds ballots it could not pass to its partner, or if
  it says its **partner** is down or lacks an open vote (`peers` in `/health`).
- Each box, from the same `/health`: one that **could not start** says why
  (its node refuses its ibc client, its daemon does not answer…); one whose
  node has **moved ahead of its ibc client** is named before a restart stops
  it ("will stop at its next restart") or, gently, while it still works
  ("behind"); and its **updater** (`tools/ballot-box/release`) is named when it
  rolled a release back, has been held back by votes for two weeks, has failed
  or refused a release for three hours, or has not run for a day. `/health`
  says which release a box runs.
- Each box, too: one that could not put ballots on the ledger, let ballots go,
  or set aside a file of its own that it could not read.
- Two boxes of a **pair** (each names the other as `partner`): trouble if one
  carries no ballot contract while the other carries some. That is how the
  watcher sees, from outside, a box that missed a vote's set-up before the
  boxes run the partner check below.
- Each **node**: `GET /ibc/app?action=node_info`. Down if it does not give the
  node's own reply.

A box looks at its partner itself every five minutes (`box.mjs`,
`lookAtPeer`): does the partner answer, and does it give the same digest for
every open vote this box carries? A partner without a vote for 15 minutes,
or with another reading of it, shows in `/health` as `peers`. So a box that
is up but not carrying a vote is caught by its partner, and this watcher
reads that from outside without knowing any vote.

Anything that is not fine is looked at again a minute and a half later; a
blip is not told.

## How it tells

In a GitHub Actions run it keeps issues in that repository:

- trouble seen: one issue, assigned to the keeper, mentioning everyone in
  `tell`. GitHub emails people who are mentioned or assigned.
- the trouble changes: a comment.
- it lasts: a reminder with the mentions once a day.
- it answers again: a comment saying how long it was, and the issue closes.

Run anywhere else, it only prints what it sees:

```sh
node tools/watch/watch.mjs targets.json
```

## What the watcher and GitHub learn

Only what anyone on the internet can ask: the addresses of the boxes and
nodes, whether they answer, and the `/health` and `node_info` replies (how
many ballot contracts a box carries, its partner's address, the node's API
version). No vote, ballot, voter or community is named in any of it. The
boxes and node1 keep no visit logs, so the watcher's visits leave nothing
there either.

## targets.json

```json
{
  "tell": ["github-login-1", "github-login-2"],
  "targets": [
    { "kind": "box",  "name": "box1",  "url": "https://box.example.org", "keeper": "github-login-1", "partner": "box2" },
    { "kind": "box",  "name": "box2",  "url": "https://box.example.net", "keeper": "github-login-2", "partner": "box1" },
    { "kind": "node", "name": "node1", "url": "https://node.example.org", "keeper": "github-login-1" }
  ]
}
```

Keep this file out of public repositories: it ties people to servers. A new
keeper needs a GitHub account with access to the repository the issues go to,
and email on for "Participating and @mentions" in their GitHub notification
settings.

## Keepers' checks

`npm run test:watch` checks the watcher's rules. `tools/ibc-check/ballot-box.mjs`
checks, on a local node, that two boxes see each other carry a vote.
