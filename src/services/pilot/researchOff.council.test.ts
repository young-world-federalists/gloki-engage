// Research stays off on the real network until an approved consent text is in
// the build (docs/PILOT.md, decisions 11 and 12). research.ts and consentText.ts
// are the app's own here; only the data layer and the signed-in person are
// stood in for.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from './real/stubbed.testSupport.ts';
import { approvedConsentVersion, consentIsApproved } from './consentText.ts';
import { newRoundSettings } from './newRound.ts';
import { defaultSettings, parseSettings } from './rules.ts';
import type { BallotReceipt, ResearchConsent, ResearchRecord, Round, RoundRef, RoundSettings } from './types.ts';

let demo = false;
globalThis.localStorage = memoryStorage();
globalThis.sessionStorage = memoryStorage();
const research = await loadStubbed<{
  researchEnabled(round: Pick<Round, 'settings'>): boolean;
  setConsent(ref: RoundRef, consent: ResearchConsent): boolean;
  buildRecord(round: Round, receipts: BallotReceipt[], lang: string, counted: boolean): ResearchRecord | null;
  recordRefusal(round: Round, counted: boolean): string | null;
}>('../research.ts', new URL('./real/x.ts', import.meta.url).href, {
  '/dataMode': { isDemoDataMode: () => demo },
  '/ibc': { currentAgent: () => `0x${'a'.repeat(40)}` },
});

const ref: RoundRef = { server: 'https://node.test', agent: `0x${'b'.repeat(40)}`, community: '0xc', round: '0xround' };
const roundWith = (settings: RoundSettings) => ({ ref, settings: { ...settings, voteCloses: '2026-01-01T00:00:00Z' } }) as Round;
const asking = (consentVersion: string, handover = '') => {
  const settings = newRoundSettings();
  return { ...settings, research: { ...settings.research, consentVersion, handover } };
};

beforeEach(() => {
  demo = false;
  localStorage.clear();
  sessionStorage.clear();
});

// The day an approved text is added, this test and the next are changed with it, on purpose.
test('this build carries no approved text, so a new round asks for none', () => {
  assert.equal(approvedConsentVersion(), '');
  assert.equal(newRoundSettings().research.consentVersion, '');
  assert.deepEqual(newRoundSettings(), defaultSettings('', ''));
});

test('on the real network research is off for every round, whatever its settings say', () => {
  const cases: [string, RoundSettings][] = [
    ['a new round', newRoundSettings()],
    ['the draft', asking('draft-2')],
    ['another draft', asking('draft-demo')],
    ['a version this build does not carry', asking('approved-1')],
    ['a name every object has', asking('constructor')],
    ['an address to hand over to', asking('', 'https://form.example.org')],
    ['a draft and an address', asking('draft-2', 'https://form.example.org')],
  ];
  for (const [what, settings] of cases) {
    const round = roundWith(settings);
    const version = settings.research.consentVersion;
    assert.equal(research.researchEnabled(round), false, what);
    for (const asked of [version, 'draft-2']) {
      assert.equal(research.setConsent(ref, { version: asked, ballots: true, survey: true, decidedAt: null }), false, what);
    }
    assert.equal(research.buildRecord(round, [], 'en', true), null, what);
    assert.equal(research.recordRefusal(round, true), 'off', what);
  }
  assert.equal(localStorage.length + sessionStorage.length, 0, 'nothing is kept');
});

test('the demo shows it, so the check above looks at a gate that can open', () => {
  demo = true;
  assert.equal(research.researchEnabled(roundWith(newRoundSettings())), true);
  assert.equal(research.setConsent(ref, { version: 'draft-2', ballots: true, survey: false, decidedAt: null }), true);
});

test('a new round takes the version only when exactly one text is approved', () => {
  const approved = { status: 'approved' as const };
  const draft = { status: 'draft' as const };
  assert.equal(approvedConsentVersion({}), '');
  assert.equal(approvedConsentVersion({ 'draft-2': draft }), '');
  assert.equal(approvedConsentVersion({ 'draft-2': draft, 'v1': approved }), 'v1');
  assert.equal(approvedConsentVersion({ 'v1': approved, 'v2': approved }), '', 'two: nobody chose between them');
  assert.equal(approvedConsentVersion({ 'draft-3': approved }), '', 'a draft by its name is a draft');
  assert.equal(newRoundSettings('v1').research.consentVersion, 'v1');
  assert.equal(consentIsApproved('v1'), false, 'naming a version does not approve it');
});

test('a round that exists keeps what it was started with', () => {
  assert.equal(parseSettings({ ...defaultSettings('', ''), research: undefined })?.research.consentVersion ?? '', '');
  const stored = defaultSettings('2027-05-24T16:00:00Z', '2027-05-28T16:00:00Z');
  assert.deepEqual(parseSettings(JSON.parse(JSON.stringify(stored))), stored);
});
