// Run: npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openedLinkKind } from './openedLink.ts';

test('an issue, a community and a result are told apart', () => {
  assert.equal(openedLinkKind('/initiative/host/0xa/0xb/0xc', '/'), 'issue');
  assert.equal(openedLinkKind('/community/0xb', '/'), 'community');
  assert.equal(openedLinkKind('/community/0xb/members', '/'), 'community');
  assert.equal(openedLinkKind('/mandate/0xb/0xc', '/'), 'result');
});

test('the app may live under a base path', () => {
  assert.equal(openedLinkKind('/gloki-engage/initiative/h/a/b/c', '/gloki-engage/'), 'issue');
  assert.equal(openedLinkKind('/initiative/h/a/b/c', '/gloki-engage/'), null);
  assert.equal(openedLinkKind('/gloki-engagement/community/x', '/gloki-engage/'), null);
});

test('every other address says nothing', () => {
  for (const path of ['/', '/identity/join', '/stage/vote', '/create-community', '/community', '/community/', '/communityx/1', '/identity/community/1']) {
    assert.equal(openedLinkKind(path, '/'), null, path);
  }
});
