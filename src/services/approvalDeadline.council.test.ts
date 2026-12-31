// The approval page's time limit. node --test src/services/approvalDeadline.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approveInTime } from './approvalDeadline.ts';
import { errorCode } from './errorText.ts';

// A page as the client treats it: it opens a window at once, and fails once that window is closed.
class Page {
  closed = false;
  answer: (reply: string) => void = () => {};
  close() { this.closed = true; }
}
let page = new Page();
let opened = 0;
const opener = () => { opened += 1; page = new Page(); return page; };
(globalThis as unknown as { window: { open: unknown } }).window = { open: opener };
const approve = () => {
  const mine = (globalThis as unknown as { window: { open: () => Page } }).window.open();
  return new Promise<string>((resolve, reject) => {
    mine.answer = resolve;
    mine.close = () => { mine.closed = true; reject(new Error('the approval window was closed')); };
  });
};
const until = (ms: number) => { const at = Date.now() + ms; return () => at - Date.now(); };
const codeOf = (p: Promise<unknown>) => p.then(() => 'went in', errorCode);

test('after the time is up the page never opens', async () => {
  opened = 0;
  assert.equal(await codeOf(approveInTime(approve, () => 0)), 'too-late');
  assert.equal(opened, 0);
});

test('a page left open is closed when the time runs out, and says it is not known', async () => {
  assert.equal(await codeOf(approveInTime(approve, until(40))), 'time-ran-out');
  assert.equal(page.closed, true);
});

test('a page that cannot be closed does not keep the person waiting', async () => {
  const going = approveInTime(approve, until(30));
  page.close = () => {};
  assert.equal(await codeOf(going), 'time-ran-out');
});

test('an approval in time goes through, and the page is then left alone', async () => {
  const going = approveInTime(approve, until(60));
  page.answer('ok');
  assert.equal(await going, 'ok');
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(page.closed, false);
});

test('the person closing the page is not a time limit, and window.open is as it was', async () => {
  const going = approveInTime(approve, until(5000));
  page.close();
  await assert.rejects(going, /window was closed/);
  assert.equal((globalThis as unknown as { window: { open: unknown } }).window.open, opener);
});

test('the client itself opens its window at once, so the limit reaches the real page', async () => {
  const { approve: clientApprove } = await import('@ouripoupko/ibc');
  const holder = globalThis as unknown as { window: Record<string, unknown> };
  Object.assign(holder.window, { addEventListener: () => {}, removeEventListener: () => {} });
  Object.assign(globalThis, { addEventListener: () => {}, removeEventListener: () => {} });
  const request = { type: 'call', contract: 'I', method: 'allocate', appKey: '0x00' } as Parameters<typeof clientApprove>[1];
  assert.equal(await codeOf(approveInTime(() => clientApprove('https://node.test', request), until(40))), 'time-ran-out');
  assert.equal(page.closed, true);
});
