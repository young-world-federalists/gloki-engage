#!/bin/bash
# Checks from inside the relay's own cgroup and folders that its neighbours are out of reach and the push
# services are not. Each target is tried without the wall first, so "blocked" is never "nothing there". Run as root.
set -u
UNIT=gloki-push-relay
CG=/sys/fs/cgroup$(systemctl show $UNIT -p ControlGroup --value)
PID=$(systemctl show $UNIT -p MainPID --value)
[ -d "$CG" ] && [ "$CG" != /sys/fs/cgroup ] && [ "$PID" -gt 0 ] || { echo "the relay is not running"; exit 1; }
BAD=0
open_from_here() { timeout 5 bash -c "exec 3<>/dev/tcp/$1/$2" 2>/dev/null; }
open_from_relay() { ( echo $BASHPID > "$CG/cgroup.procs" && exec timeout 5 bash -c "exec 3<>/dev/tcp/$1/$2" 2>/dev/null ); }
closed() {
  if ! open_from_here "$2" "$3"; then echo "NOT TESTED  $1 ($2 $3): nothing answers without the wall either"; BAD=1; return; fi
  if open_from_relay "$2" "$3"; then echo "FAIL  $1 ($2 $3) is open to the relay"; BAD=1; else echo "ok    $1 ($2 $3) is blocked"; fi
}
reach() { if open_from_relay "$1" 443; then echo "ok    $1 can be reached"; else echo "FAIL  $1 cannot be reached"; BAD=1; fi; }
V4=$(hostname -I | tr ' ' '\n' | grep -m1 -E '^[0-9.]+$')
V6=$(hostname -I | tr ' ' '\n' | grep -m1 -E '^[23][0-9a-f]*:')
closed node 127.0.0.1 2611
closed "ballot box" 127.0.0.1 8090
closed drand 127.0.0.1 4444
closed "drand public" 127.0.0.1 8081
closed "drand control" 127.0.0.1 8888
closed "caddy admin" 127.0.0.1 2019
closed "https, public address" "$V4" 443
closed "ssh, public address" "$V4" 22
[ -z "$V6" ] || closed "https, IPv6 address" "$V6" 443
reach web.push.apple.com
reach fcm.googleapis.com
reach updates.push.services.mozilla.com
for d in /var/lib/ibc /var/lib/ballot-box /var/lib/drand /opt/gloki-engage /root; do
  here=$(ls -A "$d" 2>/dev/null | wc -l)
  if ! list=$(nsenter -t "$PID" -m -- ls -A "$d" 2>&1); then echo "FAIL  could not look at $d from the relay: $list"; BAD=1; continue; fi
  there=$(printf '%s' "$list" | wc -c)
  if [ "$here" = 0 ]; then echo "NOT TESTED  $d is empty or missing"; BAD=1; elif [ "$there" = 0 ]; then echo "ok    $d is hidden"; else echo "FAIL  $d can be seen"; BAD=1; fi
done
# Where the neighbours really work, whatever the names above say. Asked as the relay's own user.
for u in ibc ballot-box drand; do
  p=$(systemctl show "$u" -p MainPID --value); w=$(readlink "/proc/$p/cwd"); h=$(getent passwd "$(systemctl show "$u" -p User --value)" | cut -d: -f6)
  for x in $(printf '%s\n' "$w" "$h" | sort -u); do
    [ "$x" != / ] || continue
    if nsenter -t "$PID" -m -- runuser -u push-relay -- ls -A "$x" 2>/dev/null | grep -q .; then echo "FAIL  $u uses $x, and the relay can list it"; BAD=1; else echo "ok    $x ($u) cannot be listed by the relay"; fi
  done
done
# 127.0.0.53, the name lookup's address, is open to the relay, and what listens on every address answers there too.
for p in $(ss -Hltnu | awk '{print $5}' | grep -E '^(0\.0\.0\.0|\*|\[::\]):' | sed 's/.*://' | sort -un); do
  case $p in 22 | 80 | 443 | 4321) echo "known  port $p listens on every address; it is public anyway" ;; *) echo "FAIL  port $p listens on every address, so the relay can reach it"; BAD=1 ;; esac
done
[ $BAD = 0 ] && echo "THE WALL STANDS" || { echo "SOMETHING IS WRONG, see above"; exit 1; }
