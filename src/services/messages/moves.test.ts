// The inner layer against someone who holds the outer key: every letter here is
// handled bare, as whoever opened the epoch would have it. Real vodozemac.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fromHex, toHex } from '../crypto/index.ts';
import {
  createEpoch, encodeEpoch, MessageError, packRequest, parseKeyRecord, personKeys, sealMessage, type PersonKeys,
} from './crypto.ts';
import { deviceRecord, packLetter, readDeviceRecord, unpackLetter, type DeviceRecord, type Letter } from './inner.ts';
import { adopt, deviceOf, newDevice, peerOf, recordOf, renewFallback, sealText, takeRequest, takeSlot, type Slot } from './moves.ts';
import { loadOlm, OlmError } from './olm.ts';
import { emptyState, type DeviceState, type Row, type SealedBody } from './store.ts';
import { ALICE, BOB, ROOT_A, ROOT_B, THREAD } from './vectors/cases.ts';

const olm = await loadOlm(readFileSync(new URL('./olm/gloki_olm_bg.wasm', import.meta.url)));
const keys = { [ALICE]: await personKeys(ROOT_A), [BOB]: await personKeys(ROOT_B) };
const pub = { [ALICE]: parseKeyRecord(keys[ALICE].record), [BOB]: parseKeyRecord(keys[BOB].record) };
const EVE = `0x${'33'.repeat(20)}`;

/** One person's browser: the state, and the rows that went in with it. */
class Side {
  state: DeviceState = emptyState();
  rows: Row[] = [];
  readonly me: string;
  readonly peer: string;
  constructor(me: string, peer: string) {
    this.me = me;
    this.peer = peer;
    this.state.device = { ...newDevice(olm, 0), version: 1, pending: false };
    this.state.threads[THREAD] = { peer, contract: '0x1', epoch: 1, ownSeq: 0, next: 0, fetched: 0, read: 0 };
  }
  get place() {
    return { thread: THREAD, me: this.me, peer: this.peer };
  }
  get mine(): PersonKeys {
    return keys[this.me];
  }
  /** As `updateState`: a step that throws changes nothing, and the pickles go through JSON. */
  step<T>(fn: (d: DeviceState, add: (row: Row) => void) => T): T {
    const d = JSON.parse(JSON.stringify(this.state)) as DeviceState;
    const added: Row[] = [];
    const out = fn(d, (row) => added.push(row));
    this.state = JSON.parse(JSON.stringify(d)) as DeviceState;
    for (const row of added) if (!this.rows.some((r) => r.mine === row.mine && r.seq === row.seq)) this.rows.push(row);
    return out;
  }
  card(): DeviceRecord {
    return readDeviceRecord(recordOf(this.me, this.state.device!, this.mine), this.me, pub[this.me])!;
  }
  seal(seq: number, text: string, to: DeviceRecord, { behind = false, got = 0 } = {}): SealedBody {
    return this.step((d) => sealText(olm, d, this.place, { seq, sentAt: 1000 + seq, got, text }, to, behind));
  }
  letter(sealed: SealedBody): Letter {
    return unpackLetter(this.payload(sealed));
  }
  payload(sealed: SealedBody): Uint8Array {
    return packLetter(fromHex(sealed.to), sealed.kind, recordOf(this.me, this.state.device!, this.mine), fromHex(sealed.body), sealed.plainLength);
  }
  slot(seq: number, letter: Letter | null, hash = `h${seq}`): Slot {
    return { index: seq - 1, seq, epoch: 1, hash, letter, pub: pub[this.peer] };
  }
  take(seq: number, letter: Letter | null, place = this.place): boolean {
    return this.step((d, add) => takeSlot(olm, d, add, place, this.slot(seq, letter), 5));
  }
  texts() {
    return this.rows.filter((r) => !r.mine).map((r) => r.text ?? null);
  }
  /** The same browser, put back to an earlier moment. */
  at(moment: DeviceState): Side {
    const back = new Side(this.me, this.peer);
    back.state = JSON.parse(JSON.stringify(moment)) as DeviceState;
    return back;
  }
}

const pair = () => [new Side(ALICE, BOB), new Side(BOB, ALICE)] as const;
const send = (from: Side, to: Side, seq: number, text: string) => from.letter(from.seal(seq, text, to.card()));

test('there and back, first as kind 0 and then as kind 1', () => {
  const [a, b] = pair();
  const first = send(a, b, 1, 'Habari');
  assert.equal(first.kind, 0);
  b.take(1, first);
  const back = send(b, a, 1, 'Nzuri');
  assert.equal(back.kind, 1);
  assert.equal(back.record, null);
  a.take(1, back);
  b.take(2, send(a, b, 2, 'Ça va ? 👋'));
  assert.deepEqual([b.texts(), a.texts()], [['Habari', 'Ça va ? 👋'], ['Nzuri']]);
  // Each learned the other's device: B from the letter, no card read.
  assert.equal(toHex(deviceOf(b.state, ALICE, pub[ALICE])!.identity), a.state.device!.identity);
  assert.equal(b.state.peers[ALICE].sessions.length, 1);
});

test('1: what belongs elsewhere is refused, and the session then opens the right message', () => {
  const [a, b] = pair();
  b.take(1, send(a, b, 1, 'one'));
  // Alice's own device seals for another thread, sender, recipient and number, with the right session.
  const wrong = (change: Partial<{ thread: string; me: string; peer: string }>, seq: number) => {
    const sealed = a.step((d) => {
      const at = { ...a.place, ...change };
      d.peers[at.peer.toLowerCase()] ??= d.peers[BOB];
      return sealText(olm, d, at, { seq, sentAt: 1, got: 0, text: 'moved' }, b.card(), false);
    });
    return a.letter(sealed);
  };
  const before = JSON.stringify(b.state.peers);
  let slot = 2;
  for (const letter of [wrong({ thread: `0x${'99'.repeat(32)}` }, 2), wrong({ me: EVE }, 2), wrong({ peer: EVE }, 2), wrong({}, 7)]) {
    const seq = slot++;
    b.take(seq, letter);
    assert.equal(b.rows.find((r) => r.seq === seq)?.text, undefined);
    assert.equal(JSON.stringify(b.state.peers), before, 'no session moved');
  }
  b.take(slot, send(a, b, slot, 'right'));
  assert.equal(b.rows.find((r) => r.seq === slot)?.text, 'right');
});

test('1: padding that is not zero, text that is not text, and the unknown', () => {
  const [a, b] = pair();
  const good = a.payload(a.seal(1, 'yes', b.card()));
  const bad = good.slice();
  bad[bad.length - 1] = 1;
  assert.throws(() => unpackLetter(bad), (e) => e instanceof MessageError && e.code === 'cannot-open');
  assert.throws(() => unpackLetter(good.subarray(0, 100)), (e) => e instanceof MessageError && e.code === 'cannot-open');
  const newer = good.slice();
  newer[0] = 3;
  assert.throws(() => unpackLetter(newer), (e) => e instanceof MessageError && e.code === 'newer-app');
  // Every byte of the Olm body counts, and a bent one moves nothing.
  const letter = unpackLetter(good);
  const before = JSON.stringify(b.state.peers);
  for (let i = 0; i < letter.body.length; i++) {
    const body = letter.body.slice();
    body[i] ^= 1;
    const other = b.at(b.state);
    other.take(1, { ...letter, body });
    assert.deepEqual(other.texts(), [null], `byte ${i}`);
    assert.equal(JSON.stringify(other.state.peers), before);
  }
  b.take(1, letter);
  assert.deepEqual(b.texts(), ['yes']);
});

test('2: a message in another place, and a first message played again', () => {
  const [a, b] = pair();
  const first = send(a, b, 1, 'one');
  b.take(1, first);
  const second = send(a, b, 2, 'two');
  // Again in the next place, with its session held: refused, and the session goes on.
  b.take(2, first);
  assert.deepEqual(b.texts(), ['one', null]);
  assert.equal(b.state.peers[ALICE].sessions.length, 1);
  b.take(3, second);
  assert.deepEqual(b.texts(), ['one', null, null], 'the second message in the third place');
  // Again after its session was dropped: Olm would make the session anew, the place inside does not fit.
  b.step((d) => { d.peers[ALICE].sessions = []; });
  b.take(4, first);
  assert.deepEqual(b.texts(), ['one', null, null, null]);
  assert.equal(b.state.peers[ALICE].sessions.length, 0);
  // The same place twice (two tabs): one row, and the second does nothing.
  const [c, d] = pair();
  const letter = send(c, d, 1, 'once');
  assert.deepEqual([d.take(1, letter), d.take(1, letter)], [true, false]);
  assert.deepEqual(d.texts(), ['once']);
  d.take(2, send(c, d, 2, 'still works'));
  assert.deepEqual(d.texts(), ['once', 'still works']);
});

test('someone else\'s record, or none, opens no session', () => {
  const [a, b] = pair();
  const letter = send(a, b, 1, 'hi');
  const eve = newDevice(olm, 0);
  const forged = deviceRecord(ALICE, 9, fromHex(eve.identity), fromHex(eve.fallback), keys[BOB]);
  for (const record of [forged, new Uint8Array(135), deviceRecord(BOB, 9, fromHex(a.state.device!.identity), fromHex(a.state.device!.fallback), keys[BOB])]) {
    const other = b.at(b.state);
    other.take(1, { ...letter, record });
    assert.deepEqual(other.texts(), [null]);
  }
  // Alice's true record from another device of hers: Olm wants the identity it names.
  const second = deviceRecord(ALICE, 9, fromHex(eve.identity), fromHex(eve.fallback), keys[ALICE]);
  const other = b.at(b.state);
  other.take(1, { ...letter, record: second });
  assert.deepEqual(other.texts(), [null]);
  assert.equal(other.state.peers[ALICE]?.record ?? null, null, 'nor is it kept');
});

test('4: put back to an older copy, a device sends on a new session and repeats no key', () => {
  const [a, b] = pair();
  b.take(1, send(a, b, 1, 'one'));
  a.take(1, send(b, a, 1, 'answer'));
  const copy = a.state;
  b.take(2, send(a, b, 2, 'two'));
  b.take(3, send(a, b, 3, 'three'));
  const back = a.at(copy);
  // The contract counts three of Alice's messages; this state knows of one.
  const sealed = back.seal(4, 'four', b.card(), { behind: true });
  assert.equal(sealed.kind, 0);
  assert.equal(back.state.peers[BOB].sessions.length, 2);
  b.take(4, back.letter(sealed));
  assert.deepEqual(b.texts(), ['one', 'two', 'three', 'four']);
  // The old one still reads, and is not written with even after it did.
  const next = back.seal(5, 'five', b.card());
  assert.equal(next.kind, 0);
  b.take(5, back.letter(next));
  back.take(2, send(b, back, 2, 'heard you'));
  assert.equal(back.texts().at(-1), 'heard you');
  assert.equal(back.seal(6, 'six', b.card()).kind, 1);
});

test('5: both write first, and it comes together', () => {
  const [a, b] = pair();
  const [fromA, fromB] = [send(a, b, 1, 'A first'), send(b, a, 1, 'B first')];
  a.take(1, fromB);
  b.take(1, fromA);
  for (let i = 2; i < 6; i++) {
    b.take(i, send(a, b, i, `a${i}`));
    a.take(i, send(b, a, i, `b${i}`));
  }
  assert.deepEqual(a.texts(), ['B first', 'b2', 'b3', 'b4', 'b5']);
  assert.deepEqual(b.texts(), ['A first', 'a2', 'a3', 'a4', 'a5']);
  assert.equal(a.seal(6, 'x', b.card()).kind, 1);
});

test('6: another device: a new session, the change noted, and never an earlier record', () => {
  const [a, b] = pair();
  a.take(1, send(b, a, 1, 'from the first'));
  const second = new Side(BOB, ALICE);
  second.state.device!.version = 2;
  // Learned from the letter while the card still shows the first.
  a.take(2, send(second, a, 2, 'from the second'));
  assert.deepEqual(a.texts(), ['from the first', 'from the second']);
  assert.deepEqual(a.state.peers[BOB].changedAt, [5]);
  const held = () => deviceOf(a.state, BOB, pub[BOB])!;
  assert.equal(held().version, 2);
  a.step((d) => adopt(d, BOB, pub[BOB], b.card(), 6));
  assert.equal(held().version, 2, 'a lower number changes nothing');
  const other = newDevice(olm, 0);
  const twin = readDeviceRecord(deviceRecord(BOB, 2, fromHex(other.identity), fromHex(other.fallback), keys[BOB]), BOB, pub[BOB]);
  a.step((d) => adopt(d, BOB, pub[BOB], twin, 6));
  assert.equal(toHex(held().identity), second.state.device!.identity, 'the same number: the first seen stays');
  const third = { ...second.state.device!, version: 3, fallback: other.fallback };
  a.step((d) => adopt(d, BOB, pub[BOB], readDeviceRecord(recordOf(BOB, third, keys[BOB]), BOB, pub[BOB]), 6));
  assert.deepEqual([held().version, a.state.peers[BOB].changedAt.length], [3, 1], 'a new fallback key is no new device');
  // Written for the second alone.
  const sealed = a.seal(1, 'to the second', held());
  assert.equal(sealed.to, second.state.device!.identity);
  // Under another key of theirs the record counts for nothing.
  assert.equal(deviceOf(a.state, BOB, pub[ALICE]), null);
});

test('6: at most six sessions with one person, and theirs alone', () => {
  const [a, b] = pair();
  b.step((d) => { peerOf(d, EVE).sessions = [{ id: 'eve', with: 'x', pickle: 'x', used: 1, received: 1 }]; });
  let last: Side = a;
  for (let i = 1; i <= 9; i++) {
    last = new Side(ALICE, BOB);
    last.state.device!.version = i;
    b.take(i, send(last, b, i, `device ${i}`));
  }
  assert.equal(b.texts().filter(Boolean).length, 9);
  assert.equal(b.state.peers[ALICE].sessions.length, 6);
  assert.equal(b.state.peers[EVE].sessions.length, 1);
  last.take(1, send(b, last, 1, 'to the last'));
  assert.deepEqual(last.texts(), ['to the last']);
});

test('8: a letter made for the fallback key before opens, one made for the key before that does not', () => {
  const [a, b] = pair();
  const card = b.card();
  b.step((d) => renewFallback(olm, d, 9));
  assert.deepEqual([b.state.device!.version, b.state.device!.pending, b.state.device!.madeAt], [2, true, 9]);
  assert.notEqual(b.state.device!.fallback, toHex(card.fallback));
  const letter = a.letter(a.seal(1, 'made before', card));
  const once = b.at(b.state);
  once.take(1, letter);
  assert.deepEqual(once.texts(), ['made before']);
  // While its record is not on the card there is no next one.
  const pending = JSON.stringify(b.state.device);
  b.step((d) => renewFallback(olm, d, 10));
  assert.equal(JSON.stringify(b.state.device), pending);
  b.step((d) => { d.device!.pending = false; });
  b.step((d) => renewFallback(olm, d, 11));
  b.take(1, letter);
  assert.deepEqual(b.texts(), [null]);
});

test('9: a broken store of this device\'s own says nothing about the message', () => {
  const [a, b] = pair();
  const letter = send(a, b, 1, 'keep me');
  const state = (e: unknown) => e instanceof OlmError && e.code === 'state' && !e.message.includes('keep me');
  const whole = b.state;
  const broken = b.at(whole);
  broken.state.device!.pickle = '{"broken":true}';
  assert.throws(() => broken.take(1, letter), state);
  assert.deepEqual([broken.rows, broken.state.threads[THREAD].next], [[], 0]);
  b.take(1, letter);
  const second = send(a, b, 2, 'and me');
  const session = b.state.peers[ALICE].sessions[0];
  const kept = session.pickle;
  session.pickle = 'x';
  assert.throws(() => b.take(2, second), state);
  assert.equal(b.state.threads[THREAD].next, 1);
  b.state.peers[ALICE].sessions[0].pickle = kept;
  b.take(2, second);
  assert.deepEqual(b.texts(), ['keep me', 'and me']);
  assert.notEqual(newDevice(olm, 0).identity, newDevice(olm, 0).identity);
});

test('10: lengths: both kinds alike, the longest fits, a request fits', async () => {
  const [a, b] = pair();
  const made = await createEpoch(a.place, 1, keys[ALICE], pub[BOB]);
  const size = (from: Side, seq: number, text: string, to: Side) => {
    const sealed = from.seal(seq, text, to.card());
    return { kind: sealed.kind, bytes: sealMessage(from.place, made.open, seq, from.payload(sealed)).length };
  };
  const all = ['', 'yes', 'a'.repeat(41), 'a'.repeat(200), 'a'.repeat(2000), '👋'.repeat(2000)];
  const first = all.map((text, i) => size(a, i + 1, text, b));
  b.take(1, send(a, b, 1, 'open'));
  a.take(1, send(b, a, 1, 'open'));
  const later = all.map((text, i) => size(a, i + 1, text, b));
  assert.deepEqual([first.map((x) => x.kind), later.map((x) => x.kind)], [all.map(() => 0), all.map(() => 1)]);
  assert.deepEqual(first.map((x) => x.bytes), later.map((x) => x.bytes));
  assert.equal(first[0].bytes, first[2].bytes);
  assert.ok(Math.max(...first.map((x) => x.bytes)) <= 8704);
  assert.throws(() => a.seal(9, 'a'.repeat(2001), b.card()), (e) => e instanceof MessageError && e.code === 'too-long');
  const [c, d] = pair();
  const envelope = toHex(sealMessage(c.place, made.open, 1, c.payload(c.seal(1, '👋'.repeat(500), d.card()))));
  const request = packRequest({ thread: THREAD, keyRecord: toHex(keys[ALICE].record), epoch1: encodeEpoch(made.record), envelope });
  assert.ok(fromHex(request).length <= 8192);
});

test('10: a message after a long run of unanswered ones still fits', () => {
  const [a, b] = pair();
  for (let i = 1; i <= 300; i++) a.seal(i, '', b.card());
  const long = a.payload(a.seal(301, '👋'.repeat(2000), b.card()));
  assert.ok(long.length <= 8610);
});

test('11: a request opened in the inbox is the first message of the conversation', () => {
  const [a, b] = pair();
  const letter = send(a, b, 1, 'may I?');
  const open = () => b.step((d) => takeRequest(olm, d, b.place, 'h1', letter, pub[ALICE], 5));
  assert.equal(open()?.text, 'may I?');
  assert.equal(open()?.text, 'may I?', 'a second look reads what was kept');
  b.take(1, letter);
  assert.deepEqual(b.texts(), ['may I?']);
  a.take(1, send(b, a, 1, 'yes'));
  b.take(2, send(a, b, 2, 'thanks'));
  assert.deepEqual([a.texts(), b.texts()], [['yes'], ['may I?', 'thanks']]);
  // Longer than a request may be, or empty: it does not show and no session is made.
  for (const text of ['a'.repeat(501), '  ']) {
    const [c, d] = pair();
    const bad = send(c, d, 1, text);
    assert.equal(d.step((s) => takeRequest(olm, s, d.place, 'h', bad, pub[ALICE], 5)), null);
    assert.equal(d.state.peers[ALICE], undefined);
  }
});

test('1, 10: a first message from a device that is not the one held is read, and the reader is told', () => {
  const [a, b] = pair();
  b.step((d) => adopt(d, ALICE, pub[ALICE], a.card(), 1));
  // Someone who has Alice's code, under the number her own device has.
  const eve = new Side(ALICE, BOB);
  b.take(1, send(eve, b, 1, 'not from her phone'));
  assert.deepEqual(b.texts(), ['not from her phone']);
  assert.equal(b.state.peers[ALICE].changedAt.length, 1);
  assert.equal(b.state.peers[ALICE].record, toHex(a.card().bytes));
  // On the same session nothing new is to be said, nor for the held device under an earlier number.
  b.take(2, send(eve, b, 2, 'again'));
  assert.equal(b.state.peers[ALICE].changedAt.length, 1);
  const early = send(a, b, 3, 'before the new key');
  a.step((d) => renewFallback(olm, d, 9));
  a.state.device!.pending = false;
  b.step((d) => adopt(d, ALICE, pub[ALICE], a.card(), 2));
  b.take(3, early);
  assert.deepEqual(b.texts(), ['not from her phone', 'again', 'before the new key']);
  assert.equal(b.state.peers[ALICE].changedAt.length, 1);
});

test('what a blocked person sends moves the session and leaves no words', () => {
  const [a, b] = pair();
  b.take(1, send(a, b, 1, 'before'));
  b.state.notes = JSON.stringify({ blocked: [{ agent: ALICE, fromSeq: 1, at: 1, until: 2 }] });
  b.take(2, send(a, b, 2, 'hidden'));
  b.take(3, send(a, b, 3, 'after'));
  assert.deepEqual(b.rows.map((r) => [r.seq, r.text]), [[1, 'before'], [3, 'after']]);
  assert.equal(b.state.threads[THREAD].fetched, 3);
});
