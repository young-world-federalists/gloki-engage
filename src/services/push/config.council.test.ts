// A build without the relay's settings has no push notifications at all.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from '../pilot/real/stubbed.testSupport.ts';

let fetched = 0;
globalThis.fetch = (async () => { fetched += 1; return new Response('{}'); }) as typeof fetch;

const front = await loadStubbed<typeof import('./onWrite.ts')>('./onWrite.ts', import.meta.url, {});
const { pushOffered } = await import('./config.ts');

test('nothing is offered or sent without settings', async () => {
  assert.equal(pushOffered(), false);
  const issue = { issueId: `0x${'1'.repeat(64)}`, host: { server: 'https://node.test', agent: '0xa' }, communityId: 'c' };
  front.afterIssueWrite({ ...issue, method: 'set_stage', values: { stage: 'vote' } });
  front.afterIssueCreated(issue);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(fetched, 0);
});
