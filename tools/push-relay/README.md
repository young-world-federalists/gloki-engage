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

The program writes none of the network addresses or send times down, but whoever
runs the machine could change the program so that it does.

It **could** also:

- **send a notice in its own words** to any registered device, because it holds
  the subscriptions and does the final encryption;
- drop messages, delay them, or send an old one again.

Members, anyone who was let into the community once, and whoever runs a
member's node can derive the keys. The sealing does not protect against them.

**Do not run it on a machine that runs an ibc node or a ballot box.** Seeing
when a device acts, next to what arrives on a node or a box at the same time,
could tie a person to an action or to a ballot.

## Limits it keeps

A registration lasts 60 days unless renewed. One mailbox holds 400 devices and
sends 12 messages a day, and 12 scheduled ones. One device gets 8 notices a day over all its mailboxes,
2 of them kept for scheduled ones. A mailbox holds 40 scheduled messages, at most
35 days ahead. One network address may make 60 requests a minute,
and add 200 registrations and 100 scheduled messages a day. Over all
mailboxes there is room for 50000 registrations and 20000 scheduled messages.
The daily counts (of addresses, only a scrambled form) are kept in memory and start again when the relay restarts.

## Install on a small Ubuntu server

You need a server of its own, a DNS name that points at it (here
`push.example.org`), Node 22 in `/usr/bin/node`, and Caddy.

1. Make a user and the folders, and copy this folder to the server:

       sudo useradd --system --home-dir /var/lib/push-relay --shell /usr/sbin/nologin push-relay
       sudo install -d -o push-relay -g push-relay -m 700 /var/lib/push-relay
       sudo install -d /opt/push-relay
       sudo cp *.mjs /opt/push-relay/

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
