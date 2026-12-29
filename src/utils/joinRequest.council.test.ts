import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentInRequest, letInPath } from './joinRequest.ts';

const BEN = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const ANA = '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359';
const GARDEN = `0x${'1f'.repeat(32)}`;
const CHOIR = `0x${'2e'.repeat(32)}`;
const link = (community: string, agent: string, name = ''): string => `https://app.example.org/gloki${letInPath(community, agent, name)}`;

test('a bare id and a bare link name the person', () => {
  assert.equal(agentInRequest(` ${BEN} `, GARDEN), BEN);
  assert.equal(agentInRequest(link(GARDEN, BEN), GARDEN), BEN);
  assert.equal(agentInRequest(link(GARDEN, BEN, 'Ben Écrit'), GARDEN), BEN);
});

test('the whole message the join page gives is accepted, in each language, as chat apps copy it', () => {
  for (const message of [
    `Hi, it is Ben. Please let me into Garden on Gloki: ${link(GARDEN, BEN, 'Ben')}`,
    `Hi. Please let me into the community on Gloki: ${link(GARDEN, BEN)}`,
    `[29/12/2026, 10:12] Ben: Bonjour, c’est Ben : ${link(GARDEN, BEN, 'Ben')}\nMerci !`,
    `Please let me in (${link(GARDEN, BEN)}).`,
    `I found it on https://example.org/ . ${link(GARDEN, BEN)}`,
    `${link(GARDEN, BEN)} ${link(GARDEN, BEN.toLowerCase())}`,
  ]) assert.equal(agentInRequest(message, GARDEN), BEN, message);
});

test('a message for another community, or with two people in it, lets no one in', () => {
  assert.equal(agentInRequest(`Hi: ${link(CHOIR, BEN)}`, GARDEN), null);
  assert.equal(agentInRequest(`${link(GARDEN, BEN)} ${link(GARDEN, ANA)}`, GARDEN), null);
  assert.equal(agentInRequest(`${link(GARDEN, BEN)} ${link(CHOIR, BEN)}`, GARDEN), null);
});

test('an id among other words, and anything else, is no request', () => {
  for (const text of ['', 'Amina', `Let ${BEN} in`, 'https://', 'https://example.org/?letIn=', link(GARDEN, `0x${'0'.repeat(40)}`), link(GARDEN, BEN.slice(0, 30))]) {
    assert.equal(agentInRequest(text, GARDEN), null, text);
  }
});
