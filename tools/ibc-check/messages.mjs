// A person's card (PersonCard.sol), inbox (Inbox.sol) and a conversation
// (Conversation.sol). The inbox owner and conversation host are on IBC_URL, the
// senders and the peer on IBC_URL_2, a third agent on IBC_URL_3 (each falls
// back to the one before). To check what works with a node stopped, give a node
// of your own as IBC_STOP_URL, with the shell commands that stop and start it
// as IBC_STOP and IBC_START; without them those steps are skipped.
import { execSync } from 'node:child_process';
import { agent, deploy, guestJoin, partnerJoin, source, ok, refused, eq, finish, Ibc, NODE } from './lib.mjs';

const NODE2 = process.env.IBC_URL_2 ?? NODE;
const NODE3 = process.env.IBC_URL_3 ?? NODE2;
const host = (url, owner) => ({ url, agent: owner.agent });
const same = (a, b) => eq(String(a).toLowerCase(), String(b).toLowerCase());
const hex = (bytes, fill = 'ab') => `0x${fill.repeat(bytes)}`;
const u32 = (n) => n.toString(16).padStart(8, '0');
/** An epoch record as the contract reads it: number, creator, then anything. */
const epoch = (n, creator, length = 2540) => `0x${u32(n)}${creator.slice(2).toLowerCase()}${'ee'.repeat(length - 24)}`;
/** An envelope naming its epoch in bytes 6 to 9. */
const envelope = (length = 90, n = 1, fill = 'cd') => `0x${'05'.repeat(6)}${u32(n)}${fill.repeat(length - 10)}`;
const began = Date.now();

console.log('Sources');
await ok('no write returns a value, and nothing emits', async () => {
  for (const name of ['PersonCard', 'Inbox', 'Conversation']) {
    const code = (await source(name))[`${name}.sol`].replace(/\/\/.*$/gm, '');
    eq(/\b(emit|event)\b/.test(code), false, `${name} has an event`);
    for (const head of code.match(/function[^{;]*/g)) {
      if (/\breturns\b/.test(head) && !/\b(view|pure)\b/.test(head)) throw new Error(`${name}: ${head.trim()}`);
    }
  }
});

console.log('A card');
const owner = await agent(), sender = await agent(NODE2), other = await agent(NODE3);
const card = await deploy(owner, 'PersonCard');
await owner.setPublic(card, true);
const unsigned = (method) => Ibc.publicRead(NODE, owner.agent, card, method, {});
const links = [`https://${'a'.repeat(192)}`, 'https://b.example', 'https://c.example'];
const record = hex(1258);
await ok('the owner writes the page, at its caps', async () => {
  await owner.write(card, 'set_page', { text: 'a'.repeat(1200), urls: links });
  await owner.write(card, 'set_messages', { record, box: 'i'.repeat(80) });
});
await ok('anyone reads the card unsigned', async () => {
  const [cardOwner, text, urls, keys, inbox] = await unsigned('get_card');
  same(cardOwner, owner.agent); eq(text.length, 1200); eq(urls, links); same(keys, record); eq(inbox.length, 80);
});
await ok('messages can be turned off', async () => {
  await owner.write(card, 'set_messages', { record: '0x', box: '' });
  eq((await unsigned('get_card'))[4], '');
});
for (const [label, msg, method, args] of [
  ['a long text', 'Too long', 'set_page', { text: 'a'.repeat(1201), urls: [] }],
  ['a fourth link', 'Too many links', 'set_page', { text: '', urls: [...links, links[1]] }],
  ['a long link', 'Too long', 'set_page', { text: '', urls: [`${links[0]}a`] }],
  ['a link that is not https', 'starts with https://', 'set_page', { text: '', urls: ['http://b.example'] }],
  ['a short key record', 'Not a key record', 'set_messages', { record: hex(1257), box: '' }],
  ['a long key record', 'Not a key record', 'set_messages', { record: hex(1259), box: '' }],
  ['a long inbox id', 'Too long', 'set_messages', { record: '0x', box: 'i'.repeat(81) }],
  ['notes with a version ahead', 'notes have changed', 'put_notes', { next: 2, sealedNotes: '0x01' }],
  ['long notes', 'Too long', 'put_notes', { next: 1, sealedNotes: hex(16385) }],
]) {
  await refused(label, msg, () => owner.write(card, method, args));
}
await ok('the owner keeps notes, at the cap, and reads them', async () => {
  await owner.write(card, 'put_notes', { next: 1, sealedNotes: hex(16384) });
  const [version, notes] = await owner.read(card, 'get_notes');
  eq(Number(version), 1); same(notes, hex(16384));
});
await refused('the same version again', 'notes have changed', () => owner.write(card, 'put_notes', { next: 1, sealedNotes: '0x02' }));
await refused('no one else reads the notes unsigned', "Only the card's owner", () => unsigned('get_notes'));
await ok('no one joins a card', async () => {
  eq((await guestJoin(sender, host(NODE, owner), card, 'PersonCard')).reply, false);
  eq((await partnerJoin(other, host(NODE, owner), card, 'PersonCard')).reply, false);
});

console.log('An inbox');
const box = await deploy(owner, 'Inbox');
const boxHost = host(NODE, owner);
const state = async (id = box) => {
  const [serial, count, open] = await owner.read(id, 'get_state');
  return [Number(serial), Number(count), open];
};
const intros = async (id = box) => {
  const all = [];
  for (let from = 0; from < 200; from += 20) all.push(...(await owner.read(id, 'get_intros', { from, limit: 20 })));
  return all;
};
await ok('a guest joins, and so does a second', async () => {
  eq((await guestJoin(sender, boxHost, box, 'Inbox')).reply, true);
  eq((await guestJoin(other, boxHost, box, 'Inbox')).reply, true);
});
await ok('no one joins as a partner', async () => eq((await partnerJoin(await agent(NODE3), boxHost, box, 'Inbox')).reply, false));

// What the second guest is sent about the first one's calls.
const seen = [];
const stop = other.onEvent((e) => e.contract === box && e.action === 'contract_write' && seen.push(e));
const secret = hex(300, '5e');
await ok('a guest introduces itself', async () => {
  await sender.write(box, 'introduce', { data: hex(40, '11') });
  await sender.write(box, 'introduce', { data: secret });
});
await ok('a new intro from the same sender replaces the old one', async () => {
  eq(await state(), [2, 1, true]);
  const [first] = await intros();
  same(first.from, sender.agent); same(first.data, secret); eq(Number(first.serial), 2);
});
await ok('an empty or oversize intro stores nothing and does not revert', async () => {
  await sender.write(box, 'introduce', { data: '0x' });
  await sender.write(box, 'introduce', { data: hex(8193) });
  await owner.write(box, 'introduce', { data: '0x01' });
  eq(await state(), [2, 1, true]);
});
await ok('one of 8192 bytes is kept', async () => {
  await sender.write(box, 'introduce', { data: hex(8192) });
  eq(await state(), [3, 1, true]);
});
await ok("the other guest's stream shows no caller, argument, return value or revert", async () => {
  for (let i = 0; i < 50 && seen.length < 6; i++) await new Promise((r) => setTimeout(r, 100));
  stop();
  eq(seen.length, 6, 'events');
  const calls = seen.map((e) => JSON.stringify(e).toLowerCase());
  for (const [i, e] of seen.entries()) {
    eq([e.revert, e.error, e.logs], [undefined, undefined, undefined]);
    eq(e.reply, null, 'reply');
    for (const word of [sender.agent.slice(2), '5e'.repeat(20), 'ab'.repeat(20)]) eq(calls[i].includes(word.toLowerCase()), false, word);
  }
  return Object.keys(seen[0]);
});
await refused('a guest reads no state', 'Refused', () => sender.read(box, 'get_state'));
await refused('a guest reads no intros', 'Refused', () => other.read(box, 'get_intros', { from: 0, limit: 20 }));
await refused('a guest does not close it', 'Refused', () => other.write(box, 'set_open', { on: false }));
await refused('a page over 20 is refused', 'Refused', () => owner.read(box, 'get_intros', { from: 0, limit: 21 }));

// The ring needs 201 senders, and every guest join costs the node a compile.
// So a copy of the inbox gets its senders from small contracts it makes itself:
// each is a sender of its own, and the inbox's code is the real one.
const CROWD = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./Inbox.sol";

contract Sender {
    function write(Inbox box, bytes calldata data) external {
        box.introduce(data);
    }
}

contract Crowd is Inbox {
    Sender[] private senders;

    function arrive(uint256 n) external {
        for (uint256 i = 0; i < n; i++) {
            Sender s = new Sender();
            senders.push(s);
            s.write(this, hex"01");
        }
    }

    function again(uint256 i, bytes calldata data) external {
        senders[i].write(this, data);
    }
}
`;
const crowdSource = { ...(await source('Inbox')), 'Crowd.sol': CROWD };
const crowd = await owner.deploy({ name: 'Crowd', ...(await owner.compile(crowdSource, 'Crowd')), constructor: {}, source: crowdSource });
/** Who holds each slot, in slot order. */
const holders = async () => (await intros(crowd)).map((i) => i.from);
let first;
await ok('200 senders fill it, one slot each', async () => {
  await owner.write(crowd, 'arrive', { n: 100 });
  await owner.write(crowd, 'arrive', { n: 100 });
  first = await holders();
  eq([first.length, new Set(first).size, (await state(crowd))[1]], [200, 200, 200]);
});
await ok('sender 201 takes the oldest slot', async () => {
  await owner.write(crowd, 'arrive', { n: 1 });
  const now = await holders();
  eq([now.length, now.includes(first[0]), now.slice(1)], [200, false, first.slice(1)]);
});
await ok('the one who lost it writes again and takes the next oldest', async () => {
  await owner.write(crowd, 'again', { i: 0, data: '0x03' });
  const now = await holders();
  eq([now[1], now.includes(first[1]), now.filter((a) => a === first[0]).length, now.length], [first[0], false, 1, 200]);
});
await ok('and writing once more keeps that slot', async () => {
  await owner.write(crowd, 'again', { i: 0, data: '0x04' });
  const all = await intros(crowd);
  eq([all[1].from, all[1].data, all.filter((i) => i.from === first[0]).length], [first[0], '0x04', 1]);
});
await ok('closed: no new guest, and a held guest’s intro stores nothing', async () => {
  await owner.write(box, 'set_open', { on: false });
  const before = await state();
  eq((await guestJoin(await agent(NODE2), boxHost, box, 'Inbox')).reply, false);
  await sender.write(box, 'introduce', { data: '0x05' });
  eq(await state(), before); eq(before[2], false);
});

console.log('A conversation');
const me = owner, peer = sender;
const thread = hex(32, '77');
const good = { peer: peer.agent, thread, epoch1: epoch(1, peer.agent), first: envelope(90) };
for (const [label, change] of [
  ['no peer', { peer: hex(20, '00'), epoch1: epoch(1, hex(20, '00')) }],
  ['the host as peer', { peer: me.agent, epoch1: epoch(1, me.agent) }],
  ['a short epoch record', { epoch1: epoch(1, peer.agent, 2539) }],
  ['an epoch record numbered 2', { epoch1: epoch(2, peer.agent) }],
  ['an epoch record made by the host', { epoch1: epoch(1, me.agent) }],
  ['a first message under epoch 2', { first: envelope(90, 2) }],
  ['a short first message', { first: envelope(89) }],
]) {
  await refused(`deploy with ${label}`, 'Refused', () => deploy(me, 'Conversation', { ...good, ...change }));
}
const talk = await deploy(me, 'Conversation', good);
await ok('the peer joins; a third agent and any partner are refused', async () => {
  eq((await guestJoin(peer, host(NODE, me), talk, 'Conversation')).reply, true);
  eq((await guestJoin(other, host(NODE, me), talk, 'Conversation')).reply, false);
  eq((await partnerJoin(await agent(NODE3), host(NODE, me), talk, 'Conversation')).reply, false);
});
// get_state: host, peer, thread, then epoch, hostCount, peerCount, total.
const talkState = async (who, id = talk) => (await who.read(id, 'get_state')).slice(3).map(Number);
await ok('both read the state; the request is the peer’s first message', async () => {
  const [hostAgent, peerAgent, th] = await peer.read(talk, 'get_state');
  same(hostAgent, me.agent); same(peerAgent, peer.agent); same(th, thread);
  eq(await talkState(me), [1, 0, 1, 1]);
  const [m] = await me.read(talk, 'get_messages', { from: 0, limit: 50 });
  same(m.sender, peer.agent); eq(Number(m.seq), 1); same(m.envelope, good.first);
});
await ok('both write', async () => {
  await me.write(talk, 'send', { seq: 1, envelope: envelope(100) });
  await peer.write(talk, 'send', { seq: 2, envelope: envelope(8704) });
  eq(await talkState(peer), [1, 1, 2, 3]);
});
for (const [label, method, args] of [
  ['the same send again', 'send', { seq: 2, envelope: envelope(8704) }],
  ['a skipped seq', 'send', { seq: 4, envelope: envelope() }],
  ['seq 0', 'send', { seq: 0, envelope: envelope() }],
  ['89 bytes', 'send', { seq: 3, envelope: envelope(89) }],
  ['8705 bytes', 'send', { seq: 3, envelope: envelope(8705) }],
  ['an empty envelope', 'send', { seq: 3, envelope: '0x' }],
  ['another epoch', 'send', { seq: 3, envelope: envelope(90, 2) }],
  ['the current epoch as a new one', 'new_epoch', { n: 1, record: epoch(1, peer.agent) }],
  ['a skipped epoch', 'new_epoch', { n: 3, record: epoch(3, peer.agent) }],
  ['a record with another number', 'new_epoch', { n: 2, record: epoch(3, peer.agent) }],
  ['a record naming the other as creator', 'new_epoch', { n: 2, record: epoch(2, me.agent) }],
  ['a long record', 'new_epoch', { n: 2, record: epoch(2, peer.agent, 2541) }],
]) {
  await refused(label, 'Refused', () => peer.write(talk, method, args));
}
await refused('5 epochs at once', 'Refused', () => peer.read(talk, 'get_epochs', { from: 0, limit: 5 }));
await refused('51 messages at once', 'Refused', () => peer.read(talk, 'get_messages', { from: 0, limit: 51 }));
await refused('nothing unsigned', 'no public contract', () => Ibc.publicRead(NODE, me.agent, talk, 'get_state', {}));
await ok('nothing refused was stored', async () => eq(await talkState(me), [1, 1, 2, 3]));
await ok('the next epoch, then messages under it alone', async () => {
  await peer.write(talk, 'new_epoch', { n: 2, record: epoch(2, peer.agent) });
  await me.write(talk, 'new_epoch', { n: 3, record: epoch(3, me.agent) });
  await me.write(talk, 'send', { seq: 2, envelope: envelope(90, 3) });
});
await refused('the epoch before', 'Refused', () => peer.write(talk, 'send', { seq: 3, envelope: envelope(90, 2) }));
await ok('epochs come back in order, a page at a time', async () => {
  eq(await peer.read(talk, 'get_epochs', { from: 0, limit: 4 }), [good.epoch1, epoch(2, peer.agent), epoch(3, me.agent)]);
  eq((await peer.read(talk, 'get_epochs', { from: 2, limit: 4 })).length, 1);
  eq((await peer.read(talk, 'get_epochs', { from: 9, limit: 4 })).length, 0);
});
await ok('a full page of the largest messages is read by both (ms)', async () => {
  for (let seq = 3; seq <= 52; seq++) await peer.write(talk, 'send', { seq, envelope: envelope(8704, 3) });
  const times = [];
  for (const who of [me, peer]) {
    const t = Date.now();
    const page = await who.read(talk, 'get_messages', { from: 4, limit: 50 });
    eq([page.length, page[49].envelope.length], [50, 2 + 2 * 8704]);
    times.push(Date.now() - t);
  }
  return { host: times[0], guest: times[1] };
});

console.log('With a node stopped');
const { IBC_STOP_URL: AWAY, IBC_STOP, IBC_START } = process.env;
if (!AWAY || !IBC_STOP || !IBC_START) {
  console.log('  skipped: set IBC_STOP_URL, IBC_STOP and IBC_START');
} else {
  const run = (cmd) => execSync(cmd, { stdio: 'ignore' });
  const until = async (up) => {
    for (let i = 0; i < 100; i++) {
      const answers = await fetch(`${AWAY}/ibc/app/node_info`).then((r) => r.ok, () => false);
      if (answers === up) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`the node at ${AWAY} ${up ? 'did not start' : 'did not stop'}`);
  };
  await until(true);
  const away = await agent(AWAY);
  away.reconnectDelayMs = 200;
  const open = async (h, hostUrl, p) => {
    const id = await deploy(h, 'Conversation', { ...good, peer: p.agent, epoch1: epoch(1, p.agent) });
    eq((await guestJoin(p, host(hostUrl, h), id, 'Conversation')).reply, true);
    return id;
  };
  const hostedHere = await open(me, NODE, away); // the peer's node will stop
  const hostedAway = await open(away, AWAY, peer); // the host's node will stop
  try {
    run(IBC_STOP);
    await until(false);
    await ok('the host reads and writes with the peer’s node stopped', async () => {
      await me.write(hostedHere, 'send', { seq: 1, envelope: envelope() });
      eq(await talkState(me, hostedHere), [1, 1, 1, 2]);
    });
    await refused('the peer’s send fails with the host stopped', 'no host answered', () => peer.write(hostedAway, 'send', { seq: 2, envelope: envelope() }));
  } finally {
    run(IBC_START);
    await until(true);
  }
  await ok('and lands once when tried again', async () => {
    await peer.write(hostedAway, 'send', { seq: 2, envelope: envelope() });
    eq(await talkState(peer, hostedAway), [1, 0, 2, 2]);
  });
  away.close();
}
console.log(`(${Math.round((Date.now() - began) / 1000)} s; the limit of 20,000 messages a side is not reached here)`);
finish(owner, sender, other);
