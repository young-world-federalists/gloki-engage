// Opening solutions in two moves (openSolutions.ts): what is called, and how far it got.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSolutions, openingSoFar } from './openSolutions.ts';
import type { Step } from '../../../types/pathway.ts';

/** A `move` that keeps what it was asked, and throws at `failAt`. */
function recorder(failAt?: Step) {
  const asked: Step[] = [];
  const error = new Error('cancelled');
  const move = (to: Step): Promise<void> => {
    asked.push(to);
    return to === failAt ? Promise.reject(error) : Promise.resolve();
  };
  return { asked, error, move };
}

test('from Problem: both moves, in order', async () => {
  const { asked, move } = recorder();
  assert.deepEqual(await openSolutions(move, 'problem'), { at: 'proposals' });
  assert.deepEqual(asked, ['discussion', 'proposals']);
});

test('the first move refused: the second is never asked for', async () => {
  const { asked, error, move } = recorder('discussion');
  assert.deepEqual(await openSolutions(move, 'problem'), { at: 'problem', error });
  assert.deepEqual(asked, ['discussion']);
});

test('the second move cancelled: half open', async () => {
  const { asked, error, move } = recorder('proposals');
  assert.deepEqual(await openSolutions(move, 'problem'), { at: 'discussion', error });
  assert.deepEqual(asked, ['discussion', 'proposals']);
});

test('finishing: the first move is never made again', async () => {
  const done = recorder();
  assert.deepEqual(await openSolutions(done.move, 'discussion'), { at: 'proposals' });
  assert.deepEqual(done.asked, ['proposals']);
  const failed = recorder('proposals');
  assert.deepEqual(await openSolutions(failed.move, 'discussion'), { at: 'discussion', error: failed.error });
  assert.deepEqual(failed.asked, ['proposals']);
});

test('the second move starts only when the first has ended', async () => {
  const log: string[] = [];
  await openSolutions(async (to) => {
    log.push(`ask ${to}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    log.push(`done ${to}`);
  }, 'problem');
  assert.deepEqual(log, ['ask discussion', 'done discussion', 'ask proposals', 'done proposals']);
});

test('after a window with no answer, the step read says how far the opening got', () => {
  // The first window: nothing is certain. A closed one may have been signed.
  assert.equal(openingSoFar('problem', 'problem', 'problem'), 'same');
  assert.equal(openingSoFar('discussion', 'problem', 'problem'), 'half');
  // The second window, right after the first move.
  assert.equal(openingSoFar('discussion', 'problem', 'discussion'), 'half');
  assert.equal(openingSoFar('proposals', 'problem', 'discussion'), 'open');
  // A node that is behind what this page knows never leads to the first move again.
  assert.equal(openingSoFar('problem', 'problem', 'discussion'), 'unknown');
  // Finishing a half-open issue.
  assert.equal(openingSoFar('discussion', 'discussion', 'discussion'), 'same');
  assert.equal(openingSoFar('proposals', 'discussion', 'discussion'), 'open');
  assert.equal(openingSoFar('problem', 'discussion', 'discussion'), 'unknown');
  for (const from of ['problem', 'discussion'] as const) {
    assert.equal(openingSoFar('vote', from, 'discussion'), 'past');
    assert.equal(openingSoFar('mandate', from, 'discussion'), 'past');
    assert.equal(openingSoFar(null, from, from), 'unknown');
  }
});
