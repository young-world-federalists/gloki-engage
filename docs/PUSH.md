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
| Whoever runs the relay's machine | Which devices share a mailbox, their push addresses, network addresses, when messages go out, which registered device sent one, scheduled times (a vote's closing), and so often what kind of act it was. Not the message. |
| Apple, Google, Mozilla, Microsoft | That this device got something from Gloki, and when, and whether it takes the place of an earlier one (the `Topic`, which is the device's own: nothing in it is the same for two devices). By comparing times they can still guess which devices share a community, since its devices get a message at about the same moment. |
| Anyone at the device's screen | The notice. With "Show names" on, the community and the issue. |

## Limits

- A member, anyone let in once, and whoever runs a member's node can derive the keys, so they can
  read the messages and send their own. The sealing protects against the relay and outsiders.
- The community's pass never changes: someone who leaves can still derive the keys.
- Whoever runs the relay could send a notice in their own words, or drop, delay or repeat one.
- A notice can be lost: it is not a record of anything. The app asks the relay again for a minute or so when it
  does not answer or is busy, and at the next act on the same vote while the page stays open; after that nobody is told.
- The relay keeps nothing for more than 35 days ahead. A vote that closes later than that gets no "Voting has closed",
  and past 36 days no "closes tomorrow" either; moving a close that far takes the notices of the old time back.
- On an iPhone notifications work only from the home screen icon.

## Where the relay runs

On node1, next to a node and a ballot box (Eston, 26 Dec 2026: no second server is paid for, and the
opt-in says what that costs). A machine of its own would be better, for this reason:

- node1 already sees the network addresses of the people who use it, and when a device hands a
  ballot to its box. With the relay it also sees which addresses belong to registered devices, and
  when each registers, renews or sends. A device's push address stays the same, so visits months
  apart can be tied together. That gives more to compare with the moment a ballot arrives.
- It opens no ballot, and matching a ballot to an address still takes both boxes, except in the last
  ten minutes of a vote (`services/ballot/README.md`). It matters most in a small community and then.
- What the app does about it: nothing is sent or asked because someone voted. A registration is not
  made or renewed by itself while an issue or a pilot round is on the screen, nor for a while after
  (`nearAnIssue` in `device.ts`): a random time between 10 and 40 minutes, counted from leaving the
  last such page, and from the start again if another is opened meanwhile. Then a renewal that was
  held up is done if the device's push address has changed, a community is not registered yet, or the
  renewal had begun; one that is only a week old waits for another visit. This is the same whether or
  not there is a vote or the person voted. If the app is closed first, the next opening on another
  page does it 5 to 40 seconds after opening, as any renewal: a page reloaded just after an issue
  counts as an opening. Two exceptions: with 14 days or less left a registration is renewed on
  any page, and a person who taps Turn on is registered then. The ask card is not offered at the
  Vote step.
- What the setup does (`tools/push-relay/shared-machine.conf`): a relay that is broken into cannot
  reach the node, the box or drand on that machine, nor take its memory. It hides nothing from
  whoever runs the machine.

Three sentences in the app are true only while it runs there: `council.j.tradeoff`,
`council.j.ask.tradeoff` and `council.j.keeps.machine`. **Take them out if the relay moves, and put
them back if it returns.**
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
announced when its ballot is linked, not at the move to Vote: until then nobody can cast. Where two
boxes seal ballots, the organizer's page also waits until both boxes read the vote (`boxesCarry` in
`services/push/send.ts`, about three minutes), since a ballot waits for both. After that it goes out anyway.

The organizer need not keep the page open for that. As soon as the ballot is linked the relay holds both
reminders, and "Voting has opened" for four minutes later (`sayOnceCarried`). When the boxes agree the page sends
it at once and takes the held one back; if the page is gone, the relay sends the held one. The relay does not keep
who a held message is from, so in that case the organizer's own device is told too.

A reminder that reaches a phone late, on the closing day itself, says "Voting closes today".

A tap on a notice hands the address to an open Gloki page, which answers. Some do not: the sign-in page, one still
loading or too busy, one from an earlier build. A page that was on the screen at the tap has one second; then the
address opens in a window of its own and the page stays as it is, since it may hold text the person typed. A page in
the background has three seconds to wake; then the worker sends that window to the address itself.

## Adding a message

Codes are **append only**: never reuse or renumber one, because devices keep old words and old
workers. Add the code in `send.ts` (`CODE` and the rule), let it through `unseal` in `seal.ts`
and in `public/push-sw.js`, add its words in `words.ts` with French and Swahili
(`i18n/council/fr-j.ts`, `sw-j.ts`), and a line in the table above and on the settings page.
An act that is a vote must never send.

## Switching it on

1. Install the relay (`tools/push-relay/README.md`; on node1 the section "Next to a node or a
   ballot box"). Never while a secret vote is open there.
2. Build the app with `VITE_PUSH_RELAY` (its address) and `VITE_PUSH_RELAY_KEY` (its public key),
   and hand both to the publish workflow. Without both the build has no notifications.

## Tests

`npm run test:push`; the words: `npm run check:council-i18n`. Real delivery to phones has to be
tried on devices.
