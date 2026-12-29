// A second press after a lost answer makes no second pledge, update, change or note (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newFollowUp } from './pathway/followUps.ts';
import { PLEDGE_UPDATE, idsSaying, type IssueComment } from './pathway/pledges.ts';
import { NotSent, sendOnce, settlePress, type Sent } from './sendOnce.ts';

const lostAnswer = () => new Error('no result for request 1');
const blocked = () => Object.assign(new Error('blocked'), { code: 'blocked' });
const FAST = { pausesMs: [] };
// Each failed look is written to the console.
console.error = () => {};

/** An issue on a node, and a form that presses "Send" on it with a fault of the test's choosing. */
function form(there: string[] = []) {
  const ledger = there.map((value, i) => ({ id: `old${i}`, value }));
  let kept: Sent | null = null;
  let writes = 0;
  const press = async (value: string, o: { fault?: Error; lands?: boolean; readsWork?: boolean } = {}): Promise<string> => {
    const page = [...ledger];
    try {
      await sendOnce({
        value,
        kept,
        keep: (sent) => { kept = sent; },
        onPage: () => page.filter((c) => c.value === value).map((c) => c.id),
        read: async () => {
          if (o.readsWork === false) throw new Error('timed out');
          return ledger.filter((c) => c.value === value).map((c) => c.id);
        },
        send: async () => {
          writes++;
          if (o.lands ?? !o.fault) ledger.push({ id: `n${writes}`, value });
          if (o.fault) throw o.fault;
        },
      }, FAST);
      return 'saved';
    } catch (err) {
      assert.ok(err instanceof NotSent);
      return err.settled.state;
    }
  };
  return { press, ledger, kept: () => kept, writes: () => writes };
}

test('the answer is lost and the pledge is there: it counts as sent', async () => {
  const f = form();
  assert.equal(await f.press('p', { fault: lostAnswer(), lands: true }), 'saved');
  assert.equal(f.ledger.length, 1);
  assert.equal(f.kept(), null);
});

test('nobody knows: the second press looks first, and sends nothing', async () => {
  const f = form();
  assert.equal(await f.press('p', { fault: lostAnswer(), lands: true, readsWork: false }), 'unknown');
  assert.equal(await f.press('p', { readsWork: false }), 'unknown');
  assert.equal(await f.press('p'), 'saved');
  assert.equal(f.writes(), 1);
  assert.equal(f.ledger.length, 1);
});

test('a blocked second press does not forget the first', async () => {
  const f = form();
  // Not there when it is looked for: a slow node saves it only after the second press.
  assert.equal(await f.press('p', { fault: lostAnswer(), lands: false }), 'notSaved');
  assert.equal(await f.press('p', { fault: blocked() }), 'notSaved');
  f.ledger.push({ id: 'late', value: 'p' });
  assert.equal(await f.press('p'), 'saved');
  assert.equal(f.ledger.length, 1);
});

test('a write that certainly did not happen is sent at the next press, without a look', async () => {
  const f = form();
  assert.equal(await f.press('p', { fault: blocked(), readsWork: false }), 'notSaved');
  assert.equal(f.kept(), null);
  assert.equal(await f.press('p', { readsWork: false }), 'saved');
  assert.equal(f.ledger.length, 1);
});

test('the same words as an earlier update are a new one, and other words are too', async () => {
  const f = form(['Still under way']);
  assert.equal(await f.press('Still under way', { fault: lostAnswer(), lands: false }), 'notSaved');
  assert.equal(await f.press('Still under way'), 'saved');
  assert.equal(f.ledger.length, 2);
  assert.equal(await f.press('a', { fault: lostAnswer(), lands: true, readsWork: false }), 'unknown');
  assert.equal(await f.press('b'), 'saved');
  assert.equal(f.ledger.length, 4);
});

test('only the same words by the same person in the same place are the lost one', () => {
  const c = (id: string, o: Partial<IssueComment> = {}): IssueComment =>
    ({ id, author: '0xAb', text: 'x', parentId: '1', at: 1, category: PLEDGE_UPDATE, deleted: false, ...o });
  const all = [c('mine'), c('other', { author: '0xCd' }), c('elsewhere', { parentId: '2' }), c('words', { text: 'y' }), c('gone', { deleted: true }), c('kind', { category: 'pledge-change' })];
  assert.deepEqual(idsSaying(all, { by: '0xab', category: PLEDGE_UPDATE, parentId: '1', value: 'x' }), ['mine']);
});

test('news: a lost answer, then a blocked window, then posted: one note', async () => {
  // FollowUps.post's order of calls. The note's time is what makes a second send write over the first.
  const store: Record<string, string> = {};
  let at: number | null = null;
  let clock = Date.parse('2026-12-29T10:00:00Z');
  const press = async (fault: Error | null, lands: boolean, readsWork: boolean): Promise<string> => {
    const sentBefore = at !== null;
    const when = new Date(at ?? clock);
    at = when.getTime();
    clock += 60_000;
    const note = newFollowUp('Sent to the council', '0xabc', when);
    assert.ok(note.ok);
    if (lands) store[note.key] = note.value;
    if (fault) {
      const { settled, mayBeThere } = await settlePress(fault, async () => {
        if (!readsWork) throw new Error('timed out');
        return store[note.key];
      }, sentBefore, FAST);
      if (settled.state !== 'saved') {
        if (!mayBeThere) at = null;
        return settled.state;
      }
    }
    at = null;
    return 'posted';
  };
  assert.equal(await press(lostAnswer(), true, false), 'unknown');
  assert.equal(await press(blocked(), false, false), 'unknown');
  // The reads are back: the note is found, and the blocked press is no "not posted".
  assert.equal(await press(blocked(), false, true), 'posted');
  assert.equal(Object.keys(store).length, 1);
  // With nothing sent before, a certain "no" keeps nothing.
  assert.equal(await press(blocked(), false, false), 'notSaved');
  assert.equal(at, null);
});
