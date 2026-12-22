// Invitations to a members-only community: a member approves one person ahead,
// and whoever holds the link's key comes in with no one at the other end.
import { randomBytes } from 'node:crypto';
import { agent, deploy, guestJoin, partnerJoin, ok, refused, eq, finish, Ibc, NODE } from './lib.mjs';
import { newInvitationKey, signInvitation, ticketOf } from '../../src/utils/invitationKey.ts';

const C = 'GlokiEngageCommunity';
// The invited person's own node: IBC_URL_2 puts them on another one than the member's.
const THEIR_NODE = process.env.IBC_URL_2 ?? NODE;
const ONLY = 'members only';
const DAY = 86400;
const PASS = `0x${randomBytes(32).toString('hex')}`;
const lower = (x) => String(x).toLowerCase();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// A node that has just joined answers from the history it has replayed so far.
const soon = async (fn) => { for (let i = 0; ; i++) { try { return await fn(); } catch (err) { if (i === 30) throw err; await wait(300); } } };
const accept = (who, com, key, signer = who) => who.write(com, 'accept_invitation', { ticket: ticketOf(key), ...signInvitation(key, signer.agent) });

console.log('Invitations');
const founder = await agent();
const com = await deploy(founder, C, { name: 'Pilot', description: '', node: '', profile: '', members_only: true });
await founder.write(com, 'set_up', { reader_pass: PASS, description: 'secret words', node: NODE, profile: 'profile-of-founder' });
const host = { url: NODE, agent: founder.agent };

const stranger = await agent(), shani = await agent(THEIR_NODE), thief = await agent();
await ok('with no invitation open, a stranger is refused as a guest', async () => eq((await guestJoin(stranger, host, com, C)).reply, false));

const key = newInvitationKey();
await refused('an invitation has an end', 'up to 30 days', () => founder.write(com, 'invite', { ticket: ticketOf(key), valid_for: 31 * DAY }));
await ok('a member makes one', () => founder.write(com, 'invite', { ticket: ticketOf(key), valid_for: 7 * DAY }));
await refused('not twice for one key', 'cannot be used', () => founder.write(com, 'invite', { ticket: ticketOf(key), valid_for: DAY }));
await ok('the member sees theirs, open', async () => { const [i] = await founder.read(com, 'get_my_invitations'); eq(lower(i.ticket), lower(ticketOf(key))); eq(i.taken_back, false); eq(/^0x0+$/.test(i.used_by), true); });

console.log('-- while it is open, a stranger who knows the community\'s id');
await ok('still cannot join as a partner', async () => eq((await partnerJoin(stranger, host, com, C)).reply, false));
await ok('can be a guest', async () => eq((await guestJoin(stranger, host, com, C)).reply, true));
await ok('whose node is sent the name and nothing else', async () => {
  const sent = JSON.stringify((await stranger.contracts()).find((c) => c.id === com));
  for (const word of ['secret words', 'profile-of-founder', PASS.slice(2)]) if (sent.includes(word)) throw new Error(`the deploy shows ${word}`);
});
for (const [m, v] of [['get_details', {}], ['get_access', {}], ['get_members', {}], ['get_ballot_papers', {}], ['get_initiatives', {}], ['get_my_invitations', {}], ['is_member', { agent: founder.agent }], ['is_let_in', { who: founder.agent }]]) {
  await refused(`reads nothing: ${m}`, ONLY, () => stranger.read(com, m, v));
}
await refused('cannot enroll', ONLY, () => stranger.write(com, 'enroll', { node: NODE, profile: 'p' }));
await refused('cannot let itself in', 'Only members', () => stranger.write(com, 'let_in', { who: [stranger.agent] }));
await refused('cannot invite', 'Only members', () => stranger.write(com, 'invite', { ticket: ticketOf(newInvitationKey()), valid_for: DAY }));
await refused('cannot come in with a key it made up', 'not known here', () => accept(stranger, com, newInvitationKey()));
await refused('nor with the open ticket and another key', 'not known here', () => stranger.write(com, 'accept_invitation', { ticket: ticketOf(key), ...signInvitation(newInvitationKey(), stranger.agent) }));

console.log('-- the person it was made for');
await ok('joins as a guest, with nobody at the other end', async () => eq((await guestJoin(shani, host, com, C)).reply, true));
await refused('what they sign lets in no one else', 'not known here', () => accept(stranger, com, key, shani));
await ok('shows the invitation', () => accept(shani, com, key));
await ok('leaves as a guest and joins as a partner', async () => { await shani.leave(com); eq((await partnerJoin(shani, host, com, C)).reply, true); });
await ok('enrolls and reads the community', async () => { await soon(() => shani.write(com, 'enroll', { node: THEIR_NODE, profile: 'ps' })); await soon(async () => eq((await shani.read(com, 'get_details')).description, 'secret words')); eq((await shani.read(com, 'get_members')).length, 2); });
await ok('the member sees who used it', async () => eq(lower((await founder.read(com, 'get_my_invitations'))[0].used_by), lower(shani.agent)));

console.log('-- one invitation, one person');
await refused('a guest who holds the same link is refused', 'used by someone else', () => accept(stranger, com, key));
await ok('and with none open, new strangers are not even guests', async () => eq((await guestJoin(thief, host, com, C)).reply, false));

console.log('-- taken back, and past its date');
const back = newInvitationKey();
await founder.write(com, 'invite', { ticket: ticketOf(back), valid_for: DAY });
await refused('only its maker takes it back', 'not your invitation', () => shani.write(com, 'take_back_invitation', { ticket: ticketOf(back) }));
await ok('taken back', () => founder.write(com, 'take_back_invitation', { ticket: ticketOf(back) }));
await refused('it no longer opens', 'taken back', () => accept(stranger, com, back));
await refused('a used one cannot be taken back', 'has used this', () => founder.write(com, 'take_back_invitation', { ticket: ticketOf(key) }));
const short = newInvitationKey();
await founder.write(com, 'invite', { ticket: ticketOf(short), valid_for: 2 });
await wait(3500);
await refused('one past its date no longer opens', 'has ended', () => accept(stranger, com, short));
await ok('nor lets a stranger be a guest', async () => eq((await guestJoin(thief, host, com, C)).reply, false));

const live = newInvitationKey();
await founder.write(com, 'invite', { ticket: ticketOf(live), valid_for: DAY });
await ok('a new one opens after the ones that ended', async () => { eq((await guestJoin(thief, host, com, C)).reply, true); await accept(thief, com, live); eq(await founder.read(com, 'is_let_in', { who: thief.agent }), true); });

console.log('-- the unsigned stranger, and an open community');
await founder.setPublic(com, true);
await refused('no invitations are read unsigned', ONLY, () => Ibc.publicRead(NODE, founder.agent, com, 'get_my_invitations', {}));
const open = await deploy(founder, C, { name: 'Open', description: 'd', node: NODE, profile: 'p', members_only: false });
await refused('an open community has no invitations', 'Anyone can join', () => founder.write(open, 'invite', { ticket: ticketOf(newInvitationKey()), valid_for: DAY }));
finish(founder, stranger, shani, thief);
