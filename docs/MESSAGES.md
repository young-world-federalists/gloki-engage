# Public pages and messages

A person can show a few lines about themselves, and two people who share a members-only community can
write to each other. Both parts are behind `profiles` and `messages` in `src/features.ts`, on for staging and
the main site; the beta and pilot builds never have them (`hasPeople`).

Messages are encrypted twice. Inside is Olm, the double ratchet of Matrix, from the Matrix.org
Foundation's `vodozemac` (Least Authority audited an earlier version in 2022). Outside is a layer of ours
that also holds against a quantum computer. How the two are put together has not been checked by anyone outside.

## The four contracts

All are in `src/assets/contracts/sol/`. None takes partners, emits an event or returns a value from a write.

| Contract | How many, where | Who may join as guest | Holds |
|---|---|---|---|
| `PersonCard.sol` | one per person, own node, public | no one | about (1200 bytes), 3 `https://` links (200 bytes each), key record (1258 bytes or empty), inbox id, device record (135 bytes or empty, numbered), sealed notes (16 KB, numbered) |
| `Inbox.sol` | one per person with messages on, own node | anyone, while open | one intro per sender (8192 bytes), 200 slots |
| `Conversation.sol` | one per pair, the accepter's node | the other person only | epoch records (2540 bytes), envelopes (90 to 8704 bytes), at most 20,000 per side |
| `Backup.sol` | one per key of a person who chose a copy, own node | no one | chunks (2 to 16 KB), added in order, never changed |

The person's profile names the card with an entry `x-gloki-card:1:<card id>` in `languages`. Changing the
key record (`set_messages`) does not ask for a passkey: the node's page could only show about 2,500
characters of hex that nobody can judge, and a passkey would not stop a dishonest node. Readers are
protected by pinning the key and warning when it changes. Turning messages on asks nothing of someone
whose sign-in already trusted the app with the four contracts; the app asks for that trust only when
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
   (if there is none) and an inbox, and publishes the key record and this device's record on the card. The
   person must choose whether to keep a copy; nothing is chosen for them.
2. A reads B's card unsigned, checks that B owns it, and pins B's key. A puts in B's inbox a request: a
   random thread id, A's key record, the first epoch and the first message (500 characters at most).
3. B's app shows the request only if A is in a members-only community B is in, B has not blocked or
   declined it, the epoch signature checks, the message opens on this device, and its thread is not one B already has
   with someone else (a thread belongs to one person).
4. B accepts: B deploys the conversation on B's node, and leaves a pointer to it in A's inbox. A joins as a
   guest and checks that it holds what A sent. Declining writes only to B's own notes.
5. Both write with `send(seq, envelope)`. What cannot be sent waits on the device. It is tried again at each look
   at the list, and the screens look when the connection is back (`catchUp` in `engine.ts`). Nothing tells the app that
   only the other person's server came back, so while something waits and the app is open it looks again after half a
   minute, then less often, at most 15 minutes apart (`lookLater`).
6. A server gets a set time to answer: 12 seconds for a small read, more for a card, a page of messages and a write.
   One that gave no answer is left alone for a minute, then longer each time up to 15 minutes, unless it is heard of
   (an answer that came late, an event) or the person sends or taps "Try again" (`answered`, `hear`, `askAgain` in
   `engine.ts`). A page that was out of sight proves nothing about a server. When the rest is over the screens look again. Servers are asked before the lock of the store is taken,
   so one that is silent holds up neither a screen nor what goes to others; one that turns slow in between holds them up for
   30 seconds at most a step, and a long conversation is read in parts, a part each look (`PAGES_A_LOOK`). Meanwhile the screens show what the
   browser holds (`peekConversation`, `peekConversations`).

A request with no answer may be written again after 7 days (`REQUEST_AGAIN_AFTER_DAYS`), whether it was
deleted, lost or not read: the sender is told the same in each case. A request made for a key that
changed is made again after "Keep writing". One made for a device that changed, or for a fallback key two
versions old, is made again by itself, looked at once a session.

If both write first, the person with the lower agent address accepts the other's request and only they
deploy, also when they had deleted the other's earlier request. Two contracts for one thread: the lower id counts,
but only until the other person has written in the first, and a new phone keeps the one it already holds, so a second
one does not take away what they said. The higher address puts its own request
in the other inbox again, once a session, in case it was lost there. If two devices make the next epoch at once, the contract takes the first and the other reads again.

The host reads and writes with the peer's node stopped. The peer needs the host's node up. While it is away the
app shows the messages it keeps and those that wait (`hostAway`), in the order of the senders' clocks. A block is told to no one:
their app gets the same answers and the same guest as anyone's (`judgeRequest`, `takePointer`), and nothing of theirs is
read for the list. But what waits for them no longer goes, so someone with a modified app or server can come to suspect it. Someone
blocked can be unblocked only while the conversation can be read: its count says what stays hidden.

A community that cannot be read is not the same as no community shared: the app then says it could not find out, and
a request that depends on it is not shown until it can be read.

## The two layers

**Outside** (`crypto.ts`). A symmetric key per epoch; each epoch record carries it, encrypted for both people
with X-Wing (X25519 and ML-KEM-768) and signed. The ledger is never deleted, so what is recorded today must
hold against tomorrow's machines, and Olm alone does not. The person's 20-byte root, shown as the code, gives
these keys.

**Inside** (`olm.ts`, `inner.ts`, `moves.ts`). Olm sessions between one device of each person. Their keys are
made on the device, change with every message, and are in no code and no copy. So the code alone does not open
a message. No key is shared between the layers, and the inner tests (`moves.test.ts`) treat the outer key as
known to the attacker.

What Olm encrypts names the thread, the sender, the recipient and the message's number. The reader checks each
against the place the message was read from; a session moves on only for a message that passes them all.
Both kinds of Olm message are padded to the same length.

`tools/olm-wasm` wraps vodozemac without adding cryptography; `./build.sh --check` there shows that the
committed WebAssembly is what the source builds. It is loaded only when messages are used.

## One device

One device at a time reads a person's messages. The card carries its record: number, Olm identity key, fallback
key, signed with the person's key. A peer keeps the record with the highest number seen, from the card or
from a message, and never takes a lower one, so a node cannot bring an old device back.

- Opening messages with the code on another device puts that device's record on the card. The device before says "Your messages
  are open on another device" and can take over again with one tap; with a copy, that also
  brings what the other device put in it. The people written to see a line in the
  conversation, also when a message comes from a device that is not the one on record.
- If the card shows this device under a number it did not write, or messages come for another device while the
  card shows this one, the person is told, and advised to start again with a new code. That is how a stolen
  code shows.
- The fallback key is changed each week, but only after every inbox entry and conversation was read to its
  end. A key opens what was made with it until the change after the next one.

## Taking in and sending

Olm opens a message once. `readIn` (`engine.ts`) takes the peer's messages in, in their order. For each one,
the session, the words and the place reached go into the store in one transaction, and only then is the
message shown. Only a refusal by Olm itself, or a message that does not belong in its place, is final. An
error of the store, of a node or of the module stops there and is tried again.

A text to be sent waits as it is. At the attempt it is encrypted for the device on the peer's card, and session
and result are stored before anything leaves. A retry sends the same inner bytes in a new outer layer. If
the contract holds more of the person's messages than this device sent, its data is older than its sessions:
it goes on in a new session, so no key is used twice.

## What a browser keeps, and the copy

In IndexedDB, encrypted under a key that cannot be exported: one blob per person (root, device keys, sessions,
pinned keys, counters, requests, outbox, names of the people written with) and one row per message sent or opened. A pinned key is replaced only by
"Keep writing"; the key before it then opens only the epochs this device had seen under it. Sign-out clears
every unsent draft in the tab but leaves the store; "Remove messages from this phone" empties it.

Who chose a copy has a `Backup` contract on their own node. `copy.ts` adds what is new in the store after
each look, encrypted under the root and bound to its contract and place. It holds words, never a device key or a
session. On a new device the code brings them back up to the first chunk that is missing or moved, and the
app says up to when. Without a copy, only new messages can be read there.
What could not be done about the copy at the time (read it, start it, stop it) stays in the store as `toRestore` or
`wantCopy` and is done at the next look; the pages say that the copy can't be reached. "Start again" makes a new key: an old
copy cannot be opened with it, and a browser opened with the new code stops adding to the old copy. The pinned keys of others stay. Cut off before the
new key reached the card, the new code finishes it in that browser (`unpublished`); elsewhere the old code still counts.

"Start again" sets aside every conversation the node holds, and each opens again when the person accepts it. Turning
messages on in a browser that holds no key does the same, because the key of before may be lost. Where a conversation's
server is away, its contract id goes into the notes (`paused`) in place of its thread, and the thread is set aside
at the first look that can read it.

## What to tell people: the limits

- The servers can't open messages, but they see who writes to whom, when, and about how long each one is.
- Anyone who can find your profile can see that you take messages, and can see when someone leaves you
  a request, not who.
- The server that keeps a conversation can see when you open Gloki and when you open that conversation.
- So can the server of any fellow member who leaves an address in your inbox, with an app of their own: your app
  goes there to join. It cannot refuse without showing whom you blocked.
- The device record and its number are public: anyone with your card's address can see that you changed phones.
- A request card whose sender's name the app does not hold reads their profile from their server,
  unsigned: that server sees a read from the reader's address.
- A block hides a person from you. It does not hide you from them or remove what they sent.
- Nothing can be deleted from a server's records, and the person written to can copy what was sent.
- A new phone holds no pinned keys: it takes each key as it stands on the other person's card, and numbers compared
  before have to be compared again.
- Two members can use the same name, and the app does not tell them apart. While a person's server is away the
  app shows the name it last had for them, and "A member" where it never had one.
- An unlocked phone in other hands shows what is stored on it.
- With a copy, whoever has the code and the node's records can read what is in it.
- The first messages, before the other person's first answer, can be opened by someone who takes the reader's
  device while it still holds the fallback key they were made for. That is two to three weeks if the app is
  opened each week, and longer while a conversation cannot be read because its server is away.
- A node can hold back the newest messages, and the app cannot tell. Where it no longer shows something read before, the
  app says so and shows what the phone kept (`taken`).
- "Another device used your messages" can rest on the word of one person written to, who may be wrong or lying. Someone
  blocked cannot raise it.
- Messages turned on again on a phone that still holds a key bring that key back, also one from before "Start again" on
  another phone. The people written to are warned that the key changed.
- Messages a device had not read when it lost its data are gone, copy or not.
- No outside expert has checked how the layers are put together, and people also have to trust their phone, their own server and this
  website.
- Strangers with an inbox address can fill its 200 slots and push real requests out. There is no rate limit.

Each message carries `got`, the highest number its sender had fetched. v1 shows no "their side has not
fetched" line from it.

Not in v1: groups, files, pictures, read marks, push or email notices, deleting a conversation, two devices
at once.

## The check list

`tools/ibc-check/messages.mjs`, against local nodes:

```sh
IBC_URL=http://localhost:2611 IBC_URL_2=http://localhost:2612 IBC_URL_3=http://localhost:2613 \
IBC_STOP_URL=http://localhost:2614 IBC_STOP='<stops that node>' IBC_START='<starts it, in the background>' \
node tools/ibc-check/messages.mjs
```

The second and third node are optional. Without the three `IBC_STOP` settings the node-stopped steps are
skipped. It shows:

- Card: anyone reads it unsigned; only the owner reads the notes and when the device changed; no one joins;
  each cap; a wrong notes or device number reverts.
- Copy: chunks go in in order and at the cap; no guest, partner or unsigned read.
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

The app's own tests are `npm run test:messages`; `tools/messages-check/` plays several people and devices
through the real service on local nodes. Freeze the four sources before release: a node lets
someone join only with the exact source a contract was deployed from, so any later edit means keeping the
old file, as `sol/earlier/` does for communities.
