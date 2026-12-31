# Push relay

Not audited. Written and tested on one machine; the install steps below have not
been run on a server yet.

## What it is

Phones and browsers only accept a notification that comes through their maker's
push service (Apple, Google, Mozilla, Microsoft), and only from a sender who
holds the device's push subscription. The relay is that sender.

A device that turns notifications on leaves its subscription with the relay, in
a mailbox for each of its members-only communities. When a member does something
the others should hear about, their app gives the relay one sealed message for
the mailbox. The relay passes it on to every device there. It can also hold a
message until a set time, such as the reminder before a vote closes.

It is one Node program with no packages to install.

## What whoever runs it can see

The relay **cannot read** the messages. The keys come from the community's
reader pass, which is never sent to it. From what it holds, it does not know the
names of communities or issues, or who anyone is.

It **can see**:

- mailboxes, as random-looking ids, and how many devices each one has;
- each device's push subscription: which push service it uses, and an address
  that stays the same, so one device in two mailboxes can be seen to be the same;
- the network address of whoever registers or sends, at the moment they do it;
- when messages are sent, to which mailbox, and which registration the sender
  left out as their own;
- the times of scheduled messages, which include when votes close.

The push services see less: that a device got something from this relay, and when.
Each message carries a `Topic`, so that a later one takes the place of an earlier
one. The relay makes it for each device with a secret of that device, so push
services cannot tell from it which devices share a mailbox. They can still
compare times: the devices of one mailbox get a message at about the same moment.

The program writes none of the network addresses or send times down, but whoever
runs the machine could change the program so that it does.

It **could** also:

- **send a notice in its own words** to any registered device, because it holds
  the subscriptions and does the final encryption;
- drop messages, delay them, or send an old one again.

Members, anyone who was let into the community once, and whoever runs a
member's node can derive the keys. The sealing does not protect against them.

**A machine that runs no ibc node and no ballot box is the better place.** Seeing
when a device acts, next to what arrives on a node or a box at the same time,
gives whoever runs the machine more to tie a person to an action or to a
ballot with. Gloki's own relay is to run next to both, by choice, and the app
says so where people turn notifications on (`docs/PUSH.md`, "Where the relay
runs"). If yours does too, follow "Next to a node or a ballot box" below.

## Limits it keeps

A registration lasts 60 days unless renewed. One mailbox holds 400 devices and
sends 12 messages a day, and 12 scheduled ones. One device gets 8 notices a day over all its mailboxes,
2 of them kept for scheduled ones. A mailbox holds 40 scheduled messages, at most
35 days ahead; one for later is not kept, and removes the one it was to replace. One network address may make 60 requests a minute,
and add 200 registrations and 100 scheduled messages a day. Over all
mailboxes there is room for 5000 registrations and 2500 scheduled messages; the log
says when it is full. An IPv6 network (its first 56 bits) counts as one address.
The daily counts (of addresses, only a scrambled form) are kept in memory and start again when the relay restarts.

## Install on a small Ubuntu server

You need a server, a DNS name that points at it (here
`push.example.org`; an A record alone, because IPv6 addresses are cheap to have many of), Node 22 or newer in `/usr/bin/node`
(an older one there: see the override further down), and Caddy.

1. Make a user and the folders, and copy this folder to the server:

       sudo useradd --system --home-dir /var/lib/push-relay --shell /usr/sbin/nologin push-relay
       sudo install -d -o push-relay -g push-relay -m 700 /var/lib/push-relay
       sudo install -d -m 755 /opt/push-relay
       sudo install -m 644 relay.mjs delivery.mjs store.mjs webpush.mjs /opt/push-relay/

2. Make the key and the settings. This prints the public key; note it down.

       sudo -u push-relay node /opt/push-relay/relay.mjs init /var/lib/push-relay

3. Edit `/var/lib/push-relay/relay.json`:

       {
         "port": 8095,
         "origins": ["https://app.example.org"],
         "subject": "https://app.example.org",
         "testHosts": []
       }

   `origins` lists the addresses the app is served from, without a path.
   `subject` tells a push service how to reach whoever runs the relay: an https
   page, or a `mailto:` address of a role, not of a person. Leave `testHosts`
   empty. Then check:

       sudo -u push-relay node /opt/push-relay/relay.mjs check /var/lib/push-relay

4. Start it (the unit file is next to this README):

       sudo cp gloki-push-relay.service /etc/systemd/system/
       sudo systemctl daemon-reload
       sudo systemctl enable --now gloki-push-relay

5. Put Caddy in front, in `/etc/caddy/Caddyfile`. No access log, and no error
   log of single requests: a proxy log of addresses and times would undo the
   care the relay takes.

       {
           log default {
               exclude http.log.access http.log.error http.handlers.reverse_proxy
           }
       }

       push.example.org {
           reverse_proxy 127.0.0.1:8095
       }

   Then `sudo systemctl reload caddy`. Do not add a `log` line to the site, and
   do not put another proxy or a CDN in front: the relay takes the sender's
   address from what Caddy adds, and another company would see every request.

6. Check it: `curl https://push.example.org/health` answers
   `{"ok":true,"version":"1", ...}`. `ok` is false when the state file cannot be
   written, or when the push services refuse the relay's key.

## Next to a node or a ballot box

Do this only when no secret vote is open on that machine, and keep a copy of the
Caddyfile first. Bring the files in a folder of their own: never pull or change the
checkout the ballot box runs from, or it starts other code at its next restart.
Follow the steps above with these changes:

- **In step 3**, leave `port` out and add a socket file:

      "socket": "/run/gloki-push-relay/relay.sock",

- **In step 4**, before the relay starts, add the two files that shut it off from
  its neighbours. The second lists the machine's own public addresses, because a
  program can reach a port on its own machine through those too:

      sudo install -d /etc/systemd/system/gloki-push-relay.service.d
      sudo cp shared-machine.conf /etc/systemd/system/gloki-push-relay.service.d/
      printf '[Service]\nIPAddressDeny=%s\n' "$(hostname -I | xargs)" | \
        sudo tee /etc/systemd/system/gloki-push-relay.service.d/own-addresses.conf

  If `/usr/bin/node` is older than 22 and a newer one stands elsewhere, such as the
  ballot box's in `/opt`, use that one in every step, and add to `own-addresses.conf`:

      ExecStart=
      ExecStart=/opt/node-v24/bin/node --max-old-space-size=128 --max-semi-space-size=2 /opt/push-relay/relay.mjs serve /var/lib/push-relay

  Look at the folders named under `InaccessiblePaths` in `shared-machine.conf`
  and add any other that the node, the box or drand uses. If the machine asks a
  name server other than 127.0.0.53 (`cat /etc/resolv.conf`) and it is on a
  denied address, add it to `IPAddressAllow`.

`node1/` holds these steps as scripts for the machine that runs node1 and box1: install, Caddy
(once the name points there), and a check that the walls hold.

- **In step 5**, do not replace the Caddyfile: it serves the node and the box.
  Leave the other sites' logs as they are too. With no other `log` line in the
  file, the site's own log is called `log0`, so this throws away the push site's
  lines alone (`caddy adapt` shows the names):

      {
          log default {
              exclude http.log.error.log0
          }
      }

      push.example.org {
          log {
              output discard
          }
          reverse_proxy unix//run/gloki-push-relay/relay.sock
      }

  Run `sudo caddy validate --config /etc/caddy/Caddyfile` before the reload.
  Reload, never restart: a restart drops the node's open connections.

- **After step 6**, check that the wall stands. Each of these has to fail, with
  the port of the node, then of the box:

      sudo systemd-run --pipe --wait -p IPAddressDeny="localhost $(hostname -I | xargs)" \
        -p IPAddressAllow=127.0.0.53 curl -m 5 http://127.0.0.1:<port>/

  and open the box's own `/health` page: it has to say `"ok": true` as before.

## Settings for the app build

    VITE_PUSH_RELAY=https://push.example.org
    VITE_PUSH_RELAY_KEY=<the public key from init or check>

A build without both has no notifications at all. The publish workflow has to
hand both to the build.

## Back up the key

Keep a copy of `/var/lib/push-relay/vapid.key` somewhere safe and offline. Every
registration is tied to it. If it is lost, everyone has to turn notifications on
again, and the app has to be built with the new public key.

`state.json` needs no backup: it holds registrations, which devices renew, and
messages still waiting.

## Updating and stopping

Update: copy the new `.mjs` files to `/opt/push-relay/` and
`sudo systemctl restart gloki-push-relay`. A scheduled message that came due
while the relay was down goes out at the start if it is less than 2 hours late.

Stop: `sudo systemctl disable --now gloki-push-relay`. The app keeps working;
nothing is sent. To end it for good, take the two settings out of the app build,
then delete `/var/lib/push-relay`, which removes every registration.

## Tests

`npm run test:push`, from the root of the repository.
