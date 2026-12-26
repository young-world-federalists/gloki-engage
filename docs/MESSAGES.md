# Public pages and messages

A person can show a few lines about themselves, and two people who share a members-only community can
write to each other. Both parts are behind `profiles` and `messages` in `src/features.ts`, and the beta
and pilot builds never have them (`hasPeople`). The encryption has not been checked by anyone outside.

## The three contracts

All are in `src/assets/contracts/sol/`. None takes partners, emits an event or returns a value from a write.

| Contract | How many, where | Who may join as guest | Holds |
|---|---|---|---|
| `PersonCard.sol` | one per person, own node, public | no one | about (1200 bytes), 3 `https://` links (200 bytes each), key record (1258 bytes or empty), inbox id, sealed notes (16 KB, numbered) |
| `Inbox.sol` | one per person with messages on, own node | anyone, while open | one intro per sender (8192 bytes), 200 slots |
| `Conversation.sol` | one per pair, the accepter's node | the other person only | epoch records (2540 bytes), envelopes (90 to 8704 bytes), at most 20,000 per side |

The person's profile names the card with an entry `x-gloki-card:1:<card id>` in `languages`. Changing the
key record (`set_messages`) does not ask for a passkey: the node's page could only show about 2,500
characters of hex that nobody can judge, and a passkey would not stop a dishonest node. Readers are
protected by pinning the key and warning when it changes. Turning messages on asks nothing of someone
whose sign-in already trusted the app with the three contracts; the app asks for that trust only when
the node refuses a quiet step for want of it.

Guests of a contract get an event for every record in it, with the state root. That is why the card takes
no guests, why `Inbox.introduce` never reverts (what it does not keep, it drops in silence), and why a
block is never written where a guest can see it.

The inbox's 200 slots form a ring: a new sender takes over the slot filled longest ago. A sender who writes
again keeps their slot and its place in the ring, so a fresh intro can still be the next to go. A sender
whose slot was taken is a new sender again. Order what you read by `serial`, not by slot.

## How a conversation starts

A wants to write to B.

1. Turning on messages: the app makes a 20-byte root on the device, shows it as a code, deploys the card
   (if there is none) and an inbox, and publishes the key record on the card.
2. A reads B's card unsigned, checks that B owns it, and pins B's key. A puts in B's inbox a request: a
   random thread id, A's key record, the first epoch and the first message (500 characters at most).
3. B's app shows the request only if A is in a members-only community B is in, B has not blocked or
   declined it, the epoch signature checks, the message opens, and its thread is not one B already has
   with someone else (a thread belongs to one person).
4. B accepts: B deploys the conversation on B's node, and leaves a pointer to it in A's inbox. A joins as a
   guest and checks that it holds what A sent. Declining writes only to B's own notes.
5. Both write with `send(seq, envelope)`. After a timeout the app reads the state before sending again, so
   one message lands once. What cannot be sent waits on the device.

A request with no answer may be written again after 7 days (`REQUEST_AGAIN_AFTER_DAYS`), whether it was
deleted, lost or not read: the sender is told the same in each case. A request made for a key that
changed is made again after "Keep writing".

If both write first, the person with the lower agent address accepts the other's request and only they
deploy, also when they had deleted the other's earlier request. The higher address puts its own request
in the other inbox again, once a session, in case it was lost there. If two devices make the next epoch at once, the contract takes the first and the other reads again.

The host reads and writes with the peer's node stopped. The peer needs the host's node up.

## Keys and the device

Messages are locked under a symmetric key per epoch; each epoch record carries it, locked for both people
and signed. The code is the root: it brings back the keys on a new phone or browser, conversations come
from the person's own contracts and the block list from the notes on the card. Without the code a person
starts again with a new key, and the people they write to are warned. The device keeps, per person, one
locked IndexedDB blob (root, pinned keys, counters, open requests, outbox). Opened message text is stored
nowhere. A pinned key is replaced only by "Keep writing"; the key before it then opens only the epochs
this device had seen under it. Sign-out clears every unsent draft in the tab. The formats are in `src/services/messages/crypto.ts`.

## What to tell people: the limits

- The servers can't open messages, but they see who writes to whom, when, and about how long each one is.
- Anyone who can find your profile can see that you take messages, and can see when someone leaves you
  a request, not who.
- The server that keeps a conversation can see when you open Gloki and when you open that conversation.
- A request card whose sender's name the app does not hold reads their profile from their server,
  unsigned: that server sees a read from the reader's address.
- A block hides a person from you. It does not hide you from them or remove what they sent.
- Nothing can be deleted from a server's records, and the person written to can copy what was sent.
- No outside expert has checked this, and people also have to trust their phone, their own server and this
  website.
- Strangers with an inbox address can fill its 200 slots and push real requests out. There is no rate limit.

Each message carries `got`, the highest number its sender had fetched. v1 shows no "their side has not
fetched" line from it.

Not in v1: groups, files, pictures, read marks, push or email notices, deleting a conversation, forward
secrecy.

## The check list

`tools/ibc-check/messages.mjs`, against local nodes:

```sh
IBC_URL=http://localhost:2611 IBC_URL_2=http://localhost:2612 IBC_URL_3=http://localhost:2613 \
IBC_STOP_URL=http://localhost:2614 IBC_STOP='<stops that node>' IBC_START='<starts it, in the background>' \
node tools/ibc-check/messages.mjs
```

The second and third node are optional. Without the three `IBC_STOP` settings the node-stopped steps are
skipped. It shows:

- Card: anyone reads it unsigned; only the owner reads the notes; no one joins; each cap; a wrong notes
  version reverts.
- Inbox: another guest's events show no caller, argument, return value or revert; writing again keeps the
  count; sender 201 takes the oldest slot (on a subclass whose senders are small contracts, since 200 real
  joins take minutes); an oversize intro stores nothing and does not revert; no guest calls a view; once
  closed, a join is refused and a held guest's intro stores nothing.
- Conversation: a third agent is refused; every broken rule reverts; the same `send` twice lands once; a
  full page of the largest messages reads; with a node stopped, the host still reads and writes, and the
  peer's send fails and lands on retry.
- No write returns a value and nothing emits.

Not reached by the check: the 20,000 message limit.

Measured on local nodes (26 Dec 2026): a page of 50 messages of 8704 bytes reads in about 0.2 s. The
largest such page that fits in the 100M gas of a read is 146, so the limit of 50 has room to spare.

The app's own tests are `npm run test:messages`. Freeze the three sources before release: a node lets
someone join only with the exact source a contract was deployed from, so any later edit means keeping the
old file, as `sol/earlier/` does for communities.
