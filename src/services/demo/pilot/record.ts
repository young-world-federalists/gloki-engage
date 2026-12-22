// The published record in the demo layer (W3). Its reads work signed out and
// in a browser that never opened the demo, as the real ones do: they then
// answer from the finished sample round and store nothing. Implements
// `RecordApi`. No id of a person ever goes into the record.
import { checkLabel, placeCounts, publishedCredits } from '../../pilot/rules.ts';
import type { PublicRecord, PublicResult, RecordRef, RoundRef } from '../../pilot/types.ts';
import { COMMUNITY_NAME } from './content.ts';
import { PEOPLE, nameOf } from './people.ts';
import { creditsOf } from './round.ts';
import {
  BALLOT_LINK, DEMO_RECORD, assertRound, ballotDrafts, ballotLabels, closesAtOf, draftsOfState, isCounted, load, loadPublic,
  resultOfState, update, wait,
  type DemoState,
} from './state.ts';
import { recountState } from './twoBallots.ts';

export async function publishRecord(ref: RoundRef): Promise<RecordRef> {
  assertRound(ref);
  const counted = (s: DemoState) => {
    if (!isCounted(s)) throw new Error('pilot/not-counted: the record can be published after the count');
  };
  const before = load();
  counted(before);
  if (before.published !== null) return DEMO_RECORD;
  await wait(1800);
  update((s, now) => {
    counted(s);
    if (s.published !== null) return;
    // The clock runs on; the phase alone changes.
    s.phase = 'published';
    s.published = now - s.start;
  });
  return DEMO_RECORD;
}

function publishedState(ref: RecordRef): DemoState {
  if (ref.record !== DEMO_RECORD.record) throw new Error(`pilot/not-a-record: the demo has no record ${ref.record}`);
  const s = loadPublic();
  if (s.published === null) throw new Error('pilot/not-published: the sample round is not published in this browser');
  return s;
}

function recordOf(s: DemoState): PublicRecord {
  const onBallot = ballotDrafts(s);
  const roots = new Set(onBallot.map((d) => d.rootId));
  const writers = new Set(draftsOfState(s).filter((d) => roots.has(d.rootId)).map((d) => d.author));

  const choices = new Map(creditsOf(s).map((c) => [c.key, c.choice]));
  const { credits, unlisted } = publishedCredits(PEOPLE.map((p) => ({
    name: nameOf(p), country: p.country, choice: choices.get(p.key), wrote: writers.has(p.key),
  })));

  return {
    v: 1,
    ref: DEMO_RECORD,
    title: s.title,
    brief: s.brief,
    communityName: COMMUNITY_NAME,
    ballot: BALLOT_LINK,
    decides: s.settings.decides,
    closedAt: closesAtOf(s),
    publishedAt: s.start + (s.published ?? 0),
    texts: onBallot.map((d) => ({ id: d.id, title: d.title, body: d.body })),
    credits,
    places: placeCounts(PEOPLE.map((p) => p.country)),
    // Those who asked not to be listed, and those who never said.
    unlisted,
  };
}

export async function readPublicRecord(ref: RecordRef): Promise<PublicRecord> {
  return recordOf(publishedState(ref));
}

export async function readPublicResult(ref: RecordRef): Promise<PublicResult> {
  const s = publishedState(ref);
  const record = recordOf(s);
  const result = resultOfState(s);
  if (!result) throw new Error('pilot/not-counted: the sample round is not counted yet');
  const labels = ballotLabels(s);
  return {
    record,
    result,
    textMatches: Object.fromEntries(record.texts.map((text, i) => [text.id, checkLabel(labels[i], text)])),
    recount: await recountState(s),
  };
}
