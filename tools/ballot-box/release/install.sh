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
#   --second              this box follows its partner (to undo an earlier --first)
#   --signers <file>      who may sign releases (ssh allowed_signers; default: the list already on this
#                         server, and on a first install the one in this release)
#   --needed <n>          how many of them must sign a release (default 2, and no fewer)
#   --one-signature-is-enough   with --needed 1: this keeper accepts that one person can change the box
#   --user <name>         the box's system user (default ballot-box)
#   --dir <path>          the box's folder (default /var/lib/ballot-box)
#   --port <n>            the box's local port (default 8090)
#   --nodejs <path>       the Node.js to run the box with (default: the one the box runs with now, if it is
#                         new enough, else the one on the PATH), for example /opt/node-v24/bin/node
#   --no-updates          install without the updater (a keeper who wants to update by hand)
#   --leave-node-service  do not add the restart drop-in to ibc.service
#   --even-during-a-vote  restart a box although a vote it carries is running, or it cannot tell
#   --beside-another-box  install although another box runs, or has a unit, on this server outside
#                         ballot-box.service; name this box's own --dir and --port with it
#
# An existing box (systemd unit ballot-box.service) is taken over: its user,
# folder and port are read from that unit, which is kept as a backup. Its
# folder (keys, settings, ballots in transit) is never touched. A box that runs
# under another unit name is not taken over: the script stops and says what to
# do. Before the box
# is stopped, this release is asked whether a vote is running (then it stops
# here) and whether it would start. If the new box does not come up, what ran
# before is put back, and this script ends with an error.
#
# Run again, it keeps the server's signers and updater settings, and changes
# only those named on the command line.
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
NEEDED="" ONE_IS_ENOUGH=0 EVEN_DURING_A_VOTE=0 SIGNERS_GIVEN=0 BOX_USER="ballot-box" DIR="/var/lib/ballot-box" PORT=8090 UPDATES=1 NODE_SERVICE=1
SECOND=0 NODEJS="" BESIDE=0 DIR_GIVEN=0 PORT_GIVEN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --node|--drand|--partner|--signers|--needed|--user|--dir|--port|--nodejs) [ -n "${2:-}" ] || die "$1 needs a value" ;;
  esac
  case "$1" in
    --node) NODE_URL="$2"; shift 2 ;;
    --drand) DRAND="$2"; shift 2 ;;
    --partner) PARTNER="${2%/}"; shift 2 ;;
    --first) FIRST=1; shift ;;
    --second) SECOND=1; shift ;;
    --nodejs) NODEJS="$2"; shift 2 ;;
    --beside-another-box) BESIDE=1; shift ;;
    --signers) SIGNERS="$2"; SIGNERS_GIVEN=1; shift 2 ;;
    --needed) NEEDED="$2"; shift 2 ;;
    --one-signature-is-enough) ONE_IS_ENOUGH=1; shift ;;
    --even-during-a-vote) EVEN_DURING_A_VOTE=1; shift ;;
    --user) BOX_USER="$2"; shift 2 ;;
    --dir) DIR="$2"; DIR_GIVEN=1; shift 2 ;;
    --port) PORT="$2"; PORT_GIVEN=1; shift 2 ;;
    --no-updates) UPDATES=0; shift ;;
    --leave-node-service) NODE_SERVICE=0; shift ;;
    *) die "unknown option $1 (see the top of this file)" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "run it as root (sudo)"
command -v systemctl >/dev/null || die "systemd is needed"
command -v curl >/dev/null || die "curl is needed (apt install curl)"
[[ "$PORT" =~ ^[1-9][0-9]{0,4}$ ]] || die "--port must be a number"
[ -z "$NEEDED" ] || [[ "$NEEDED" =~ ^[1-9][0-9]{0,2}$ ]] || die "--needed must be a whole number of 2 or more, not \"$NEEDED\""
[ "$NEEDED" != 1 ] || [ "$ONE_IS_ENOUGH" -eq 1 ] || die "with --needed 1, one person alone can change what this box runs. If that is what you want, add --one-signature-is-enough"
[ -z "$PARTNER" ] || [[ "$PARTNER" =~ ^https?://[^[:space:]/]+ ]] || die "--partner must be the other box's address (https://…)"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "no release version in $HERE/tools/ballot-box/VERSION"
[ "$FIRST" -eq 0 ] || [ "$SECOND" -eq 0 ] || die "--first and --second cannot both be given"
[ "$BESIDE" -eq 0 ] || { [ "$DIR_GIVEN" -eq 1 ] && [ "$PORT_GIVEN" -eq 1 ]; } \
  || die "--beside-another-box needs a folder and a port of the second box's own: name both (--dir <path> --port <n>), not those of the box that runs now. Nothing was changed"
# A checkout of the repository has the app's packages at its top, and a box must never run with those.
grep -q '"name":[[:space:]]*"gloki-ballot-box"' "$HERE/package.json" 2>/dev/null \
  || die "run this from an unpacked release (ballot-box-<version>/, from the releases page), not from a checkout of the repository: $HERE is not a release. Nothing was changed"

# ── What the server needs ──
command -v ssh-keygen >/dev/null || die "ssh-keygen is needed to check release signatures (apt install openssh-client)"
command -v runuser >/dev/null || die "runuser is needed (util-linux)"
command -v flock >/dev/null || die "flock is needed (util-linux)"

# ── Not beside a running updater, or another install ──
# The lock goes when this script ends, however it ends (updater.mjs takes the same one).
install -d -m 0700 /var/lib/gloki-box-updater
exec 9>>/var/lib/gloki-box-updater/lock
flock -n 9 || die "the updater, or another install, is at work on this box right now. Nothing was changed. Run this again in a few minutes"

# ── An existing box: keep its user, folder and port ──
UNIT=/etc/systemd/system/ballot-box.service
HAD_UNIT=0
# The unit may also stand where packages put theirs (/lib or /usr/lib/systemd/system): read it there, and the
# installer's own unit in /etc then takes its place with the same user, folder and port.
FOUND_UNIT="$UNIT"
if [ ! -f "$UNIT" ]; then
  for f in /usr/local/lib/systemd/system/ballot-box.service /usr/lib/systemd/system/ballot-box.service /lib/systemd/system/ballot-box.service; do
    [ -f "$f" ] && { FOUND_UNIT="$f"; break; }
  done
fi
if [ -f "$FOUND_UNIT" ]; then
  HAD_UNIT=1
  OLD_USER="$(sed -n 's/^User=//p' "$FOUND_UNIT" | head -1)"
  OLD_EXEC="$(sed -n 's/^ExecStart=//p' "$FOUND_UNIT" | head -1)"
  [[ "$OLD_EXEC" =~ box\.mjs[[:space:]]+serve[[:space:]]+([^[:space:]]+)([[:space:]]+([0-9]+))? ]] \
    || die "cannot read the box's folder and port from $FOUND_UNIT (ExecStart: $OLD_EXEC). Make that line \"… box.mjs serve <folder> <port>\", then run this again. Nothing was changed"
  DIR="${BASH_REMATCH[1]}"
  PORT="${BASH_REMATCH[3]:-2700}" # box.mjs listens on 2700 when the unit names no port
  [[ "$DIR" = /* ]] || die "the unit names the box's folder as \"$DIR\": write its full path in $FOUND_UNIT, then run this again. Nothing was changed"
  [ -n "$OLD_USER" ] || die "the box has run as root so far ($FOUND_UNIT has no User= line), and its keys belong to root. When no vote is running: stop it, make a user (useradd --system --home-dir $DIR --shell /usr/sbin/nologin ballot-box), give it the folder (chown -R ballot-box: $DIR), add \"User=ballot-box\" to the unit, start it (systemctl daemon-reload && systemctl start ballot-box), then run this again. Nothing was changed"
  BOX_USER="$OLD_USER"
  OLD_HOST="$(sed -n 's/^Environment=.*BOX_HOST=\([^" ]*\).*/\1/p' "$FOUND_UNIT" | head -1)"
  case "$OLD_HOST" in ''|127.0.0.1|localhost) ;; *) die "the box listens on $OLD_HOST (BOX_HOST in $FOUND_UNIT); this installer's box listens on 127.0.0.1. Point your web front there first and take the line out. Nothing was changed" ;; esac
  say "taking over the existing box: user $BOX_USER, folder $DIR, port $PORT"
fi

# ── A box under another unit name is not taken over, and not doubled ──
# Two boxes on one folder would each pass on and hand in the same ballots; two on one port cannot both start.
if [ "$BESIDE" -eq 0 ]; then
  OTHERS=""
  for p in /proc/[0-9]*; do
    [ -r "$p/cmdline" ] || continue
    CMD="$({ tr '\0' ' ' < "$p/cmdline"; } 2>/dev/null || true)" # a process may end while this looks
    [[ "$CMD" =~ (^|[/[:space:]])box\.mjs[[:space:]]+serve([[:space:]]|$) ]] || continue
    grep -q '/ballot-box\.service$' "$p/cgroup" 2>/dev/null && continue
    OTHERS+="  ${p##*/}: $CMD"$'\n'
  done
  # A box under another unit that is stopped right now (or waiting to restart) would start again at the next boot.
  for f in /etc/systemd/system/*.service /usr/local/lib/systemd/system/*.service /usr/lib/systemd/system/*.service /lib/systemd/system/*.service; do
    [ -f "$f" ] || continue
    [ "${f##*/}" = ballot-box.service ] && continue
    case "$OTHERS" in *"the unit ${f##*/} "*) continue ;; esac # /lib and /usr/lib are one folder on most servers
    grep -qE '^ExecStart=.*(^|[/[:space:]=])box\.mjs[[:space:]]+serve([[:space:]]|$)' "$f" 2>/dev/null || continue
    OTHERS+="  the unit ${f##*/} ($f)"$'\n'
  done
  [ -z "$OTHERS" ] || die "a ballot box already runs on this server, outside ballot-box.service:
$OTHERS  This installer takes a box over only from a unit named ballot-box.service (systemctl status <the number above> names its unit). When no vote is running: stop that box, move its unit file to $UNIT, run systemctl daemon-reload, start it (systemctl start ballot-box), then run this again. To install a second box beside it instead, with a folder and a port of its own: --beside-another-box. Nothing was changed"
fi

# ── Node.js: the one named, else the one the box runs with now, else the one on the PATH ──
node_fits() { "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null; }
NODE_BIN=""
if [ -n "$NODEJS" ]; then
  [[ "$NODEJS" = /* ]] && [ -f "$NODEJS" ] && [ -x "$NODEJS" ] || die "--nodejs must be the full path of a node program (for example /opt/node-v24/bin/node), not \"$NODEJS\""
  node_fits "$NODEJS" || die "--nodejs $NODEJS is $("$NODEJS" --version 2>/dev/null || echo "not Node.js"): the box needs 22.18 or later"
  NODE_BIN="$NODEJS"
else
  OLD_NODE=""
  [ "$HAD_UNIT" -eq 0 ] || OLD_NODE="$(printf '%s' "$OLD_EXEC" | sed -e 's/^[-@:+!]*//' -e 's/[[:space:]].*$//')"
  ON_PATH="$(command -v node || true)"
  for candidate in "$OLD_NODE" "$ON_PATH"; do
    [[ "$candidate" = /* ]] && [ -f "$candidate" ] && [ -x "$candidate" ] && node_fits "$candidate" || continue
    case "$candidate $(readlink -f "$candidate")" in */home/*|*/root/*) [ "$candidate" = "$ON_PATH" ] || continue ;; esac # the box cannot see a home folder
    NODE_BIN="$candidate"
    break
  done
  if [ -z "$NODE_BIN" ]; then
    [ -n "$ON_PATH" ] || die "Node.js 22.18 or later is needed (https://nodejs.org, or the NodeSource packages for Debian/Ubuntu). If it is installed outside root's PATH, name it: --nodejs /path/to/bin/node"
    die "Node.js $("$ON_PATH" --version 2>/dev/null) ($ON_PATH) is too old: the box needs 22.18 or later. If a newer one is installed beside it, name it: --nodejs /path/to/bin/node (for example --nodejs /opt/node-v24/bin/node)"
  fi
fi
case "$NODE_BIN $(readlink -f "$NODE_BIN")" in
  */home/*|*/root/*) die "Node.js is in a home folder ($(readlink -f "$NODE_BIN")): the box runs without access to those. Install it for the whole system (https://nodejs.org, or the NodeSource packages)" ;;
esac
# The npm beside that Node.js, where the PATH does not name its folder.
case ":$PATH:" in *":$(dirname "$NODE_BIN"):"*) ;; *) PATH="$PATH:$(dirname "$NODE_BIN")" ;; esac
command -v npm >/dev/null || die "npm is needed (it comes with Node.js)"
case "$DIR/" in
  /home/*|/root/*|/run/user/*) die "the box's folder $DIR is in a home folder, which the installed box cannot see. Move it (for example to /var/lib/ballot-box). Nothing was changed" ;;
esac

# ── Who signs, and how many ──
SETTINGS=/etc/gloki-box/updates.json
KEPT_SIGNERS=/etc/gloki-box/allowed_signers
[ "$SIGNERS_GIVEN" -eq 1 ] || [ ! -f "$KEPT_SIGNERS" ] || SIGNERS="$KEPT_SIGNERS"
if [ "$SIGNERS_GIVEN" -eq 1 ] || [ "$UPDATES" -eq 1 ]; then
  [ -f "$SIGNERS" ] || die "no signers file at $SIGNERS (--signers <file>)"
fi
NEW_SETTINGS=""
if [ "$UPDATES" -eq 1 ]; then
  # The settings as they will stand: what is on the server, changed by what the command line names. Held to the
  # updater's own rules now, before anything is touched.
  NEW_SETTINGS="$("$NODE_BIN" -e '
    const fs = require("node:fs");
    const [file, signers, boxJson, partnerArg, first, neededArg, one, dir, user, port, second] = process.argv.slice(1);
    const stop = (why) => { console.error(`install: ${why}`); process.exit(1); };
    let s = null;
    if (fs.existsSync(file)) {
      try { s = JSON.parse(fs.readFileSync(file, "utf8")); } catch { stop(`${file} is not valid JSON: repair or delete it`); }
      if (!s || typeof s !== "object") stop(`${file} holds no settings: repair or delete it`);
    }
    let partner = partnerArg;
    if (!s) {
      if (!partner) {
        // The box may know its partner already.
        try { partner = String(JSON.parse(fs.readFileSync(boxJson, "utf8")).peers?.[0] ?? "").replace(/\/+$/, ""); } catch { /* a new box */ }
        if (partner) console.error(`the box passes ballots on to ${partner}: updates go one box at a time with that partner`);
      }
      s = {
        releases: "https://api.github.com/repos/young-world-federalists/gloki-engage/releases?per_page=30",
        signers: "/etc/gloki-box/allowed_signers", needed: 2,
        wait_hours: 48, partner, after_partner_hours: partner ? 24 : 0, partner_wait_days: 7, vote_wait_days: 14,
        box_dir: dir, box_user: user, health: `http://127.0.0.1:${port}/health`,
      };
    } else if (partner) {
      if (!s.partner) s.after_partner_hours = 24;
      s.partner = partner;
    }
    if (first === "1") s.after_partner_hours = 0;
    if (second === "1" && !(s.after_partner_hours > 0)) s.after_partner_hours = 24;
    if (neededArg) s.needed = Number(neededArg);
    if (one === "1" && s.needed === 1) s.allow_one_signature = true;
    if (s.needed !== 1) delete s.allow_one_signature;
    if (!Number.isSafeInteger(s.needed) || s.needed < (s.allow_one_signature === true ? 1 : 2)) stop(`"needed" in ${file} is ${JSON.stringify(s.needed)}: say how many signatures a release needs with --needed <2 or more>`);
    const keys = new Map();
    for (const line of fs.readFileSync(signers, "utf8").split("\n")) {
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const name = line.trim().split(/\s+/)[0];
      const key = /(?:^|\s)(?:sk-)?(?:ssh|ecdsa)-\S+\s+(AAAA[A-Za-z0-9+\/=]+)/.exec(line)?.[1];
      if (!key) stop(`${signers}: no SSH public key on the line of ${name}`);
      if (!/^[A-Za-z0-9._@-]{1,64}$/.test(name)) stop(`${signers}: "${name}" is not one name (letters, digits and . _ @ - only)`);
      if (keys.has(key)) stop(`${signers}: ${keys.get(key)} and ${name} have the same key; one key is one signer`);
      keys.set(key, name);
    }
    if (keys.size < s.needed) stop(`${signers} lists ${keys.size} signer(s); ${s.needed} are needed to sign a release. Add the signers\u0027 keys, or install with --no-updates`);
    process.stdout.write(JSON.stringify(s, null, 2));
  ' "$SETTINGS" "$SIGNERS" "$DIR/box.json" "$PARTNER" "$FIRST" "$NEEDED" "$ONE_IS_ENOUGH" "$DIR" "$BOX_USER" "$PORT" "$SECOND")" || exit 1
fi

# ── User and folders ──
if ! id "$BOX_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$DIR" --shell /usr/sbin/nologin "$BOX_USER"
fi
# The user's own group, whatever its name: an existing box may run as a user whose group is named otherwise.
BOX_GROUP="$(id -gn "$BOX_USER" 2>/dev/null || true)"
[ -n "$BOX_GROUP" ] || BOX_GROUP="$BOX_USER"
install -d -m 0700 -o "$BOX_USER" -g "$BOX_GROUP" "$DIR"
install -d -m 0755 /opt/gloki-ballot-box /opt/gloki-ballot-box/releases /etc/gloki-box

# ── This release, beside what runs now ──
HOME_DIR=/opt/gloki-ballot-box
TARGET="$HOME_DIR/releases/$VERSION"
READY="$TARGET"
if [ "$HERE" != "$TARGET" ]; then
  READY="$TARGET.part"
  rm -rf "$READY"
  mkdir -p "$READY"
  (cd "$HERE" && tar --exclude=./node_modules -cf - .) | (cd "$READY" && tar -xf - --no-same-owner)
  # npm starts with whatever `node` comes first on the PATH: make that this Node.js, for this one command.
  NODE_FIRST="$(mktemp -d)"
  ln -s "$NODE_BIN" "$NODE_FIRST/node"
  NPM_OK=0
  (cd "$READY" && PATH="$NODE_FIRST:$PATH" npm ci --omit=dev --ignore-scripts --no-audit --no-fund) && NPM_OK=1
  rm -rf "$NODE_FIRST"
  [ "$NPM_OK" -eq 1 ] || false
fi
chmod -R a+rX "$READY"
box_says() { (cd "$READY" && runuser -u "$BOX_USER" -- "$NODE_BIN" "$READY/tools/ballot-box/box.mjs" "$@"); }

# ── May the box be stopped now, and would this release start? ──
if [ -f "$DIR/box.json" ]; then
  say "asking whether this release would start here, and whether a vote is running:"
  box_says check "$DIR" || die "this release would not start here (see above). The box was not touched"
  # Last, so that as little time as possible lies between the answer and the restart.
  BUSY=0
  box_says busy "$DIR" || BUSY=$?
  if [ "$BUSY" -ne 0 ] && [ "$EVEN_DURING_A_VOTE" -eq 0 ]; then
    if [ "$BUSY" -eq 3 ]; then
      die "a vote is running on this box, and installing restarts it. The box was not touched. Run this again when the vote is counted (or with --even-during-a-vote: people who vote in that minute may see an error)"
    fi
    die "could not tell whether a vote is running (see above). The box was not touched. If you know that none is, run this again with --even-during-a-vote"
  fi
fi

# ── The switch, with a way back ──
# 12 s: a box gives its node 10 s before it answers that the node is away (box.mjs, HEALTH_MS).
health() { curl -sS --max-time 12 "http://127.0.0.1:$PORT/health" 2>/dev/null || true; }
fine() { curl -fsS --max-time 12 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; }
# Up: this version answers for itself (not the stand-in of a box that could not start), and started after the restart
# (not a box of the same version that something else on this server still runs on this port).
RESTARTED=0
up() { health | "$NODE_BIN" -e '
  let t = ""; process.stdin.on("data", (d) => { t += d; }).on("end", () => {
    let h = null; try { h = JSON.parse(t); } catch { /* not the box */ }
    process.exit(h?.version === process.argv[1] && h.start !== "failed" && h.started_at >= Number(process.argv[2]) ? 0 : 1);
  });' "$VERSION" "$RESTARTED"; }

WAS_FINE=0 WAS_ACTIVE=0 WAS_ENABLED=0
fine && WAS_FINE=1
systemctl is-active --quiet ballot-box.service && WAS_ACTIVE=1
systemctl is-enabled --quiet ballot-box.service 2>/dev/null && WAS_ENABLED=1
OLD_CURRENT="$(readlink "$HOME_DIR/current" || true)"
UNIT_BACKUP="$UNIT.before-$VERSION.$(date +%Y%m%d%H%M%S)"
HAD_ETC_UNIT=0
[ ! -f "$UNIT" ] || { HAD_ETC_UNIT=1; cp -p "$UNIT" "$UNIT_BACKUP"; }

SWITCHING=0
put_back() {
  local code=$?
  [ "$SWITCHING" -eq 1 ] || exit "$code"
  trap '' HUP INT TERM PIPE
  set +e
  SWITCHING=0
  if [ -d "$TARGET.before" ]; then rm -rf "$TARGET"; mv "$TARGET.before" "$TARGET"; fi
  if [ -n "$OLD_CURRENT" ]; then ln -sfn "$OLD_CURRENT" "$HOME_DIR/current.new" && mv -T "$HOME_DIR/current.new" "$HOME_DIR/current"; else rm -f "$HOME_DIR/current"; fi
  if [ "$HAD_ETC_UNIT" -eq 1 ]; then cp -p "$UNIT_BACKUP" "$UNIT"; else rm -f "$UNIT"; fi # a unit under /lib stays where it is
  systemctl daemon-reload
  [ "$WAS_ENABLED" -eq 1 ] || systemctl disable ballot-box.service >/dev/null 2>&1
  if [ "$WAS_ACTIVE" -eq 1 ]; then systemctl restart ballot-box.service; else systemctl stop ballot-box.service >/dev/null 2>&1; fi
  if [ "$WAS_FINE" -eq 1 ]; then
    END=$((SECONDS + 120)); for _ in $(seq 1 24); do fine && break; [ "$SECONDS" -lt "$END" ] || break; sleep 5; done
    if fine; then say "install: what ran before was put back, and answers ok again" >&2; else say "install: what ran before was put back, but it does not answer ok yet: look at journalctl -u ballot-box" >&2; fi
  else
    say "install: what was there before was put back" >&2
  fi
  exit 1
}
trap put_back EXIT
trap 'exit 1' HUP INT TERM PIPE

rm -rf "$TARGET.before"
SWITCHING=1
if [ "$READY" != "$TARGET" ]; then
  [ ! -d "$TARGET" ] || mv "$TARGET" "$TARGET.before"
  mv "$READY" "$TARGET"
fi
ln -sfn "$TARGET" "$HOME_DIR/current.new"
mv -T "$HOME_DIR/current.new" "$HOME_DIR/current"
fill() { sed -e "s#@NODE@#$NODE_BIN#g" -e "s#@USER@#$BOX_USER#g" -e "s#@GROUP@#$BOX_GROUP#g" -e "s#@DIR@#$DIR#g" -e "s#@PORT@#$PORT#g" "$1"; }
SD="$TARGET/tools/ballot-box/release/systemd"
fill "$SD/ballot-box.service" > "$UNIT"
chmod 0644 "$UNIT"
systemctl daemon-reload
say "installed release $VERSION in $TARGET"

# ── The box itself ──
LEFT=()
NEW_BOX=0
if [ ! -f "$DIR/box.json" ]; then
  NEW_BOX=1
  if [ -z "$NODE_URL" ]; then
    LEFT+=("make the box: sudo -u $BOX_USER $NODE_BIN /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs init $DIR <your node's public https address> $DRAND")
  elif curl -fsS --max-time 5 "$DRAND/chains" >/dev/null 2>&1; then
    runuser -u "$BOX_USER" -- "$NODE_BIN" /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs init "$DIR" "$NODE_URL" "$DRAND"
  else
    LEFT+=("the drand daemon does not answer at $DRAND yet: do the key ceremony with the other stewards (tools/ballot-box/README.md, section 1), then: sudo -u $BOX_USER $NODE_BIN /opt/gloki-ballot-box/current/tools/ballot-box/box.mjs init $DIR $NODE_URL $DRAND")
  fi
  [ -f "$DIR/box.json" ] || LEFT+=("then start it: systemctl enable --now ballot-box")
fi
if [ -f "$DIR/box.json" ]; then
  systemctl enable ballot-box.service >/dev/null
  RESTARTED="$(date +%s)"
  systemctl restart ballot-box.service
  # About two minutes: at most 24 rounds, and no round begun after 120 s (a box that holds each ask 12 s).
  END=$((SECONDS + 120))
  for _ in $(seq 1 24); do
    if up && fine; then break; fi
    [ "$SECONDS" -lt "$END" ] || break
    sleep 5
  done
  health
  say ""
  if ! up; then
    [ "$NEW_BOX" -eq 1 ] || die "the new box does not come up: going back"
    LEFT+=("the box does not answer yet: journalctl -u ballot-box -n 50 says why")
  elif ! fine; then
    [ "$WAS_FINE" -eq 0 ] || die "the box answered ok before, and with this release it does not: going back"
    LEFT+=("the box runs but says it is not ok: see its /health above")
  fi
  SWITCHING=0
  box_says() { runuser -u "$BOX_USER" -- "$NODE_BIN" "$TARGET/tools/ballot-box/box.mjs" "$@"; }
  box_says check "$DIR" || LEFT+=("box.mjs check found trouble: see above")
  grep -q '"organizers": \[\]' "$DIR/box.json" && LEFT+=("say whose votes the box carries: box.mjs allow $DIR <organizer agent> <their node>")
  grep -q '"peers": \[\]' "$DIR/box.json" && [ -n "$PARTNER" ] && LEFT+=("tell the box its partner: box.mjs peer $DIR $PARTNER")
fi
SWITCHING=0
trap - EXIT HUP INT TERM PIPE
rm -rf "$TARGET.before"
if compgen -G "$UNIT.d/*.conf" >/dev/null; then
  LEFT+=("ballot-box.service has drop-ins of its own ($UNIT.d), which still apply to the new unit: look at systemctl cat ballot-box")
fi
# A keeper who goes back to an older release by hand: the updater would bring the newer one in again.
OLD_VERSION=""
[ -z "$OLD_CURRENT" ] || [ ! -f "$OLD_CURRENT/tools/ballot-box/VERSION" ] || OLD_VERSION="$(tr -d '[:space:]' < "$OLD_CURRENT/tools/ballot-box/VERSION")"
if [ "$UPDATES" -eq 1 ] && [ -n "$OLD_VERSION" ] && [ ! -e /etc/gloki-box/PAUSE ] && "$NODE_BIN" -e '
  const n = (v) => /^[0-9]+\.[0-9]+\.[0-9]+$/.test(v) ? v.split(".").map(Number) : null;
  const [a, b] = [n(process.argv[1]), n(process.argv[2])];
  process.exit(a && b && (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0 ? 0 : 1);' "$OLD_VERSION" "$VERSION"; then
  LEFT+=("this box ran release $OLD_VERSION before, which is newer than $VERSION: its updater installs a newer signed release again by itself. To stay on $VERSION: touch /etc/gloki-box/PAUSE")
fi

# ── Settings for the updater ──
if [ "$SIGNERS" = "$KEPT_SIGNERS" ]; then
  say "kept $KEPT_SIGNERS as it is"
elif [ "$SIGNERS_GIVEN" -eq 1 ] || [ "$UPDATES" -eq 1 ]; then
  install -m 0644 "$SIGNERS" "$KEPT_SIGNERS"
fi
if [ -n "$NEW_SETTINGS" ]; then
  printf '%s\n' "$NEW_SETTINGS" > "$SETTINGS.new"
  chmod 0644 "$SETTINGS.new"
  mv "$SETTINGS.new" "$SETTINGS"
fi

# ── systemd: the updater, and what the box needs around it ──
fill "$SD/gloki-box-update.service" > /etc/systemd/system/gloki-box-update.service
install -m 0644 "$SD/gloki-box-update.timer" /etc/systemd/system/gloki-box-update.timer
for svc in drand caddy nginx ibc; do
  [ "$svc" = ibc ] && [ "$NODE_SERVICE" -eq 0 ] && continue
  if systemctl cat "$svc.service" >/dev/null 2>&1; then
    if [ "$(systemctl show -p Type --value "$svc.service" 2>/dev/null || true)" = oneshot ]; then
      # systemd refuses to start a one-shot unit with Restart=always.
      LEFT+=("$svc runs as a one-shot unit, which systemd cannot keep restarting: make sure that what it starts comes back by itself")
      continue
    fi
    install -d "/etc/systemd/system/$svc.service.d"
    install -m 0644 "$SD/restart-always.conf" "/etc/systemd/system/$svc.service.d/restart-always.conf"
    say "$svc: restarts after any failure, and never gives up"
  elif [ "$svc" = drand ] || [ "$svc" = ibc ]; then
    LEFT+=("no $svc.service on this server: if your $([ "$svc" = drand ] && echo "drand daemon" || echo "ibc node") runs here under another name, make sure that it restarts by itself after a failure (Restart=always in its unit)")
  fi
done
systemctl daemon-reload

if [ "$UPDATES" -eq 1 ]; then
  systemctl enable --now gloki-box-update.timer >/dev/null
  in_force() { "$NODE_BIN" -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))[process.argv[2]] ?? ""' "$SETTINGS" "$1"; }
  say "updates: on (signed by $(in_force needed) of the signers in $KEPT_SIGNERS, $(in_force wait_hours) hours after release, never during a vote; pause: touch /etc/gloki-box/PAUSE)"
  if [ -z "$(in_force partner)" ]; then
    say "partner: none. If this box is one of a pair, run this again with --partner <the other box>, or both may update at once"
  elif [ "$(in_force after_partner_hours)" = 0 ]; then
    say "partner: $(in_force partner), which follows a day after this box"
  else
    say "partner: $(in_force partner) goes first, this box $(in_force after_partner_hours) hours later. The other box must be the one installed with --first"
  fi
else
  systemctl disable --now gloki-box-update.timer >/dev/null 2>&1 || true
  rm -f "$DIR/update.json" # what an updater said before: it would look like one that has stopped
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
