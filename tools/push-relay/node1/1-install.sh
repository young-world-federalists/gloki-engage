#!/bin/bash
# Installs the push relay on node1, next to ibc, the ballot box and drand. Run as root.
# Touches nothing of theirs. Caddy comes later, in 2-caddy.sh. Usage: 1-install.sh <folder with the relay's files>
set -euo pipefail
umask 022
SRC=$(realpath "$1")
NODE=/opt/node-v24/bin/node
UNIT=gloki-push-relay
DIR=/var/lib/push-relay
RUN=(runuser -u push-relay -- "$NODE" /opt/push-relay/relay.mjs)

[ "$(id -u)" = 0 ]
"$NODE" -v
for u in ibc ballot-box drand caddy; do systemctl is-active --quiet "$u" || { echo "$u is not running; stopping here"; exit 1; }; done
[ ! -e /etc/systemd/system/$UNIT.service ] || { echo "already installed; stopping here"; exit 1; }

id push-relay >/dev/null 2>&1 || useradd --system --user-group --home-dir "$DIR" --shell /usr/sbin/nologin push-relay
install -d -o push-relay -g push-relay -m 700 "$DIR"
install -d -m 755 /opt/push-relay
for f in relay delivery store webpush; do install -m 644 "$SRC/$f.mjs" /opt/push-relay/; done

cd /
[ -e "$DIR/vapid.key" ] || "${RUN[@]}" init "$DIR" >/dev/null
cat > "$DIR/relay.json" <<'J'
{
  "socket": "/run/gloki-push-relay/relay.sock",
  "origins": ["https://young-world-federalists.github.io", "https://app.globaldemocracyinitiative.org"],
  "subject": "https://globaldemocracyinitiative.org",
  "testHosts": []
}
J
chown push-relay:push-relay "$DIR/relay.json"
"${RUN[@]}" check "$DIR"

undo() {
  systemctl disable --now $UNIT 2>/dev/null || true
  rm -rf /etc/systemd/system/$UNIT.service /etc/systemd/system/$UNIT.service.d
  systemctl daemon-reload
  echo "FAILED: the unit is removed again; the key in $DIR stays"
}
trap undo ERR
install -m 644 "$SRC/gloki-push-relay.service" /etc/systemd/system/$UNIT.service
install -d -m 755 /etc/systemd/system/$UNIT.service.d
install -m 644 "$SRC/shared-machine.conf" /etc/systemd/system/$UNIT.service.d/
cat > /etc/systemd/system/$UNIT.service.d/own-addresses.conf <<C
[Service]
IPAddressDeny=$(hostname -I | xargs)
ExecStart=
ExecStart=$NODE --max-old-space-size=128 --max-semi-space-size=2 /opt/push-relay/relay.mjs serve $DIR
C
systemd-analyze verify /etc/systemd/system/$UNIT.service
systemctl daemon-reload
systemctl enable --now $UNIT
sleep 3
systemctl is-active $UNIT
curl -fsS --max-time 5 --unix-socket /run/gloki-push-relay/relay.sock http://relay/health; echo
runuser -u caddy -- test -w /run/gloki-push-relay/relay.sock
echo "caddy can reach the socket"
trap - ERR
systemctl show $UNIT -p IPAddressDeny -p IPAddressAllow -p MemoryMax -p MemoryCurrent -p NRestarts
journalctl -u $UNIT -b --no-pager | tail -10
for u in ibc ballot-box drand caddy; do a=$(systemctl is-active "$u" || true); echo "$u $a since $(systemctl show "$u" -p ActiveEnterTimestamp --value)"; [ "$a" = active ]; done
