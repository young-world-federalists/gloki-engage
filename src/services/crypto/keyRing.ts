// A device's in-memory view of one key ring: the epoch secrets it has
// learned, and encryption and decryption with them.
//
// Trust. A key wrap does not say who made it, and a device learns the
// contract's state from a server. So the ring does not take a new epoch on a
// server's word. It keeps an anchor (the newest epoch it trusts, and that
// epoch's key check) and accepts a newer epoch only with the chain of epoch
// links leading back to the anchor. Making such a chain needs the anchor
// epoch's secret, which members have and servers don't. The ring also
// refuses to go back to an older epoch, and to replace a secret it holds
// with a different one.
//
// The anchor is two public values, so the app can keep it in ordinary storage
// between sessions and hand it to the next `KeyRing`. A device with no anchor
// has nothing to compare with and trusts the first key it is given. That is
// the weakest moment: a server that lies at that point puts the device on a
// ring of the server's own making, and the device stays there until someone
// notices that it cannot read anyone else and starts again with `null`. So
// `null` must mean "this device has never held a key for this ring", and
// never "the saved anchor went missing".
//
// Nothing here stores anything. A device rebuilds a ring from the contract
// and its own secret key: unwrap the newest epoch, then follow the links back.
import { exactBytes, sameBytes, toBytes, toHex, wipe, type Rng, systemRng } from './bytes.ts';
import { contentEpoch, decryptContent, decryptText, encryptContent, encryptText, type ContentContext } from './content.ts';
import { DEFAULT_SUITE, Kind } from './envelope.ts';
import { CryptoError } from './errors.ts';
import { epochKeyCheck, openEpochLink, openEpochLinkUnchecked, unwrapEpochSecret, wrapEpochSecret } from './epoch.ts';
import type { Padding } from './padding.ts';
import { assertEpoch, assertRing, assertSecret, sealedEpoch } from './sealed.ts';

/** The newest epoch a device trusts, with that epoch's key check. Public values, safe to store. */
export interface Anchor {
  epoch: number;
  keyCheck: Uint8Array | string;
}

export class KeyRing {
  /** The ring's id, as bytes. */
  readonly ring: Uint8Array;
  readonly #secrets = new Map<number, Uint8Array>();
  #anchor: { epoch: number; keyCheck: Uint8Array } | undefined;

  /**
   * @param ring The ring's id: the id of the contract that holds it.
   * @param anchor What this device saved from its last session (`ring.anchor`), or `null` to trust the
   *   first key it is given. Pass `null` only for a device that has never held a key for this ring,
   *   or to start again on purpose. If a saved anchor has gone missing, tell the person; don't fall
   *   back to `null` quietly.
   */
  constructor(ring: Uint8Array | string, anchor: Anchor | null) {
    this.ring = toBytes(ring, 'the key ring id').slice();
    assertRing(this.ring);
    if (anchor) {
      assertEpoch(anchor.epoch);
      this.#anchor = { epoch: anchor.epoch, keyCheck: exactBytes(anchor.keyCheck, 32, 'the anchor key check').slice() };
    }
  }

  /** The newest epoch this device holds, or `undefined` while it waits for its first wrap. */
  get currentEpoch(): number | undefined {
    let newest: number | undefined;
    for (const epoch of this.#secrets.keys()) if (newest === undefined || epoch > newest) newest = epoch;
    return newest;
  }

  /** The epochs this device can read, oldest first. */
  get epochs(): number[] {
    return [...this.#secrets.keys()].sort((a, b) => a - b);
  }

  /**
   * The newest epoch this device trusts, to save between sessions and pass to
   * the next `KeyRing`. Save it after every change of epoch.
   */
  get anchor(): { epoch: number; keyCheck: string } | undefined {
    return this.#anchor && { epoch: this.#anchor.epoch, keyCheck: toHex(this.#anchor.keyCheck) };
  }

  has(epoch: number): boolean {
    return this.#secrets.has(epoch);
  }

  /**
   * Adds the secret of a rotation this device made itself (`planRotation`).
   * Call it only once the contract has confirmed the `rotate` transaction:
   * if another member's rotation won, this secret must be thrown away.
   */
  add(epoch: number, secret: Uint8Array): void {
    assertEpoch(epoch);
    assertSecret(secret, DEFAULT_SUITE);
    if (this.#anchor && epoch !== this.#anchor.epoch + 1 && !this.#secrets.has(epoch)) {
      throw new CryptoError('not-continuous', `a rotation made here must be epoch ${this.#anchor.epoch + 1}`);
    }
    this.#store(epoch, secret);
    this.#moveAnchor(epoch, secret);
  }

  /**
   * Opens a wrap addressed to this device and keeps the secret. Returns the epoch.
   *
   * If the wrap is for a newer epoch than the anchor, `links` must hold the
   * epoch links from the wrap's epoch down to the epoch after the anchor,
   * newest first. A wrap for an older epoch than the anchor is refused.
   *
   * @param keyCheck The contract's key check for the wrap's epoch.
   */
  async acceptWrap(
    wrap: Uint8Array | string,
    deviceSecretKey: Uint8Array | string,
    keyCheck: Uint8Array | string,
    links: (Uint8Array | string)[] = [],
  ): Promise<number> {
    const { epoch, secret } = await unwrapEpochSecret({ ring: this.ring, wrap, deviceSecretKey, keyCheck });
    const anchor = this.#anchor;
    if (!anchor) {
      try {
        this.#store(epoch, secret);
        this.#moveAnchor(epoch, secret);
      } finally {
        wipe(secret);
      }
      return epoch;
    }
    if (epoch < anchor.epoch) {
      wipe(secret);
      throw new CryptoError('not-continuous', `this device has already seen epoch ${anchor.epoch}; a wrap for epoch ${epoch} is a step back`);
    }
    // Walk the links from the wrap's epoch back to the anchor's epoch.
    const chain: { epoch: number; secret: Uint8Array }[] = [{ epoch, secret }];
    try {
      if (links.length !== epoch - anchor.epoch) {
        throw new CryptoError('not-continuous', `moving from epoch ${anchor.epoch} to ${epoch} needs the ${epoch - anchor.epoch} epoch links between them`);
      }
      for (const link of links) {
        const from = chain[chain.length - 1];
        if (sealedEpoch(link, Kind.EpochLink).epoch !== from.epoch) {
          throw new CryptoError('not-continuous', `expected the epoch link of epoch ${from.epoch}`);
        }
        chain.push(openEpochLinkUnchecked({ ring: this.ring, link, secret: from.secret }));
      }
      const reached = chain[chain.length - 1];
      if (!sameBytes(epochKeyCheck({ ring: this.ring, epoch: reached.epoch, secret: reached.secret }), anchor.keyCheck)) {
        throw new CryptoError('not-continuous', `epoch ${epoch} does not continue from the epoch ${anchor.epoch} this device trusts`);
      }
    } catch (err) {
      wipe(...chain.map((step) => step.secret));
      if (err instanceof CryptoError && err.code === 'decrypt-failed') {
        throw new CryptoError('not-continuous', `epoch ${epoch} does not continue from the epoch ${anchor.epoch} this device trusts`, { cause: err });
      }
      throw err;
    }
    try {
      for (const step of chain) this.#store(step.epoch, step.secret);
      this.#moveAnchor(epoch, secret);
    } finally {
      wipe(...chain.map((step) => step.secret));
    }
    return epoch;
  }

  /**
   * Opens the link stored with an epoch this device holds and keeps the
   * previous epoch's secret: how a device reads history. Returns that previous epoch.
   *
   * @param keyCheck The contract's key check for the previous epoch.
   */
  acceptLink(link: Uint8Array | string, keyCheck: Uint8Array | string): number {
    const { epoch: linkEpoch } = sealedEpoch(link, Kind.EpochLink);
    const { epoch, secret } = openEpochLink({ ring: this.ring, link, secret: this.#secret(linkEpoch), keyCheck });
    try {
      this.#store(epoch, secret);
    } finally {
      wipe(secret);
    }
    return epoch;
  }

  /** Encrypts under the newest epoch. */
  encrypt(context: ContentContext, plaintext: Uint8Array, options: { padding?: Padding } = {}, rng: Rng = systemRng): Uint8Array {
    const epoch = this.#current();
    return encryptContent({ ring: this.ring, epoch, secret: this.#secret(epoch), context, plaintext, ...options }, rng);
  }

  encryptText(context: ContentContext, text: string, options: { padding?: Padding } = {}, rng: Rng = systemRng): Uint8Array {
    const epoch = this.#current();
    return encryptText({ ring: this.ring, epoch, secret: this.#secret(epoch), context, text, ...options }, rng);
  }

  /** Decrypts an envelope of any epoch this device holds. */
  decrypt(context: ContentContext, envelope: Uint8Array | string): Uint8Array {
    return decryptContent({ ring: this.ring, secret: this.#secret(contentEpoch(envelope)), context, envelope });
  }

  decryptText(context: ContentContext, envelope: Uint8Array | string): string {
    return decryptText({ ring: this.ring, secret: this.#secret(contentEpoch(envelope)), context, envelope });
  }

  /**
   * Wraps the newest epoch's secret for another device: what a member's app
   * does when a newcomer has registered a device key. With the links, that one
   * wrap gives the newcomer the ring's whole history.
   *
   * The recipient's key comes from the contract. Wrap only to keys the
   * contract lists for current members: whoever gets a key registered there
   * gets the secret.
   */
  wrapFor(recipient: Uint8Array | string, rng: Rng = systemRng): Promise<Uint8Array> {
    const epoch = this.#current();
    return wrapEpochSecret({ ring: this.ring, epoch, secret: this.#secret(epoch), recipient }, rng);
  }

  /** A copy of one epoch's secret, to rotate from it. */
  secretOf(epoch: number): Uint8Array {
    return this.#secret(epoch).slice();
  }

  /** Wipes every secret this object holds. The anchor stays. */
  clear(): void {
    wipe(...this.#secrets.values());
    this.#secrets.clear();
  }

  /** Keeps a secret, refusing to replace one already held with a different one. */
  #store(epoch: number, secret: Uint8Array): void {
    const held = this.#secrets.get(epoch);
    if (held) {
      if (!sameBytes(held, secret)) {
        throw new CryptoError('not-continuous', `this device already holds a different secret for epoch ${epoch}`);
      }
      return;
    }
    this.#secrets.set(epoch, secret.slice());
  }

  #moveAnchor(epoch: number, secret: Uint8Array): void {
    if (this.#anchor && epoch <= this.#anchor.epoch) return;
    this.#anchor = { epoch, keyCheck: epochKeyCheck({ ring: this.ring, epoch, secret }) };
  }

  #current(): number {
    const epoch = this.currentEpoch;
    if (epoch === undefined) throw new CryptoError('unknown-epoch', 'this device has no key for this key ring yet');
    if (this.#anchor && epoch < this.#anchor.epoch) {
      throw new CryptoError('unknown-epoch', `this device has not loaded the key for epoch ${this.#anchor.epoch} yet`);
    }
    return epoch;
  }

  #secret(epoch: number): Uint8Array {
    const secret = this.#secrets.get(epoch);
    if (!secret) throw new CryptoError('unknown-epoch', `this device does not hold the key for epoch ${epoch}`);
    return secret;
  }
}
