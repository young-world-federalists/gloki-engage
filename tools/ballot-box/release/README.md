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
V=1.0.0   # the newest release: https://github.com/young-world-federalists/gloki-engage/releases
curl -LO https://github.com/young-world-federalists/gloki-engage/releases/download/box-v$V/ballot-box-$V.tar
tar -xf ballot-box-$V.tar
sudo ballot-box-$V/tools/ballot-box/release/install.sh \
  --node https://your-node.example.org --partner https://the-other-box.example.org
```

Add `--first` on one box of a pair, so that the two never update on the same
day. The installer sets up the box, its updater, restart settings for the box,
drand, the web front and the node, and says what is left (the drand key
ceremony and TLS, once; see `../README.md`). An existing box is taken over: its
keys, settings and ballots stay where they are.

To check the first download by hand, compare it with the signed manifest
(`ballot-box-$V.json`, whose `sha256` is the tar's) and the signatures beside
it: `ssh-keygen -Y verify -f allowed_signers -I <name> -n gloki-ballot-box -s ballot-box-$V.json.<name>.sig < ballot-box-$V.json`.

## What the box then does by itself

Every hour the updater (`updater.mjs`) looks for a newer release. It installs
one only when **all** of these hold:

1. **Enough people signed it**: 2 of the people in
   `/etc/gloki-box/allowed_signers` (set at install; a release cannot change
   who signs or how many).
2. **It has been out for 48 hours** since this box first saw it signed: time
   for anyone to look at it and for a keeper to pause.
3. **One box at a time**: the second box of a pair waits until the first has
   run the release, healthy, for 24 hours (at most a week, in case the first
   is paused).
4. **No vote it carries is open or being counted.** If votes hold it back for
   two weeks, `/health` says so and the keeper gets an email.
5. **The new version passes its own check** (it would start, its node serves
   its ibc client, its drand daemon serves its chain) before the running box
   is touched.

Then it switches, restarts, and watches `/health`. If the new version is not
healthy within two minutes it switches back by itself and never tries that
version again. Older releases stay on disk for that.

Each box shows what its updater last did in `/health` (`update`), and which
release it runs (`version`). The watcher (`tools/watch`) emails the keeper on
a roll-back, a refused release, a box held back by votes for two weeks, a box
that cannot start, and a box whose node has moved ahead of its ibc client.

**Pause** all of it: `sudo touch /etc/gloki-box/PAUSE`. **Resume**: delete the
file. **See what it would do now**:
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
   `git tag box-v1.0.1 && git push origin box-v1.0.1`. A workflow builds the
   release from the tag and publishes it, unsigned.
2. Each signer, on their own computer, in a checkout of this repository:
   `tools/ballot-box/release/sign.sh 1.0.1 <your name> <your ssh key>`.
   It rebuilds the release from the tag, refuses if the published copy differs
   by one byte, shows what changed since the last release, asks, signs, and
   attaches the signature.

A signature says "this update is exactly the public code of that tag". It does
not say the code is right: that takes reading it, or an outside review.

Making a signing key, once (a hardware key is best; the `-sk` type keeps the
key on it):

```sh
ssh-keygen -t ed25519-sk -C "gloki box releases" -f ~/.ssh/gloki-box-signing   # or -t ed25519 without a hardware key
```

The public half (`~/.ssh/gloki-box-signing.pub`) goes in `allowed_signers` as
`<name> namespaces="gloki-ballot-box" <the public key>`, in this folder for new
installs and in `/etc/gloki-box/allowed_signers` on each box that should trust it.

## Where this is weak, and what limits it

- **A signature is only as good as the checking behind it.** The script makes
  "same bytes as the public code" cheap to check. Whether the code is good is
  another matter: it needs readers, or an outside review, before real votes.
- **The signers are also the keepers**, while there are two boxes. Then no one
  can change both boxes alone. With more boxes, signers should come from
  different organizations, and a keeper can add themself to the list and raise
  `needed` on their own box, so that nothing goes in without them.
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
