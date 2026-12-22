// A person's door (CommunityDoor.sol): people they invited knock, only they read the knocks.
import { agent, deploy, guestJoin, partnerJoin, ok, refused, eq, finish, Ibc, NODE } from './lib.mjs';

const D = 'CommunityDoor';
const COM = `0x${'ab'.repeat(32)}`;

console.log('A door');
const owner = await agent();
const door = await deploy(owner, D);
const host = { url: NODE, agent: owner.agent };
const guest = await agent(), other = await agent();

await ok('no one joins it as a partner', async () => eq((await partnerJoin(guest, host, door, D)).reply, false));
await ok('anyone joins it as a guest', async () => eq((await guestJoin(guest, host, door, D)).reply, true));
await ok('a guest knocks', async () => { await guest.write(door, 'knock', { community: COM, node: NODE, profile: 'pg', name: 'Shani' }); });
await ok('the owner reads the knock', async () => {
  const k = await owner.read(door, 'get_knocks');
  eq(k.length, 1); eq(k[0].agent.toLowerCase(), guest.agent.toLowerCase()); eq(k[0].community, COM); eq(k[0].name, 'Shani');
});
await ok('knocking again for the same community updates it', async () => {
  await guest.write(door, 'knock', { community: COM, node: NODE, profile: 'pg2', name: 'Shani B' });
  const k = await owner.read(door, 'get_knocks');
  eq(k.length, 1); eq(k[0].profile, 'pg2'); eq(k[0].name, 'Shani B');
});
await ok('a knock for another community is another knock', async () => {
  await guest.write(door, 'knock', { community: `0x${'cd'.repeat(32)}`, node: NODE, profile: 'pg', name: 'Shani' });
  eq((await owner.read(door, 'get_knocks')).length, 2);
});
await refused('a guest does not read the knocks', "Only the door's owner", () => guest.read(door, 'get_knocks'));
await refused('nor does anyone unsigned', 'no public contract', () => Ibc.publicRead(NODE, owner.agent, door, 'get_knocks', {}));
await refused('the owner does not knock at their own door', 'your own door', () => owner.write(door, 'knock', { community: COM, node: NODE, profile: 'p', name: 'x' }));
await refused('a long name is refused', 'Too long', () => guest.write(door, 'knock', { community: COM, node: NODE, profile: 'p', name: 'x'.repeat(241) }));
await ok('a second guest knocks too', async () => {
  eq((await guestJoin(other, host, door, D)).reply, true);
  await other.write(door, 'knock', { community: COM, node: NODE, profile: 'po', name: '' });
  eq((await owner.read(door, 'get_knocks')).length, 3);
});
finish(owner, guest, other);
