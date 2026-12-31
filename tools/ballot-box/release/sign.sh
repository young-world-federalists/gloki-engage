#!/usr/bin/env bash
# Checks a ballot box release and signs it, for one of its signers.
#
#   tools/ballot-box/release/sign.sh <version> <your name> <your ssh key>
#
# Run it in a checkout of gloki-engage, on your own computer (macOS or Linux).
# It builds the release itself from the tag box-v<version>, and signs only if
# the published release is byte for byte what it built: your signature then
# says "this update is exactly the public code of that tag", whoever built
# the published copy. It shows what changed since the last release before it
# asks. <your name> is your line in allowed_signers; <your ssh key> the private
# key whose public half is on that line (a hardware key, ed25519-sk, is best).
set -euo pipefail
die() { printf 'sign: %s\n' "$*" >&2; exit 1; }

VERSION="${1:-}" WHO="${2:-}" KEY="${3:-}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] && [ -n "$WHO" ] && [ -n "$KEY" ] || die "usage: sign.sh <version> <your name> <your ssh key>"
[[ "$WHO" =~ ^[A-Za-z0-9._@-]+$ ]] || die "a name is letters, digits and . _ @ - only"
REPO="young-world-federalists/gloki-engage"
TAG="box-v$VERSION"
BASE="ballot-box-$VERSION"
ROOT="$(git rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git -C "$ROOT" fetch --quiet origin "refs/tags/$TAG:refs/tags/$TAG" || die "no tag $TAG on GitHub yet"
node "$ROOT/tools/ballot-box/release/build.mjs" "$WORK/mine" "$TAG" >/dev/null

URL="https://github.com/$REPO/releases/download/$TAG"
curl -fsSL -o "$WORK/$BASE.json" "$URL/$BASE.json" || die "the release $TAG has no $BASE.json yet"
curl -fsSL -o "$WORK/$BASE.tar" "$URL/$BASE.tar" || die "the release $TAG has no $BASE.tar yet"
cmp -s "$WORK/mine/$BASE.json" "$WORK/$BASE.json" || die "the published manifest differs from the one built here from $TAG: do not sign"
cmp -s "$WORK/mine/$BASE.tar" "$WORK/$BASE.tar" || die "the published release differs from the one built here from $TAG: do not sign"
echo "The published release is exactly what $TAG builds."
echo

PREV="$(git -C "$ROOT" tag --list 'box-v*' --sort=-v:refname | grep -v "^$TAG\$" | head -1 || true)"
if [ -n "$PREV" ]; then
  echo "What changed since $PREV, in what a box runs:"
  git -C "$ROOT" log --oneline "$PREV..$TAG" -- tools/ballot-box src/services/ballot src/services/crypto src/assets/contracts/sol/ballot
  git -C "$ROOT" diff --stat "$PREV" "$TAG" -- tools/ballot-box src/services/ballot src/services/crypto src/assets/contracts/sol/ballot | tail -1
else
  echo "This is the first release."
fi
echo
cat "$WORK/$BASE.json"
echo
read -r -p "Sign $BASE as $WHO? Boxes install it 48 hours after enough people sign. [y/N] " yes
[ "$yes" = y ] || [ "$yes" = Y ] || die "not signed"

cp "$WORK/$BASE.json" "$WORK/sign.json"
ssh-keygen -Y sign -f "$KEY" -n gloki-ballot-box "$WORK/sign.json"
OUT="$BASE.json.$WHO.sig"
mv "$WORK/sign.json.sig" "$OUT"
echo "Signed: $OUT"
# Does it count? A box counts a signature only under a name and a key on its own list; a new box takes this release's.
git -C "$ROOT" show "$TAG:tools/ballot-box/release/allowed_signers" > "$WORK/allowed_signers" 2>/dev/null || : > "$WORK/allowed_signers"
if ssh-keygen -Y verify -f "$WORK/allowed_signers" -I "$WHO" -n gloki-ballot-box -s "$OUT" < "$WORK/$BASE.json" >/dev/null 2>&1; then
  echo "It counts as the signature of $WHO on a box that takes this release's list of signers."
else
  echo "WARNING: with this release's list of signers (tools/ballot-box/release/allowed_signers) this signature does not count as $WHO's: the name or the key is not the one on your line there. A box counts it only if its own list (/etc/gloki-box/allowed_signers) has this key under this name." >&2
fi
if command -v gh >/dev/null && gh release upload "$TAG" "$OUT" --repo "$REPO"; then
  echo "Attached to the release $TAG."
else
  echo "Attach $OUT to the release by hand: https://github.com/$REPO/releases/tag/$TAG (Edit, then drop the file in)."
fi
