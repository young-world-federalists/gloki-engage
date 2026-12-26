# Push notifications

Not audited. Offered only by a build that names a notification server (the relay), never by the
pilot or the beta, and never in demo mode.

## How it works

- There is one mailbox for each **members-only** community. Its address and keys come from the
  community's reader pass (`services/push/seal.ts`, HKDF); the pass is never sent.
- A device that turns notifications on leaves its push subscription in the mailbox of each of the
  person's members-only communities (`services/push/device.ts`), for 60 days, renewed when the app
  is opened a week or more later. Turning off, or signing out, deletes it.
- When a member acts, their app gives the relay one sealed message for the mailbox
  (`onWrite.ts`, `send.ts`), whether or not their own switch is on. The relay passes it to every
  other device there (`tools/push-relay`, which does the Web Push encryption itself).
- No free text travels: a code, the issue's address and times. `public/push-sw.js` shows words the
  app left on the device (`words.ts`), and names only if "Show names" is on.
- Screens: `components/push/` (the page `/identity/notifications`, the ask card on the issue page,
  the invisible keeper).
- Open communities, pilot rounds and demo mode send and offer nothing. Seconding, backing,
  approving and voting never send.

## Who can see what

| Who | Can see |
|---|---|
| Relay | Which devices share a mailbox, their push addresses, network addresses, when messages go out, which registered device sent one, scheduled times (a vote's closing), and so often what kind of act it was. Not the message. |
| Apple, Google, Mozilla, Microsoft | That this device got something from Gloki, and when. |
| Anyone at the device's screen | The notice. With "Show names" on, the community and the issue. |

## Limits

- A member, anyone let in once, and whoever runs a member's node can derive the keys, so they can
  read the messages and send their own. The sealing protects against the relay and outsiders.
- The community's pass never changes: someone who leaves can still derive the keys.
- Whoever runs the relay could send a notice in their own words, or drop, delay or repeat one.
- A notice can be lost: it is not a record of anything.
- On an iPhone notifications work only from the home screen icon.
- Relay caps (registrations, sends a day, notices a device): `tools/push-relay/README.md`.

## Messages

| Code | When | Neutral notice |
|---|---|---|
| 1 | An issue is raised | A new issue was raised |
| 2 | A solution is added, where it needs a backer | A solution needs a backer |
| 3 | Voting opens | Voting has opened |
| 4 | 24 hours before the close, if the vote was at least 36 hours long | Voting closes tomorrow |
| 5 | At the close | Voting has closed |

A notice the worker cannot open, or that is over 48 hours old says
"Something may be waiting for you." No notice says "result", "decided" or "mandate".

A message that comes twice shows the same notice in the same place. The issue's secret vote is
announced when its ballot is linked, not at the move to Vote: until then nobody can cast.

## Adding a message

Codes are **append only**: never reuse or renumber one, because devices keep old words and old
workers. Add the code in `send.ts` (`CODE` and the rule), let it through `unseal` in `seal.ts`
and in `public/push-sw.js`, add its words in `words.ts` with French and Swahili
(`i18n/council/fr-j.ts`, `sw-j.ts`), and a line in the table above and on the settings page.
An act that is a vote must never send.

## Switching it on

1. Run the relay on a server of its own, not one with a node or a ballot box
   (`tools/push-relay/README.md`).
2. Build the app with `VITE_PUSH_RELAY` (its address) and `VITE_PUSH_RELAY_KEY` (its public key),
   and hand both to the publish workflow. Without both the build has no notifications.

## Tests

`npm run test:push`; the words: `npm run check:council-i18n`. Real delivery to phones has to be
tried on devices.
