// The published record in the demo layer (W3). Its reads work signed out and
// in a browser that never opened the demo, as the real ones do: they then
// answer from the finished sample round and store nothing. Implements
// `RecordApi`. No id of a person ever goes into the record.
import { checkLabel, placeCounts } from '../../pilot/rules.ts';
import type { PublicRecord, PublicResult, PublishedCredit, RecordRef, RoundRef } from '../../pilot/types.ts';
import { COMMUNITY_NAME } from './content.ts';
import { PEOPLE, nameOf, personOf } from './people.ts';
import { creditsOf } from './round.ts';
import {
  BALLOT_LINK, DEMO_RECORD, assertRound, ballotDrafts, ballotLabels, closesAtOf, draftsOfState, loadPublic, resultOfState, update,
  type DemoState,
} from './state.ts';
import { recountState } from './twoBallots.ts';

export async function publishRecord(ref: RoundRef): Promise<RecordRef> {
  assertRound(ref);
  update((s, now) => {
    if (s.phase !== 'result') throw new Error('pilot/not-counted: the record can be published after the count');
    s.published ??= now - s.start;
  });
  return DEMO_RECORD;
}

function publishedState(ref: RecordRef): DemoState {
  const s = ref.record === DEMO_RECORD.record ? loadPublic() : null;
  if (!s || s.published === null) throw new Error(`pilot/not-published: the demo has no published record ${ref.record}`);
  return s;
}

function recordOf(s: DemoState): PublicRecord {
  const onBallot = ballotDrafts(s);
  const roots = new Set(onBallot.map((d) => d.rootId));
  const writers = new Set(draftsOfState(s).filter((d) => roots.has(d.rootId)).map((d) => d.author));

  const listed = creditsOf(s).filter((c) => c.choice !== 'none').map(({ key, choice }) => ({ key, choice, person: personOf(key) }));
  const places = placeCounts(listed.map((c) => c.person?.country ?? ''));
  // Someone who asked for their country alone is not singled out by it.
  const shown = new Set(places.filter((p) => p.kind === 'country').map((p) => p.code));
  const credits: PublishedCredit[] = listed.map(({ key, choice, person }) => {
    const country = person?.country ?? null;
    return {
      name: !person || choice === 'country' ? null : choice === 'first' ? person.firstName : nameOf(person),
      country: choice === 'country' && !shown.has(country ?? '') ? null : country,
      wrote: writers.has(key),
    };
  });
  // By name, so the order says nothing about who the unnamed are.
  credits.sort((a, b) => Number(b.wrote) - Number(a.wrote) || Number(!a.name) - Number(!b.name)
    || (a.name ?? '').localeCompare(b.name ?? '', 'en') || (a.country ?? 'ZZ').localeCompare(b.country ?? 'ZZ', 'en'));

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
    places,
    // Those who asked not to be listed, and those who never said.
    unlisted: PEOPLE.length - listed.length,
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
