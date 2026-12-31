#!/bin/bash
# Puts the relay behind Caddy. Run as root, once push.globaldemocracyinitiative.org points at this server.
set -euo pipefail
F=/etc/caddy/Caddyfile
NAME=push.globaldemocracyinitiative.org
grep -q "$NAME" $F && { echo "already there; stopping"; exit 1; }
head -c1 <(grep -v '^\s*#' $F | grep -v '^\s*$') | grep -q '{' && { echo "a global block exists; stopping"; exit 1; }
getent ahostsv4 $NAME | grep -q "^$(hostname -I | tr ' ' '\n' | grep -m1 -E '^[0-9.]+$') " || { echo "$NAME does not point here yet; stopping"; exit 1; }
grep -qE '^\s*log\b' $F && { echo "a site has its own log line; stopping, the numbering below would be off"; exit 1; }
code() { curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || true; }
OTHERS=(https://box1.globaldemocracyinitiative.org/health "https://node1.globaldemocracyinitiative.org/ibc/app?action=node_info")
for u in "${OTHERS[@]}"; do [ "$(code "$u")" = 200 ] || { echo "NOT 200 before any change: $u; stopping"; exit 1; }; done
systemctl is-active --quiet gloki-push-relay || { echo "the relay is not running; stopping"; exit 1; }
cp -a $F "$F.before-push"
NEW=$(mktemp)
{ cat <<'C'
# log0 is the push site's log (the only site with a log line). It is thrown away, its errors too: they would
# write down visitors' addresses. The other sites log as before.
{
	log default {
		exclude http.log.error.log0
	}
}
C
cat "$F.before-push"
cat <<C

# Push relay (gloki-engage tools/push-relay)
$NAME {
	log {
		output discard
	}
	reverse_proxy unix//run/gloki-push-relay/relay.sock
}
C
} > "$NEW"
caddy adapt --config "$NEW" --adapter caddyfile 2>/dev/null | python3 -I -c '
import json, sys
c = json.load(sys.stdin)
names = {}
for s in c["apps"]["http"]["servers"].values(): names.update((s.get("logs") or {}).get("logger_names") or {})
assert names == {sys.argv[1]: "log0"}, names
assert set(c["logging"]["logs"]["default"]["exclude"]) == {"http.log.error.log0", "http.log.access.log0"}
print("only the push site has its log switched off")' $NAME
caddy validate --config "$NEW" --adapter caddyfile 2>&1 | tail -1
back() { cat "$F.before-push" > $F; systemctl reload caddy || true; echo "FAILED: the old Caddyfile is back"; exit 1; }
trap back INT TERM HUP
cat "$NEW" > $F || back
rm "$NEW"
systemctl reload caddy || back
trap - INT TERM HUP
ask() { curl -sS --max-time 15 -w '\nHTTP %{http_code}\n' "$1" 2>&1 | tail -c 700 || true; }
for u in "${OTHERS[@]}"; do echo "== $u"; ask "$u"; done
# The first certificate can take a while.
for i in $(seq 1 12); do curl -fsS --max-time 10 -o /dev/null https://$NAME/health 2>/dev/null && break; sleep 8; done
for u in health v1/info; do echo "== https://$NAME/$u"; ask "https://$NAME/$u"; done
BAD=0
for u in "${OTHERS[@]}" https://$NAME/health; do
  [ "$(code "$u")" = 200 ] || { echo "NOT 200: $u"; BAD=1; }
done
for u in ibc ballot-box drand caddy gloki-push-relay; do a=$(systemctl is-active "$u" || true); echo "$u $a"; [ "$a" = active ] || BAD=1; done
[ $BAD = 0 ] && echo "ALL WELL" || { echo "SOMETHING IS WRONG; to undo: cat $F.before-push > $F && systemctl reload caddy"; exit 1; }
