# Running a ballot box

A ballot box is a small program a steward runs on their own server, next to two
other programs: an ordinary ibc node and a drand daemon. Together the stewards'
boxes carry a community's secret votes:

- a box hands members' ballots to the ballot contract in its own name, so the
  ledger never shows who cast which ballot;
- the stewards' drand daemons hold one share each of a key that seals every
  ballot until its vote closes. No steward can open a ballot alone, and nobody
  can before the closing time unless enough stewards break the rules together;
- after the close a box counts, and the contract checks the count.

Not audited. What a box can and cannot do to a vote is in
`src/services/ballot/README.md`.

What was run and what was not: everything below up to "TLS between the daemons"
was run here against drand 2.1.9 and ibc-go 0.2.0 on one machine
(`tools/ibc-check/ballot-box.mjs`, 33 checks, on two real daemons with "both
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
  http://127.0.0.1:2611 http://127.0.0.1:8081
```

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

`allow <dir> '*'` lets anyone, on any node, make this box join contracts and
submit transactions in its name. That is for trying a box out on your own
machine. Do not run a box that way.

Run it (systemd unit, not run by us):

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
`{"ok":true,"node":"ok","beacon":"ok","count":"ok", ...}`. `beacon` is not ok
when the daemon is behind (a steward is down); `count` is `failing` when the
last count did not go through, with the reason in the box's output. Point an
uptime check at this URL.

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
VITE_BALLOT_NETWORK={"chain":{"public_key":"…","period":30,"genesis_time":…,"group_hash":"…","beacon_id":"gloki-ballot"},"boxes":["https://box.example.org","https://box.example.net"]}
```

`group_hash` is `groupHash` in drand's answer and `beacon_id` is
`metadata.beaconID`. The app works the chain hash out from these values itself.
Without this setting the app offers no secret vote at all. Changing the
stewards later by drand's resharing keeps the public key and the chain hash, so
the setting stays the same (resharing was not run by us).

## 4. Keeping it alive

Back up, and keep off the server:

- `/var/lib/drand` (the daemon's key and **its share**). If a share is lost and
  the others no longer reach the threshold, no round is ever signed again and
  the ballots of every running vote stay sealed for good. With 2 of 2 that is
  the loss of either steward's folder.
- `/var/lib/ballot-box/agent.key`. Losing it only means a new box agent
  (`init` again); it holds no vote.

Each share is as secret as the votes: whoever gathers the threshold of shares
can open ballots before the close. Do not put shares in a shared drive.

Day to day:

```sh
node tools/ballot-box/box.mjs status /var/lib/ballot-box     # ballots it serves, polls, what is counted
node tools/ballot-box/box.mjs count  /var/lib/ballot-box <contract id> <poll id>   # count by hand
```

The box counts by itself once a vote's round is out, and tries again every few
seconds until every ballot is opened. Anyone else can count too (the app offers
it to members two minutes after the ballots open), and the contract accepts an
opening only if it matches the ballot, so a count cannot be falsified by
whoever runs it.

## Checking a setup

Against a local node and two daemons:

```sh
DRAND_URLS=http://127.0.0.1:8081,http://127.0.0.1:8082 node tools/ibc-check/ballot-box.mjs
```

It runs two boxes through a whole vote: joining on request, refusing an
organizer who is not allowed, ballots through both boxes and the paste-in
page, a late enrolment, the automatic count, and one box down.
