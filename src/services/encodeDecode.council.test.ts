import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeCommunityInvitation, encodeCommunityInvitation } from './encodeDecode.ts';

const AGENT = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const COMMUNITY = `0x${'1f'.repeat(31)}a0`;

test('an older packed code comes back whole', () => {
  for (const server of ['https://node1.globaldemocracyinitiative.org', 'http://localhost:2611', 'https://node7.example.org/']) {
    assert.deepEqual(decodeCommunityInvitation(encodeCommunityInvitation(server, AGENT, COMMUNITY)), { server, agent: AGENT, contract: COMMUNITY });
  }
});

test('any other QR code is no invitation', () => {
  for (const text of ['', 'https://example.org', 'WIFI:S:x;T:WPA;P:y;;', `https://example.org/${'a'.repeat(260)}`, '{"server":"x"}']) {
    assert.equal(decodeCommunityInvitation(text), null, text.slice(0, 30));
  }
});
