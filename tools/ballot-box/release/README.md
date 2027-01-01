# Installing a ballot box once, and keeping it up to date

A keeper installs a box once. After that it updates itself, and no single
person can change what any box runs. Not audited.

On 25 December 2026 box1 stopped for 31 hours: node1 had moved to ibc-go
0.3.0, the box still had the 0.2.0 client, and an automatic system update
restarted it. Nobody had to do anything wrong for that to happen, so the fix
is in how boxes are installed and updated, not in a checklist.

## For a keeper: install

On a Debian or Ubuntu server with systemd, an ibc node, Node.js 22.18 or later,
and (once the stewards have made their joint key) a drand daemon:

```sh
V=1.0.3   # the newest release: https://github.com/young-world-federalists/gloki-engage/releases
curl -LO https://github.com/young-world-federalists/gloki-engage/releases/download/box-v$V/ballot-box-$V.tar
tar -xf ballot-box-$V.tar
sudo ballot-box-$V/tools/ballot-box/release/install.sh \
  --node https://your-node.example.org --partner https://the-other-box.example.org
```

This needs a release that lists its signers (`allowed_signers`, "Signing"
below): with fewer than two the installer stops before it changes anything.

Add `--first` on one box of a pair, and only on one, so that the two never
update on the same day. Each box says in its `/health` which it is
(`update.order`); two boxes set the same way install nothing, and their
updaters say what to change (`--first` on one, or `--second` to undo it).
They notice this only once a release is waiting, and after the change the
partner may need up to an hour to see it. Check both `/health` pages after
installing the pair.

Run the installer from the unpacked release, never from a checkout of the
repository: it stops there, because a checkout would give the box the app's
packages. If the server's own Node.js is older than 22.18 and a newer one
stands beside it, name it: `--nodejs /opt/node-v24/bin/node`. The box and its
updater then run with that one, and a later run keeps it. The installer sets up the box, its updater, restart settings for the box,
drand, the web front and the node, and says what is left (the drand key
ceremony and TLS, once; see `../README.md`).

**An existing box is taken over**: its keys, settings and ballots stay where
they are. Taking it over restarts it once, so first the installer asks whether
a vote is running and whether this release would start here. If a vote runs,
or it cannot tell, it stops and the box is not touched. If the new box does not
come up well within two minutes, what ran before is put back and the installer
ends with an error. Look at the old unit first
(`systemctl cat ballot-box`): the installer stops, and says what to do, if the
box runs as root, listens on another address than 127.0.0.1, or lies in a home
folder. A unit without a port is a box on port 2700. A box that runs under
another unit name is not taken over: the installer stops, names the process,
and says how to move its unit to `ballot-box.service` first, so that two boxes
never serve one folder. The box keeps its user and that user's own group.

All options:

| Option | Default | What it does |
|---|---|---|
| `--needed <n>` | 2 | how many signers must sign a release before this box installs it |
| `--one-signature-is-enough` | off | needed with `--needed 1`: one person can then change what the box runs |
| `--signers <file>` | the server's list; on a first install the release's | who may sign |
| `--node <url>` | none | the box's ibc node, by its public address (a new box only) |
| `--drand <url>` | `http://127.0.0.1:8081` | the drand daemon (a new box only) |
| `--partner <url>` | the box's own `peer`, if it has one | the other box of the pair: updates go one box at a time |
| `--first` | off | this box updates first, its partner a day later |
| `--second` | off | this box follows its partner (undoes an earlier `--first`) |
| `--nodejs <path>` | the one the box runs with now, else the one on the PATH | the Node.js for the box and its updater |
| `--user`, `--dir`, `--port` | `ballot-box`, `/var/lib/ballot-box`, 8090 | for a new box; an existing one keeps its own |
| `--no-updates` | off | no updater: the keeper updates by hand |
| `--leave-node-service` | off | no restart setting for `ibc.service` |
| `--even-during-a-vote` | off | restart the box although a vote runs, or nobody can tell |
| `--beside-another-box` | off | install although another box runs (or is set to run) on this server outside `ballot-box.service`; needs `--dir` and `--port` of its own |

**Run again** (also to change a setting), the installer keeps
`/etc/gloki-box/allowed_signers` and `/etc/gloki-box/updates.json` and changes
only what an option names. `updates.json` says what is in force; a number in it
that is not a number stops the updater, which then says so.

To check the first download by hand, compare it with the signed manifest
(`ballot-box-$V.json`, whose `sha256` is the tar's) and the signatures beside
it: `ssh-keygen -Y verify -f allowed_signers -I <name> -n gloki-ballot-box -s ballot-box-$V.json.<name>.sig < ballot-box-$V.json`.

## What the box then does by itself

Every hour the updater (`updater.mjs`) looks for a newer release. It installs
one only when **all** of these hold:

1. **Enough people signed it**: 2 of the people in
   `/etc/gloki-box/allowed_signers` (set at install; a release cannot change
   who signs or how many). One key is one signer, whatever names it has.
2. **It has been out for 48 hours** since this box first saw it signed: time
   for anyone to look at it and for a keeper to pause. A release replaced under
   the same number starts its 48 hours again. Of several releases, the newest
   that has waited long enough goes in, so a later one does not stop an earlier
   one: to withdraw a release, delete it on GitHub, or pause.
3. **One box at a time**: the second box of a pair waits until the first has
   run the release, healthy, for 24 hours (at most a week, in case the first
   is paused; days on which a vote holds either box back do not count). What
   the first refused or rolled back does not go in on the second either.
   Two boxes that are both set to go first, or both to follow, install nothing
   until one keeper changes theirs: the watcher tells them after three hours.
4. **No vote it carries is open or being counted.** If votes hold it back for
   two weeks, `/health` says so and the keeper gets an email. A box whose node
   no longer takes its client cannot tell; then the new release is asked, and
   if that cannot tell either, nothing is changed.
5. **Its node and its drand daemon are fine** (`waiting for box` until they
   are), or the box is off anyway: at a bad moment nobody can tell whether a
   new version works.
6. **The new version passes its own check** (it would start, its node serves
   its ibc client, its drand daemon serves its chain) before the running box
   is touched. If it does not pass, it is checked again each hour.

Then it switches, restarts, and watches `/health`. If the new version is not
healthy within two minutes it switches back by itself and never tries that
version again. Only if the trouble was not the release's own (the daemon or
node went away just then, or the old version does not come up either) does it
try again, at most three times on a box that worked before. A reboot in the
middle is no harm: the next run finishes the switch or goes back. Older
releases stay on disk for that.

Only one of them works at a time: an updater run that finds another run, or
`install.sh`, at work does nothing, and `install.sh` stops and says so.

Each box shows what its updater last did in `/health` (`update`), and which
release it runs (`version`). The watcher (`tools/watch`) emails the keeper on
a roll-back, a release refused or an updater failing for three hours, an
updater that has not run for a day, a box held back by votes for two weeks, a
box that cannot start, and a box whose node has moved ahead of its ibc client.

**Pause** all of it: `sudo touch /etc/gloki-box/PAUSE`. **Resume**: delete the
file. A keeper who installs an older release by hand pauses too, or the
updater brings the newer one in again within the hour. **See what it would do now**:
`sudo node /opt/gloki-ballot-box/current/tools/ballot-box/release/updater.mjs status`.

## What still needs a person

Install once is not "never look again". A keeper still hears, by email, when
the server's disk fills, its bill goes unpaid, its certificate cannot renew,
or a release is rolled back. The drand key share is not backed up (the
stewards chose that on 22 December 2026): a server that is lost during a vote
loses that vote's sealed ballots. The server's own security updates come from
the system (`unattended-upgrades`); the box survives the restarts they cause.

## For a signer: signing a release

1. Someone raises `tools/ballot-box/VERSION`, merges it, and pushes the tag:
   `git tag box-v1.0.3 && git push origin box-v1.0.3`. A workflow builds the
   release from the tag and publishes it, unsigned.
2. Each signer, on their own computer, in a checkout of this repository:
   `tools/ballot-box/release/sign.sh 1.0.3 <your name> <your ssh key>`.
   It rebuilds the release from the tag, refuses if the published copy differs
   by one byte, shows what changed since the last release, asks, signs,
   says whether the signature counts under that name with the release's list
   of signers, and attaches it.

A signature says "this update is exactly the public code of that tag". It does
not say the code is right: that takes reading it, or an outside review.

Making a signing key, once (a hardware key is best; the `-sk` type keeps the
key on it):

```sh
ssh-keygen -t ed25519-sk -C "gloki box releases" -f ~/.ssh/gloki-box-signing   # or -t ed25519 without a hardware key
```

A hardware key needs OpenSSH 8.2 or later on the signer's computer and on each
box's server (`ssh -V`); the key asks for a touch at every signature.

The public half (`~/.ssh/gloki-box-signing.pub`) goes in `allowed_signers` as
`<name> namespaces="gloki-ballot-box" <the public key>`, one line for each
person, in this folder for new installs (before the first release is tagged: an
install needs at least two) and in `/etc/gloki-box/allowed_signers` on each box that should trust it.

## Where this is weak, and what limits it

- **A signature is only as good as the checking behind it.** The script makes
  "same bytes as the public code" cheap to check. Whether the code is good is
  another matter: it needs readers, or an outside review, before real votes.
- **The signers are also the keepers**, while there are two boxes. Then no one
  can change both boxes alone. With more boxes, signers should come from
  different organizations, and a keeper can add themself to the list and raise
  `needed` on their own box (`install.sh --needed 3`, or in
  `/etc/gloki-box/updates.json`), so that nothing goes in without them.
- **Stolen keys.** One stolen key changes nothing. All of them together could
  put any code on every box, 48 hours after publishing: hardware keys, and
  the 48 hours, are the defence. A keeper who sees a release they did not
  expect pauses their box.
- **GitHub.** Releases are fetched from GitHub; it can withhold one, not forge
  one. An older release is never installed.
- **Two versions side by side.** For a day the two boxes of a pair run
  different releases, so a release must work with the one before it.
- **A roll-back catches a box that breaks, not one that misbehaves quietly.**
  The boxes' check of each other's reading of a vote (`peers` in `/health`)
  catches part of that.

## Upgrading the node next to a box

Until nodes update themselves (below), a node is upgraded by hand. Before:
`box.mjs busy` must say no vote is running, and the release notes must say
whether the node still serves the box's client (`minApiVersion`). After: open
the box's `/health`. `"client": "ok"` is done. `"behind"` still works; a box
release with the newer client follows. `"refused"` (or a box that says it
cannot start) means the box needs a release with the new client now: until
then it carries no vote. The watcher emails the keeper in both cases, so this
is no longer found by a vote that hangs (25 December 2026).

## Nodes

An ibc node is Ouri's software. Its releases are Debian packages built by its
own workflow, with checksums (`SHA256SUMS`); a node can follow them the same
way only with his agreement, and only for releases that need no person (no
data wipe, still serving the API version its boxes and apps speak). The box
already tells its keeper when its node has moved ahead of its client.
