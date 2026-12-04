# Content encryption (prototype)

**Status, 4 December 2026:** a standalone prototype for Ouri to accept, change or reject. Nothing in the
app imports it, it makes no network call, and it needs no change to ibc-go, to a node or to any deployed
contract. It has not been reviewed by an outside cryptographer and must not protect real data until it has.

It is the code for step 2 of the blind-servers plan (GDI-Private, `notes/2026-12-03-content-encryption-plan.md`)
with the post-quantum change from `notes/2026-12-03-post-quantum-brief.md`: servers store community
content without being able to read it, and the stored bytes stay safe against a future quantum computer.

## In short

- A member's device encrypts a post before it leaves the browser. Servers store ciphertext. Other
  members' devices decrypt it.
- Each community has a shared secret, replaced whenever someone is removed. Each member's device
  receives that secret locked to its own key.
- The lock is hybrid: X25519 together with ML-KEM-768 (the combination is called X-Wing). An attacker
  has to break both.
- Every stored value starts with a version and an algorithm id, so algorithms can be replaced later
  without guessing what old data is.

What it does not do: it does not hide content from other members, it does not hide who posted, when,
or roughly how much, and it does not make votes secret (that is step 1, a separate design).

## Run the tests

```sh
npm ci
npm run test:crypto
```

81 tests, about a second, on Node's built-in test runner. A recent Node runs the TypeScript directly
(tested on 22.23; the deploy workflow uses 24), so there is no new dev dependency. `npm run build` type-checks the module with everything else.

To repeat the Go check (Go 1.26 or later, standard library only):

```sh
cd tools/crypto-interop
go run . ../../src/services/crypto/vectors/gk1.json ../../src/services/crypto/vectors/go-interop.json
```

## How it works

A **key ring** is a group of devices that share secrets. For a community it is the members' devices.
The same machinery covers a person's private fields (a ring of their own devices) and a note between
two people (a ring of two), so there is one design to review, not three. A ring is named by the id
of the contract that holds it.

A ring's secret changes over time. Each version is an **epoch**, numbered from 1.

| Stored in the contract | What it is | Size |
|---|---|---|
| Device public key | A device's X-Wing public key | 1,222 bytes |
| Key check, per epoch | A one-way value a device compares an unwrapped secret against | 32 bytes |
| Key wrap, per epoch and device | The epoch secret, encrypted to one device | 1,178 bytes |
| Epoch link, per epoch from 2 | The previous epoch's secret, encrypted under this one | 122 bytes |
| Content | A post, profile or proposal text, encrypted under an epoch secret | padded content + 90 bytes |

A device that holds the newest secret follows the links back and can read all history. That is
deliberate: newcomers to a forum read old posts. The price is that there is no forward secrecy. If
the newest secret leaks, the archive is readable.

### What a device trusts

A device learns the contract's state from a server, and a key wrap does not say who made it: anyone
can encrypt any 32 bytes to a public key. So a device must not take a new epoch on a server's word.
`KeyRing` enforces three rules:

1. **Continuity.** It keeps an anchor: the newest epoch it trusts, with that epoch's key check. A newer
   epoch is accepted only with the epoch links that lead from it back to the anchor. Building such a
   chain needs the anchor epoch's secret, which members have and servers don't.
2. **No going back.** A wrap for an older epoch than the anchor is refused.
3. **No replacing.** A secret already held is never swapped for a different one.

The anchor is two public values, so the app can keep it in ordinary storage between sessions and
must pass it (or an explicit `null`) to the next `KeyRing`. A device's very first key has nothing to
continue from and is taken on trust; limit 6 says what that costs. A former member, who knew an old
secret, could build a valid chain; what stops them is that the contract no longer accepts their
transactions. The module cannot do that part.

### What the contract has to enforce

The module is only as strong as these rules, which belong to the key ring contract and the node:

1. Registering a device key and calling `rotate` need the member's root key. If a node could do either
   under a grant, it could add its own key, or rotate to a secret it chose, and read everything after.
2. `rotate` accepts only `epoch + 1`, and only from a member.
3. New content must name the current epoch (bytes 6 to 9 of the envelope). Otherwise a device that has
   not yet seen a rotation keeps writing under a secret a removed member still has.
4. An envelope the contract already holds is refused, so a post can't be stored twice.
5. Wraps go only to device keys the contract lists for current members.

### Algorithms: suite `0x0001`

| Job | Algorithm | Why |
|---|---|---|
| Key wrap | HPKE base mode (RFC 9180) with KEM `0x647a` (X-Wing), KDF `0x0001` (HKDF-SHA256), AEAD `0x0003` (ChaCha20-Poly1305) | A published standard with registered ids, not our own construction. This exact triple has official test vectors in draft-ietf-hpke-pq, and Go's `crypto/hpke` implements it, so the Go side can open a wrap with no third-party code |
| Content and links | HKDF-SHA256 derives a key, a nonce and a commitment from the epoch secret and a fresh 32-byte salt, then ChaCha20-Poly1305 | Every message has its own key, so there is no nonce to reuse and no message limit. The commitment closes the gap that ChaCha20-Poly1305 does not commit to its key |
| Key check | HKDF-SHA256 of the epoch secret | Safe to publish: a one-way function of a random 256-bit value |
| Padding | Padmé, with a 32-byte floor | Servers see a small set of lengths instead of every exact length (about 150 different lengths for everything up to 64 KB), for at most about 12% more storage |
| Device key id | keccak256 of the public key record | It is what Solidity's `keccak256` gives, so the contract can compute it |

Symmetric keys are 256 bits, which keeps a comfortable margin against quantum search. Only the key
wrap needed the hybrid.

### Byte layouts

All integers are big-endian. Every value starts with the same 6-byte header:

```
offset 0  2  magic "GK" (0x47 0x4B)
offset 2  1  format version (0x01)
offset 3  1  kind: 01 device public key, 02 device secret key, 03 key wrap, 04 epoch link, 05 content
offset 4  2  suite id (0x0001)
```

```
device public key   header | X-Wing public key (1216)
device secret key   header | X-Wing seed (32)                      never leaves the device
key wrap            header | epoch (4) | HPKE enc (1120) | HPKE ciphertext (32 + 16)
epoch link          header | epoch (4) | salt (32) | commitment (32) | ciphertext (32 + 16)
content             header | epoch (4) | salt (32) | commitment (32) | ciphertext (padded + 16)
```

The layouts are fixed, so a contract can check a value without understanding it: the header, an
exact length for wraps, links and device keys, and that a new post names the current epoch (bytes 6 to 9).

Key wrap, in HPKE terms (`lp(x)` is a 16-bit length followed by `x`):

```
info = lp("gloki/v1/epoch/key-wrap") | lp(ring) | epoch
aad  = header | epoch
pt   = epoch secret
```

Content and epoch link:

```
info       = lp(label) | header | epoch | lp(ring) | context
prk        = HKDF-Extract(salt = salt, ikm = epoch secret)
key, nonce = HKDF-Expand(prk, 0x01 | info, 44)          32 | 12
commitment = HKDF-Expand(prk, 0x02 | info, 32)
ciphertext = ChaCha20-Poly1305(key, nonce, aad = header | epoch | salt | commitment, plaintext)

content:  label = "gloki/v1/content",     context = lp(contract) | lp(scope) | lp(author) | lp(ref)
          plaintext = length (4) | content | zero padding
link:     label = "gloki/v1/epoch/link",  context = empty,  plaintext = previous epoch secret
```

Key check:

```
key check = HKDF-SHA256(ikm = epoch secret, salt = SHA-256("gloki/v1/epoch/key-check/salt"),
                        info = lp("gloki/v1/epoch/key-check") | suite | lp(ring) | epoch, 32 bytes)
```

The **context** is not stored. The reader rebuilds it from what the contract records: which contract
holds the ciphertext, what kind of content it is, who wrote it (`msg.sender`) and what it is attached
to (`ref`). If any of it differs, a different key is derived and decryption fails. So a ciphertext
can't be re-filed under another author, another contract, another scope or another `ref`. Make `ref`
as specific as the contract allows: a thread plus a slot or version number, not only a thread.

### Changing algorithms later

A new algorithm set gets a new suite id. Readers keep the old suites to read old data, and writers
move to the new one. Because the header is part of what is authenticated, old bytes can't be
relabelled. The app, or the community contract, decides which suites it still accepts.

The backend can also change under the same suite id. The Chromium 158 build used for the browser
check here already has ML-KEM-768, X-Wing and ChaCha20-Poly1305 natively in Web Crypto, and its X-Wing
agreed with this module's on 20 random keys in both directions. We did not confirm Safari or Firefox,
or whether stable Chrome has it on for everyone. Once browsers have it, the public-key functions here,
which already return promises, can use the native code with no change to stored data or to callers.
That would also answer limits 3 and 4 below.

## Using it

```ts
import { KeyRing, generateDeviceKey, planRotation, toHex, utf8 } from './services/crypto/index.ts';

// Once per device. The public key goes to the contract, the secret key stays on the device.
const device = await generateDeviceKey();

// Starting a ring, or rotating after a removal: everything one `rotate` transaction carries.
const rotation = await planRotation({ ring: communityId, recipients: [device.publicKey, otherDevicePublicKey] });
// rotation.epoch, rotation.keyCheck, rotation.link, rotation.wraps[i].deviceKeyId and .wrap go to the contract.

// On app start: unwrap the newest epoch, with the links that lead back to the saved anchor.
const ring = new KeyRing(communityId, savedAnchor); // or null, only if this device never held a key here
let epoch = await ring.acceptWrap(wrapFromContract, device.secretKey, keyCheckFromContract, linksDownToTheAnchor);
saveSomewhere(ring.anchor); // two public values: the epoch and its key check
// History: while the contract has a link for `epoch`: epoch = ring.acceptLink(link, keyCheckOfPreviousEpoch);
// After this device's own rotation is confirmed by the contract: ring.add(rotation.epoch, rotation.secret);

// Writing and reading. ibc takes Solidity `bytes` as 0x hex, and every function here accepts it back.
const context = { contract: issueContractId, scope: 'post', author: myAgentId, ref: utf8('issue:42') };
const stored = toHex(ring.encryptText(context, 'Our river is drying up.'));
const text = ring.decryptText({ ...context, author: authorTheContractRecorded }, stored);

// A newcomer registered a device key: any member's app wraps the current secret for it.
const wrap = await ring.wrapFor(newcomerDevicePublicKey);
```

`keyRing.test.ts` walks through a whole community: create, post, join, remove, rotate, a late joiner
reading history, and a rotation that loses a race.

## How it would sit on ibc-go

Nothing here is built. It is the shape the code assumes, for Ouri to correct.

- Everything lives in contract state, as Solidity `bytes`, in a child contract (the 24,576-byte limit).
  ibc passes `bytes` as `0x` hex in both directions, which is what `toHex` gives and every function accepts.
- The ring id is the community's contract id (32 bytes). Content in an issue contract uses the
  community's ring and names the issue contract in its context.
- Consensus orders rotations. `rotate(newEpoch, …)` requires `newEpoch == epoch + 1`, so of two
  members rotating at once the first wins and the second reverts. The losing app throws its secret
  away; it adds a rotation to its ring only after the contract confirmed it.
- Sizes against the gas limit, by slot arithmetic and not measured: a wrap is 38 storage slots, about
  0.85 million gas; a rotation for 25 devices about 21 million; about 110 wraps fit in one
  100-million-gas call. A 2 KB post becomes 2,138 bytes, about 1.5 million gas.
- Speed in Chromium 158 on a desktop CPU, and with the CPU slowed six times to stand in for a cheap
  phone: device key 5 ms (32 ms), rotation for 25 devices 45 ms (365 ms), unwrap 2 ms (13 ms),
  encrypt or decrypt a 2 KB post 0.1 ms (0.7 ms). The module adds about 31 KB gzipped to a bundle.
  No real phone has been tested.

## What the evidence is

| Check | What it shows |
|---|---|
| Official draft-ietf-hpke-pq vector for KEM `0x647a`, HKDF-SHA256, ChaCha20-Poly1305 (`vectors/hpke-pq-xwing.json`) | Key generation, encapsulation, key schedule and sealing produce the standard's bytes |
| Go 1.27.3 `crypto/hpke` opens this module's wraps, and this module opens Go's (`tools/crypto-interop`, `vectors/go-interop.json`) | The wrap is plain HPKE, readable outside JavaScript |
| Chromium 158's native X-Wing against this module's, 20 random keys, both directions (run by hand, not in the test suite) | A third implementation agrees |
| A second implementation of content, link and key check inside `vectors.test.ts`, written from this README on OpenSSL only | The written format and the code agree |
| ChaCha20-Poly1305 and HKDF compared with OpenSSL on random inputs, plus RFC 8439 and RFC 5869 vectors | The libraries underneath compute the standard algorithms |
| `vectors/gk1.json`: fixed inputs, every intermediate value, final bytes | Any other implementation can check itself; any accidental format change fails a test |
| A bit flipped at every position of an envelope; wrong key, ring, epoch, author, contract, scope, reference; truncation; relabelled kind | Each is refused |
| A forged envelope whose tag is valid under a second key | Refused by the commitment before the cipher runs |
| A lying server against a device that holds a key or a saved anchor: an invented epoch, a jump far ahead, another secret for the same epoch, a rollback | Each is refused; the device keeps writing under the real secret |
| A lying server against a device with no key and no anchor | Not refused. The test shows the limit and the way out (limit 6) |
| Padmé against the paper's definition for every length to 100,000 | The padding is the published scheme |

## Limits to be honest about

1. **No outside review.** The primitives come from libraries, but the way they are joined here (the
   context encoding, the commitment, the epoch chain, the continuity rule) is ours and needs a
   cryptographer's eye. An independent AI review, in two passes, found the primitives and encodings
   sound and raised six points about the protocol around them. Three are fixed in the code (forged
   key wraps, an error type, the key check's salt). One is partly fixed (replay: `ref` is now
   required, refusing repeats is the contract's job). Two are the contract's job (who may register
   keys and rotate, and stale epochs), listed under "What the contract has to enforce". The first-key
   limit below came out of the second pass. That is not the same as a human review.
2. **The post-quantum library is not independently audited.** `@noble/post-quantum` says so in its
   README (self-audited, April 2026). `@noble/ciphers` (Cure53, 2024), `@noble/hashes` (Cure53, 2022) and
   `@noble/curves` (Trail of Bits, 2026) are audited. The hybrid limits the damage: if the ML-KEM code
   were wrong, X25519 still protects against today's attackers. The official vector and the Go
   interop test show it computes X-Wing correctly, which is not the same as being free of flaws.
3. **JavaScript is not constant-time.** An attacker who can time operations on the member's own device
   could learn something. Servers can't, which is the threat this step is about. Native Web Crypto
   would remove the concern.
4. **The app holds the keys.** A device secret key is bytes in the app's origin. Unlike the app key
   that `IbcApp` keeps, it can't be a non-extractable Web Crypto key today, so script injected into the
   app could copy it. Where and how it is stored is not decided and not built here.
5. **No forward secrecy, and removal is not retroactive.** A removed member keeps what they could
   read. A leaked newest secret opens the archive.
6. **A device's first key is taken on trust, and a wrong one sticks.** A wrap does not say who made
   it, and the continuity rule needs something to continue from. A server that lies to a device with
   no key and no saved anchor can put it on a ring of the server's own making, and can keep extending
   that ring. Everything the device writes is then readable by that server until someone notices and
   the device starts again. The symptom is plain: the device can't read anyone else's posts. The app
   should treat that as an alarm, not as a post that failed to load, and should never drop to "no
   anchor" quietly when a saved one goes missing (cleared storage, a second tab). A lying server
   can also name an absurdly high first epoch, which strands the device until it starts again.
   Closing this properly needs the rotation to be checkable against a member's root key, which is a
   node question.
7. **A node with a grant can repeat its own user's post,** or put back an older version of a field,
   unless the contract refuses repeats and `ref` carries a version. The context stops a ciphertext
   moving to another author, contract, scope or `ref`, and nothing more.
8. **Padding hides length only in steps,** and timing, volume and who talks to whom stay visible.
   That is the subject of the metadata threat model, not of this module.
9. **Members read everything,** including anyone who is a member for research. Exports for SDU would
   be made on a steward's device, as in the 3 December plan.

## What changed from the 3 December plan

- **noble instead of libsodium.** Pure JavaScript, 31 KB gzipped, no WebAssembly start-up, and it
  matched the official vectors on the first run. We could not confirm that the `libsodium-wrappers`
  npm build exposes the new X-Wing functions. The byte formats don't depend on the library, so this
  can be revisited.
- **HPKE instead of a sealed box.** Same idea, but a standard that Go's standard library speaks.
- **ChaCha20-Poly1305 with a derived key per message and a key commitment,** instead of
  XChaCha20-Poly1305 with a random nonce. The plan listed key commitment as an open point; this closes it.
- **Padding** is new.
- **Sizes:** a wrap is 1,178 bytes (the brief estimated about 1,190) and a device key 1,222.

## Questions for Ouri

1. The one node-side ask from the plan still stands, and now covers two functions: registering a
   device key and `rotate` should need the root key, never a grant. Is there a way to mark a function
   as not grantable? And can an app check, without trusting its node, that a transaction was signed
   by a member's root key?
2. Is a guest's `msg.sender` in an issue contract the guest's own agent address? The author binding
   depends on it.
3. Is the contract id (the deploy's transaction id) the right permanent name for a key ring?
4. Any objection to X-Wing through HPKE as the first suite, given that Go 1.26 and later has it in
   the standard library?

## Files

| File | What it holds |
|---|---|
| `index.ts` | The public API |
| `envelope.ts` | Header, kinds, the suite registry |
| `hpke.ts` | RFC 9180 base mode for the one suite |
| `sealed.ts` | The symmetric construction with the key commitment |
| `deviceKey.ts`, `epoch.ts`, `content.ts`, `keyRing.ts` | Device keys, epoch secrets and rotation, content, the in-memory ring |
| `padding.ts`, `bytes.ts`, `errors.ts` | Padmé, byte helpers, the error type |
| `*.test.ts`, `testSupport.ts` | Tests |
| `vectors/` | The official HPKE vector, our own vectors and their generator, the Go-sealed wraps |
| `../../../tools/crypto-interop/` | The Go check |
