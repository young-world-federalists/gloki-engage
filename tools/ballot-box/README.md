# Running a ballot box

A ballot box is a small program a steward runs on their own server, next to two
other programs: an ordinary ibc node and a drand daemon. Together the stewards'
boxes carry a community's secret votes:

- a box hands members' ballots to the ballot contract in its own name, so the
  ledger never shows who cast which ballot;
- a member's device seals each ballot to one box and gives it to another. The
  box that receives it cannot read it, the box that reads it never sees where
  it came from, and both hold ballots back so that they go onto the ledger in
  groups (section 2, "Two boxes that work as a pair");
- the stewards' drand daemons hold one share each of a key that seals every
  ballot until its vote closes. No steward can open a ballot alone, and nobody
  can before the closing time unless enough stewards break the rules together;
- after the close a box counts, and the contract checks the count.

Not audited. What a box can and cannot do to a vote is in
`src/services/ballot/README.md`.

What was run and what was not: everything below up to "TLS between the daemons"
was run here against drand 2.1.9 and ibc-go 0.2.0 on one machine
(`tools/ibc-check/ballot-box.mjs`, 51 checks, on two real daemons with "both
needed"). The daemons in that run talked to each other without TLS, in a build
made for tests. **TLS between the daemons, the reverse proxy and the systemd
units below follow drand's own guide and have not been run by us.** Do a
practice vote on the real servers before a real one.

## What each steward needs

- A server with a public hostname, for example `box.example.org`.
- An ibc node (ibc-go 0.2.0) on it. The box talks to it on the server itself.
- drand 2.1.9 (`go install github.com/drand/drand/v2/cmd/drand@v2.1.9`).
- Node 22 and a checkout of this repository, with `npm ci` run in it.
- A reverse proxy for TLS (nginx 1.13.10 or later, or Caddy).

Three things face the internet, all through the proxy:

| What | Example | Goes to |
|---|---|---|
| The box (ballots in, rounds out) | `https://box.example.org/` | box, `127.0.0.1:8090` |
| drand, daemon to daemon (gRPC) | `box.example.org:4321` | drand `--private-listen 127.0.0.1:4444` |
| The ibc node | as it is today | unchanged |

drand's control port (`--control`, default 8888) and its HTTP port stay on the
server. Never expose the control port.

## 1. The stewards' drand network (once, together)

All stewards do this in one sitting, on a call. One of them leads.

Every steward:

```sh
drand generate-keypair --folder /var/lib/drand --id gloki-ballot \
  --scheme bls-unchained-g1-rfc9380 box.example.org:4321
drand start --folder /var/lib/drand --id gloki-ballot \
  --private-listen 127.0.0.1:4444 --public-listen 127.0.0.1:8081 --control 8888
```

The scheme must be `bls-unchained-g1-rfc9380`: it is the one the app's timelock
code accepts, and the app refuses any other.

The leader then proposes the group, names how many stewards are needed, and
starts the ceremony. With two stewards and "both needed":

```sh
drand dkg generate-proposal --id gloki-ballot --out proposal.toml \
  --joiner https://box.example.org:4321 --joiner https://box.example.net:4321
drand dkg init --id gloki-ballot --scheme bls-unchained-g1-rfc9380 \
  --period 30s --catchup-period 5s --threshold 2 \
  --proposal proposal.toml --genesis-delay 2m --timeout 30m
```

Every other steward: `drand dkg join --id gloki-ballot`. Then the leader:
`drand dkg execute --id gloki-ballot`. When it ends, `drand dkg status` shows
the same group on every server, and after the genesis delay
`curl http://127.0.0.1:8081/chains` lists one chain hash, the same for all.

Choices made here, and what they cost:

- **Threshold.** With 2 of 2, one server down means no round is signed, so no
  vote that closes in that time can be counted until it is back (it catches up
  by itself; we saw 15 seconds after a restart). With 3 of 5, two can be down.
  The threshold is the number of stewards who would have to collude to read
  ballots early, so it should not be lowered to make outages easier.
- **Period.** A vote's ballots open at the first round at least 60 seconds
  after its close, so a 30 second period means results up to 30 seconds later
  than with 3 seconds, and a tenth of the stored rounds. Our checks ran at 3
  seconds; the app's code takes any period.
- **`--public-listen`** is marked deprecated in drand's guide, which points to
  its separate `http-relay`. It works in 2.1.9 and the box only needs the URL
  form both serve (`/<chain hash>/public/<round>`), so either will do.

### TLS between the daemons (from drand's guide, not run by us)

drand's guide says a daemon must sit behind a proxy that terminates TLS and
passes gRPC on. Its nginx example, with our ports:

```nginx
server {
    server_name box.example.org;
    listen 4321 ssl http2;
    location / {
        grpc_pass grpc://127.0.0.1:4444;
        grpc_set_header X-Real-IP $remote_addr;
    }
    # certificates: certbot --nginx
}
```

Check from another steward's server: `drand util check --id gloki-ballot box.example.org:4321`.

## 2. The box

```sh
node tools/ballot-box/box.mjs init /var/lib/ballot-box \
  https://node.example.org http://127.0.0.1:8081
```

Name your node by its **public address**, never `127.0.0.1` or `localhost`. The
box tells a ballot's host to answer its joins at that address, so a host on
another machine that is told "127.0.0.1" answers itself and the join never
completes (it times out after two minutes with no refusal). A box set up
that way: change `"node"` in `box.json`, restart it, and join again. The
drand address may stay local.

This makes the box's own agent on the node (its key is
`/var/lib/ballot-box/agent.key`), reads the one chain the daemon serves, and
prints both. The box refuses to start if the daemon later serves another chain.

Say whose votes this box carries: each organizer by agent id, with the node
they organize from.

```sh
node tools/ballot-box/box.mjs allow /var/lib/ballot-box 0xOrganizerAgent https://their-node.example
```

When an organizer's app then asks the box to carry a new ballot, the box
first reads that ballot on the organizer's node and checks that it names the
organizer as its own. Only then does it join. A request that names another
node, or a ballot that belongs to someone else, is refused before the box
contacts anything.

Where the app's build names two boxes, a secret vote opens only when both have
said yes to carrying it. So `allow` an organizer on **both** boxes before they
set a vote up; if one keeper has not, the set-up stops and names that box.

`allow <dir> '*'` lets anyone, on any node, make this box join contracts and
submit transactions in its name. That is for trying a box out on your own
machine. Do not run a box that way.

### Two boxes that work as a pair

A box that takes a ballot straight from a member sees two things at once: the
network address it came from and the ballot. Anyone who also knows which
member uses that address can then tell, after the close, how that member
voted. And on a small vote the moment a ballot appears on the ledger is often
enough to tell whose it is, even through Tor.

So the boxes work in pairs, and a device hands a ballot in like this:

1. It seals the ballot to box B's hand-in key and gives it to box A, and the
   other way round (sealed to A, given to B), so that a request that fails on
   one side does not lose the ballot. Both boxes must still be up at some time
   before the close (see below).
2. Box A cannot read what it holds. It keeps no address and no time of
   arrival, only which collection the ballot belongs to, in an order made by
   chance. At each **collection** (once an hour by
   default) it passes a vote's ballots on to B, shuffled, and only when it has
   three or more of them.
3. Box B opens them, checks each as the contract will, and hands them in
   together, shuffled again. A ballot that reaches a box directly (the plain
   paste-in code, or an app built with one box) waits in the same way until
   the box has three.
4. The last collection is ten minutes before the close. After it nothing
   waits: whatever a box holds goes on and in, and a ballot that comes then is
   passed on and handed in by itself, at once.

Each steward names the box theirs passes ballots on to, and gives the other
steward their box's public hand-in key for the app's setting (section 3):

```sh
node tools/ballot-box/box.mjs peer /var/lib/ballot-box https://box.example.net
node tools/ballot-box/box.mjs status /var/lib/ballot-box    # prints "handin_key"
```

The key pair is made by `init` and kept in `/var/lib/ballot-box/handin.key`
(X-Wing: X25519 with ML-KEM-768, so a recording of today's traffic stays shut
to a later quantum computer). `curl https://box.example.org/handin` shows the
public key and the box's hand-in rules.

The rules are `period` (seconds between collections, 3600), `margin` (the last
collection comes this long before the close, 600), `grace` (the opening box
waits this long after a collection for the other box's ballots, 60) and
`least` (the smallest group, 3). To change them put `"handin": {"period": …}`
in `/var/lib/ballot-box/box.json` on **every** box of the pair, the same
values on each. A member's page shows the latest time their ballot will be on
the ledger, as the box told it.

What this does and does not give:

- One steward alone, looking at everything their box and its proxy can see,
  learns a group of addresses and, later, the same group's ballots. Not which
  ballot is whose. The group is three or more, except after the last
  collection.
- Someone who watches only the ledger sees ballots arrive in groups at
  collection times.
- It does **not** hold against the two stewards of a pair putting their
  records together, against a box that runs changed code (it could let one
  ballot through alone), or against someone who watches a member's own
  connection. Three or more boxes run by people who run no members' nodes
  make each of these harder; Tor for the hand-in remains the member's own
  protection.
- **The last ten minutes have no cover.** A ballot cast after the last
  collection goes through alone and at once. Each box then sees an address and,
  seconds later, one ballot: it can tell whose it is, and after the close how
  that member voted. The ledger shows the moment too. Tell members to vote
  before then, or to hand in through Tor.
- "Three or more" counts sealed texts, which a box cannot read, so each
  sealed text comes with a **ticket**: a second membership proof on the vote's
  roll, under a scope of its own, that names the one sealed text this box
  carries (a device makes a ticket per box; one that also named the text
  sealed to this box would let it tie that text to an address). The
  carrying box checks the ticket, keeps one sealed text per ticket and poll,
  remembers the ticket until the poll closes (`tickets.json`: ticket
  numbers only, in sorted order), and does not pass the ticket on. Made-up texts need a real voter's ticket,
  and each voter has one. So neither box can pad the other's group with junk,
  and nobody can fill a box with junk to crowd real ballots out. A device
  that sends twice sends the same text, which counts once.
- The two boxes' clocks must agree to within a few seconds (run NTP, as the
  drand daemon needs anyway). A ballot that arrives right at a collection can
  otherwise fall into different collections on the two boxes.
- **The box tells devices what it sees of a vote.** `GET /vote/<contract>/<poll>`
  answers a digest of what the box read on its own rounds (roll, scope,
  choices, times, chain), or "not ready". A device asks both boxes before it
  votes and makes no ballot if they disagree with what it read. That stops an
  organizer's node from showing one member a vote of their own to recognise
  their ballot. The question asks the organizer's node nothing.
- All of one poll's sealed ballots have the same size, unless that poll's
  ballot codes happen to lie at a multiple of 4096 characters.
- **With two boxes, a sealed ballot needs both.** If a box is away at a
  collection, the other keeps its ballots and tries again every few seconds
  (`/health` then says `"pair":"waiting"`). If it stays away until the close,
  those ballots are not handed in. A device that finds a box away when it
  votes keeps the ballot, sealed, and sends it again when the member tries
  again: since 26 December 2026 a ballot never goes to one box unsealed, and
  no ballot is made until both boxes confirm the vote. So a box that is away
  stops everyone from voting until it is back. A ballot both boxes took
  before one went away is the one at risk: the member's page says so once
  the promised time has passed and offers to send it again, sealed, but only
  if the member comes back. So: watch both boxes while a vote runs, above all
  in its last hours (`tools/watch` does, and emails the keepers). With three boxes or more each
  ballot has a way that avoids any one box (the code sends through every box
  with a key, sealed to the next; we ran two).

Files a box keeps for this: `held.json` (sealed ballots waiting to be passed
on) and `pool.json` (checked ballots waiting to be handed in). Both empty
themselves; neither holds an address or a time of arrival. (`pool.json` is in
the order ballots were opened; a box hands them in shuffled.) Since 1.0.3 a box
also keeps `carried.json`: per poll, how many voters gave it a sealed ballot to
carry (one per ticket), and the poll's close, for 30 days after it. After the
close anyone may ask `GET /carried/<contract>/<poll>` and gets `{ "voters": n }`;
before the box knows the poll has closed every such question gets 425, whether
it carried anything or not. The app takes the most any box says, less the
ballots on the ledger, and says under the result that at least that many
ballots the boxes took did not reach the count (release test of 31 December
2026, R2-T2-1). A voter who seals a ballot that does not open is counted there
too: the number is a warning, not a proof.

"By hand" while a box is away (Eston's yes of 31 December 2026 to the release
test's fixes, R2-T2-2): the member's page offers the box that is still up the
text sealed to it, which that box opens and hands in alone, and says that the
box then sees where the member connects from unless they use Tor Browser. The
device itself still never sends a ballot unsealed or through one box.

Limits, a minute and over all senders (the box keeps nothing per sender): 600
sealed ballots taken, 600 direct ballots checked, 120 requests from the
partner box with 25 ballots each, 30 such requests that are not signed (see
below), 60 old drand rounds that no vote here needs, 120 ballots handed in, 60 look-ups of a vote the box
has not read yet (a new vote is joined only once the organizer's node shows it
is real). A box holds at most 2,000
sealed ballots, 500 for one poll. A box that is full or busy says so and the
device keeps the sealed way: it does not fall back to a direct hand-in because
a box is busy, since anyone can make a box busy. A vote with more than about a
hundred ballots waiting at the last collection takes more than a minute to
hand in; the pilot's votes are far below that, a larger one needs these
numbers raised (`LIMITS` in `box.mjs`).

Anyone can send to the address boxes pass ballots to each other at. So that a
stranger cannot use up the partner's room, a box signs what it passes on, with
a key it makes at each start and shows at `/handin` (`pass_key`). The partner
reads that key at the address you gave with `peer`: there is nothing to
exchange, but each box of a pair must name the other. A box of a version before
this one signs nothing and is still heard, from the small budget for unsigned
requests, which strangers can use up. So keep both boxes on the same version.
The two clocks must agree to within two minutes for a signature to count.

Run it with `serve <dir> [port]`. Without a port it listens on 2700, so name
the one your proxy points at (8090 here). It listens on this machine only
(127.0.0.1); the variable `BOX_HOST` names another address to listen on.
As a systemd unit (not run by us):

```ini
[Unit]
Description=Gloki ballot box
After=network-online.target ibc.service drand.service

[Service]
User=ballot-box
WorkingDirectory=/opt/gloki-engage
ExecStart=/usr/bin/node tools/ballot-box/box.mjs serve /var/lib/ballot-box 8090
Restart=always

[Install]
WantedBy=multi-user.target
```

In front of it, a proxy with TLS **and no access log for this site**. The box
itself keeps no record of who sent what; a proxy log of addresses and times
next to the ledger's ballot times would undo that. With Caddy:

```
box.example.org {
    reverse_proxy 127.0.0.1:8090
    log {
        output discard
    }
}
```

Check it: `curl https://box.example.org/health` answers
`{"ok":true,"node":"ok","beacon":"ok","count":"ok","ledger":"ok", ...}`.
`beacon` is not ok when the daemon is behind (a steward is down). `count` is
`failing` when the box could not read a vote, count it, or save its own files.
`ledger` is `failing` when ballots were due and could not be put on the ledger:
look at it at once, because ballots that are not in at the close are lost. The
box's output gives the reason for both when it changes, never a ballot or a
serial number. Two more parts show only when there is something to say, and do
not change `ok`: `dropped`, how many ballots this box let go of since it
started without having seen them on the ledger (the other box may still have
handed them in); and `set_aside`, the box's own files that it could not read
when it started. Each is kept in the box's folder as `<name>.unreadable-<time>`:
look at it, then move it away. A box
with a partner also says what it found when it last looked at it (every five
minutes): `"peers":{"https://box.example.net":"ok"}`, or `down`, or
`missing a vote` (the partner has not carried an open vote of this box's for
15 minutes), or `reads a vote differently` (voters' devices then refuse to
vote). `ok` is about this box alone.

Point an uptime check at this URL. `tools/watch/` is one: it reads `/health`
from outside and emails the keepers through a GitHub issue when a box or a
node is down, or when a box says its partner is in trouble.

`https://box.example.org/` is the paste-in page: no scripts, no cookies. A
member can open it in Tor Browser and paste a ballot code there.

## 3. Telling the app

The app only seals ballots to a network its build names, and only sends them
to the boxes its build names. That is one build setting, `VITE_BALLOT_NETWORK`
(JSON on one line):

```sh
curl -s http://127.0.0.1:8081/<chain hash>/info
```

```
VITE_BALLOT_NETWORK={"chain":{"public_key":"…","period":30,"genesis_time":…,"group_hash":"…","beacon_id":"gloki-ballot"},"boxes":[{"url":"https://box.example.org","key":"…"},{"url":"https://box.example.net","key":"…"}]}
```

Each box is its address and its public hand-in key (`status` prints it). With
two or more boxes that have keys the app hands every ballot in sealed, through
the pair. A box given as a plain address (`"https://box.example.org"`) gets
ballots directly, as before; an app built with fewer than two keys sends every
ballot directly. A box's `peer` address must be the other box's `url` here,
letter for letter.

`group_hash` is `groupHash` in drand's answer and `beacon_id` is
`metadata.beaconID`. The app works the chain hash out from these values itself.
An optional `"sources":["https://…"]` next to `boxes` names the addresses a
device fetches a finished round from when it counts; without it, the boxes.
Without this setting the app offers no secret vote at all. Changing the
stewards later by drand's resharing keeps the public key and the chain hash, so
the setting stays the same (resharing was not run by us).

## 4. Keeping it alive

**Install once and let it update itself:** `release/README.md`. The installer
sets the box up from a signed release, with restart settings for the box,
drand, the web front and the node, and an updater that installs a new release
only when two signers signed it, 48 hours after it came out, one box of a pair
at a time, never while a vote runs, and rolls it back by itself if the box is
not healthy afterwards. What follows is for a box run by hand from a checkout.

Back up, and keep off the server:

- `/var/lib/drand` (the daemon's key and **its share**). If a share is lost and
  the others no longer reach the threshold, no round is ever signed again and
  the ballots of every running vote stay sealed for good. With 2 of 2 that is
  the loss of either steward's folder.
- `/var/lib/ballot-box/agent.key`. Losing it only means a new box agent
  (`init` again); it holds no vote.
- `/var/lib/ballot-box/handin.key`. Whoever has it can read the sealed ballots
  on their way to this box (the anonymous ballots, not the choices in them).
  If it is lost, ballots still on their way to this box cannot be opened and
  the app's build needs the new public key.

Each share is as secret as the votes: whoever gathers the threshold of shares
can open ballots before the close. Do not put shares in a shared drive.

Day to day:

```sh
node tools/ballot-box/box.mjs status /var/lib/ballot-box     # ballots it serves, polls, what is counted
node tools/ballot-box/box.mjs count  /var/lib/ballot-box <contract id> <poll id>   # count by hand
node tools/ballot-box/box.mjs check  /var/lib/ballot-box     # would this box start and work? exit 1 if not
node tools/ballot-box/box.mjs busy   /var/lib/ballot-box     # is a vote open or being counted?
node tools/ballot-box/box.mjs join   /var/lib/ballot-box <host node url> <host agent> <contract id>   # carry one vote, by hand
node tools/ballot-box/box.mjs leave  /var/lib/ballot-box <contract id>             # stop carrying a vote
```

All of these may be run while the box runs. `check` looks at the settings and
keys, the node and its version, the box's agent and the drand daemon; a partner
that is away is a warning only. `busy` exits with 0 when no vote is running,
with 3 when one is, and with 1 when it cannot tell. The updater runs both
before it changes anything.

The box notes when each vote it carries is over (`ends.json`): when the
contract takes no more openings, a day after the ballots open for a vote the
app set up. From then on it does not matter to the box whether that organizer's node still answers. A vote
whose node went away before the box could read its closing time has no such
note: `/health` stays `"count":"failing"` and `busy` cannot tell, until the node
is back or you run `leave` for that vote (the box's output names it).

The box counts by itself once a vote's round is out, and tries again every few
seconds until every ballot is opened. Anyone else can count too (the app offers
it to members two minutes after the ballots open), and the contract accepts an
opening only if it matches the ballot, so a count cannot be falsified by
whoever runs it.

A box takes ballots for a vote only once it has read that vote's poll and
voter list from the organizer's node, which it does on its own rounds, when it
starts, and when it is asked to serve a ballot. Until then it answers "this
box is not ready for that vote yet" and asks the node nothing: a request at
the moment a ballot arrives would tell that node when a voter was at the box.
After a restart that lasts a few seconds.

**When the ibc node is upgraded, upgrade the box's client too.** A node of a
new API version refuses an older `@ouripoupko/ibc` client, and the box then
stops at its next restart (an automatic system update is enough) and keeps
failing with "the node … speaks API version N; this client speaks N-1". In the
box's checkout: `npm install @ouripoupko/ibc@^<new version> --omit=dev`, then
restart the box. Before a vote, open each box's `/health`: `ok` should be
true, with `node`, `beacon` and `pair` "ok". (26 December 2026: box1 was down
for 31 hours after node1 went to ibc-go 0.3.0.)

## Checking a setup

Against a local node and two daemons:

```sh
DRAND_URLS=http://127.0.0.1:8081,http://127.0.0.1:8082 node tools/ibc-check/ballot-box.mjs
```

It runs two boxes through a whole vote: joining on request, refusing an
organizer who is not allowed, ballots through both boxes and the paste-in
page, a ballot refused before voting has opened, the automatic count, and one box down. Then a second
vote through a second pair with short hand-in rules: ballots sealed to one box
and given to the other, two ballots held back at a collection, three passed on
and handed in together at the next, a sealed code pasted in by hand, and the
last collection.
