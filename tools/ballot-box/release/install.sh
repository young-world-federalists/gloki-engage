#!/usr/bin/env bash
# Installs a ballot box from this release, once. After this the box keeps
# itself up to date from releases that enough signers signed
# (release/updater.mjs), and restarts by itself after any failure.
#
#   sudo ./tools/ballot-box/release/install.sh [options]
#
# Run it from the unpacked release folder (ballot-box-<version>/). It works on
# Debian or Ubuntu with systemd, next to an ibc node.
#
#   --node <url>          the box's ibc node, by its PUBLIC address (https://…). Needed for a new box.
#   --drand <url>         the drand daemon's HTTP address (default http://127.0.0.1:8081)
#   --partner <url>       the other box of the pair (https://…): updates go one box at a time
#   --first               this box installs a release first; its partner follows a day later
#   --signers <file>      who may sign releases (ssh allowed_signers; default: the one in this release)
#   --needed <n>          how many of them must sign a release (default 2)
#   --user <name>         the box's system user (default ballot-box)
#   --dir <path>          the box's folder (default /var/lib/ballot-box)
#   --port <n>            the box's local port (default 8090)
#   --no-updates          install without the updater (a keeper who wants to update by hand)
#   --leave-node-service  do not add the restart drop-in to ibc.service
#
# An existing box (systemd unit ballot-box.service) is taken over: its user,
# folder and port are read from that unit, which is kept as a backup. Its
# folder (keys, settings, ballots in transit) is never touched.
#
# What it does not do: the drand key ceremony with the other stewards, and the
# web front's TLS. tools/ballot-box/README.md has both. It says what is left at
# the end.
set -euo pipefail

say() { printf '%s\n' "$*"; }
die() { printf 'install: %s\n' "$*" >&2; exit 1; }

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
VERSION="$(tr -d '[:space:]' < "$HERE/tools/ballot-box/VERSION")"
NODE_URL="" DRAND="http://127.0.0.1:8081" PARTNER="" FIRST=0 SIGNERS="$HERE/tools/ballot-box/release/allowed_signers"
NEEDED=2 BOX_USER="ballot-box" DIR="/var/lib/ballot-box" PORT=8090 UPDATES=1 NODE_SERVICE=1
while [ $# -gt 0 ]; do
  case "$1" in
    --node) NODE_URL="$2"; shift 2 ;;
    --drand) DRAND="$2"; shift 2 ;;
    --partner) PARTNER="${2%/}"; shift 2 ;;
    --first) FIRST=1; shift ;;
    --signers) SIGNERS="$2"; shift 2 ;;
    --needed) NEEDED="$2"; shift 2 ;;
    --user) BOX_USER="$2"; shift 2 ;;
    --dir) DIR="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --no-updates) UPDATES=0; shift ;;
    --leave-node-service) NODE_SERVICE=0; shift ;;
    *) die "unknown option $1 (see the top of this file)" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "run it as root (sudo)"
command -v systemctl >/dev/null || die "systemd is needed"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "no release version in $HERE/tools/ballot-box/VERSION"

# ── What the server needs ──
NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || die "Node.js 22.18 or later is needed (https://nodejs.org, or the NodeSource packages for Debian/Ubuntu)"
"$NODE_BIN" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' \
  || die "Node.js $("$NODE_BIN" --version) is too old: the box needs 22.18 or later"
command -v npm >/dev/null || die "npm is needed (it comes with Node.js)"
command -v ssh-keygen >/dev/null || die "ssh-keygen is needed to check release signatures (apt install openssh-client)"
command -v runuser >/dev/null || die "runuser is needed (util-linux)"

# ── An existing box: keep its user, folder and port ──
UNIT=/etc/systemd/system/ballot-box.service
if [ -f "$UNIT" ]; then
  OLD_USER="$(sed -n 's/^User=//p' "$UNIT" | head -1)"
  OLD_EXEC="$(sed -n 's/^ExecStart=//p' "$UNIT" | head -1)"
  if [[ "$OLD_EXEC" =~ box\.mjs[[:space:]]+serve[[:space:]]+([^[:space:]]+)([[:space:]]+([0-9]+))? ]]; then
    DIR="${BASH_REMATCH[1]}"
    [ -n "${BASH_REMATCH[3]:-}" ] && PORT="${BASH_REMATCH[3]}"
  fi
  [ -n "$OLD_USER" ] && BOX_USER="$OLD_USER"
  cp "$UNIT" "$UNIT.before-$VERSION.$(date +%Y%m%d%H%M%S)"
  say "taking over the existing box: user $BOX_USER, folder $DIR, port $PORT (old unit kept as a backup)"
fi

# ── Signers ──
[ -f "$SIGNERS" ] || die "no signers file at $SIGNERS (--signers <file>)"
LISTED="$(grep -cE '^[A-Za-z0-9._@-]+[[:space:]]' "$SIGNERS" || true)"
if [ "$UPDATES" -eq 1 ] && [ "$LISTED" -lt "$NEEDED" ]; then
  die "$SIGNERS lists $LISTED signer(s); $NEEDED are needed to sign a release. Add the signers' keys, or install with --no-updates"
fi

# ── User and folders ──
if ! id "$BOX_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$DIR" --shell /usr/sbin/nologin "$BOX_USER"
fi
install -d -m 0700 -o "$BOX_USER" -g "$BOX_USER" "$DIR"
install -d -m 0755 /opt/gloki-ballot-box /opt/gloki-ballot-box/releases /etc/gloki-box
install -d -m 0700 /var/lib/gloki-box-updater

# ── This release ──
TARGET="/opt/gloki-ballot-box/releases/$VERSION"
if [ "$HERE" != "$TARGET" ]; then
  rm -rf "$TARGET.part"
  mkdir -p "$TARGET.part"
  (cd "$HERE" && tar --exclude=./node_modules -cf - .) | (cd "$TARGET.part" && tar -xf - --no-same-owner)
  (cd "$TARGET.part" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
  rm -rf "$TARGET"
  mv "$TARGET.part" "$TARGET"
fi
chmod -R a+rX "$TARGET"
ln -sfn "$TARGET" /opt/gloki-ballot-box/current.new
mv -T /opt/gloki-ballot-box/current.new /opt/gloki-ballot-box/current
say "installed release $VERSION in $TARGET"

# ── Settings for the updater ──
install -m 0644 "$SIGNERS" /etc/gloki-box/allowed_signers
AFTER=24
[ "$FIRST" -eq 1 ] && AFTER=0
if [ ! -f /etc/gloki-box/updates.json ]; then
  "$NODE_BIN" -e '
    const [partner, after, needed, dir, user, port] = process.argv.slice(1);
    process.stdout.write(JSON.stringify({
      releases: "https://api.github.com/repos/young-world-federalists/gloki-engage/releases?per_page=30",
      signers: "/etc/gloki-box/allowed_signers", needed: Number(needed),
      wait_hours: 48, partner, after_partner_hours: partner ? Number(after) : 0, partner_wait_days: 7, vote_wait_days: 14,
      box_dir: dir, box_user: user, health: `http://127.0.0.1:${port}/health`,
    }, null, 2) + "\n");' "$PARTNER" "$AFTER" "$NEEDED" "$DIR" "$BOX_USER" "$PORT" > /etc/gloki-box/updates.json
  say "wrote /etc/gloki-box/updates.json"
else
  say "kept /etc/gloki-box/updates.json as it is"
fi

# ── systemd ──
fill() { sed -e "s#@NODE@#$NODE_BIN#g" -e "s#@USER@#$BOX_USER#g" -e "s#@DIR@#$DIR#g" -e "s#@PORT@#$PORT#g" "$1"; }
SD="$TARGET/tools/ballot-box/release/systemd"
fill "$SD/ballot-box.service" > "$UNIT"
fill "$SD/gloki-box-update.service" > /etc/systemd/system/gloki-box-update.service
install -m 0644 "$SD/gloki-box-update.timer" /etc/systemd/system/gloki-box-update.timer
for svc in drand caddy nginx ibc; do
  [ "$svc" = ibc ] && [ "$NODE_SERVICE" -eq 0 ] && continue
  if systemctl cat "$svc.service" >/dev/null 2>&1; then
    install -d "/etc/systemd/system/$svc.service.d"
    install -m 0644 "$SD/restart-always.conf" "/etc/systemd/system/$svc.service.d/restart-always.conf"
    say "$svc: restarts after any failure, and never gives up"
  fi
done
systemctl daemon-reload

# ── The box itself ──
LEFT=()
if [ ! -f "$DIR/box.json" ]; then
  if [ -z "$NODE_URL" ]; then
    LEFT+=("make the box: sudo -u $BOX_USER $NODE_BIN /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs init $DIR <your node's public https address> $DRAND")
  elif curl -fsS --max-time 5 "$DRAND/chains" >/dev/null 2>&1; then
    runuser -u "$BOX_USER" -- "$NODE_BIN" /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs init "$DIR" "$NODE_URL" "$DRAND"
  else
    LEFT+=("the drand daemon does not answer at $DRAND yet: do the key ceremony with the other stewards (tools/ballot-box/README.md, section 1), then: sudo -u $BOX_USER $NODE_BIN /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs init $DIR $NODE_URL $DRAND")
  fi
fi
if [ -f "$DIR/box.json" ]; then
  systemctl enable ballot-box.service >/dev/null
  systemctl restart ballot-box.service
  for _ in $(seq 1 24); do
    if curl -fsS --max-time 5 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then break; fi
    sleep 5
  done
  curl -sS --max-time 5 "http://127.0.0.1:$PORT/health" || true
  say ""
  runuser -u "$BOX_USER" -- "$NODE_BIN" /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs check "$DIR" || LEFT+=("box.mjs check found trouble: see above")
  grep -q '"organizers": \[\]' "$DIR/box.json" && LEFT+=("say whose votes the box carries: box.mjs allow $DIR <organizer agent> <their node>")
  grep -q '"peers": \[\]' "$DIR/box.json" && [ -n "$PARTNER" ] && LEFT+=("tell the box its partner: box.mjs peer $DIR $PARTNER")
fi
if [ "$UPDATES" -eq 1 ]; then
  systemctl enable --now gloki-box-update.timer >/dev/null
  say "updates: on (signed by $NEEDED of the signers in /etc/gloki-box/allowed_signers, 48 hours after release, never during a vote; pause: touch /etc/gloki-box/PAUSE)"
else
  systemctl disable --now gloki-box-update.timer >/dev/null 2>&1 || true
  say "updates: off (installed with --no-updates)"
fi

# ── The server's own security updates ──
if ! dpkg -s unattended-upgrades >/dev/null 2>&1; then
  LEFT+=("turn on the system's own security updates: apt install unattended-upgrades && dpkg-reconfigure -plow unattended-upgrades")
fi
LEFT+=("put the box behind your web front with TLS (tools/ballot-box/README.md, \"Run it\"), if it is not already")
LEFT+=("ask the watcher's keepers to add this box to watch/targets.json, so that an outage reaches you by email")

say ""
say "Left to do:"
for item in "${LEFT[@]}"; do say "  - $item"; done
