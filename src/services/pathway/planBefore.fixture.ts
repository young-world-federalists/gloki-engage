// The vote plan's parser as the app had it before members votes (00de447, services/pathway/plan.ts),
// copied unchanged. Used by voters.council.test.ts alone: a page still open from before the change
// must not read a members plan as one of its own.
import type { VoteChange, VotePlanV1, VoteRules } from '../../types/pathway';

const MAX_IDS = 1000;
const MAX_CHANGES = 200;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const isTime = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && Number.isFinite(Date.parse(v));
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** A solution or agent id: a short string with no control characters. */
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && !CONTROL.test(v);

function rulesOf(v: unknown): VoteRules | null {
  if (!isObj(v)) return null;
  const { needsBacker, close, resultsAfterVoting } = v;
  if (typeof needsBacker !== 'boolean' || typeof resultsAfterVoting !== 'boolean') return null;
  if (close !== 'fixed' && close !== 'advisory') return null;
  return { needsBacker, close, resultsAfterVoting };
}

function changeOf(v: unknown): VoteChange | null {
  if (!isObj(v) || !isTime(v.at) || !isId(v.by) || !isTime(v.closesAt)) return null;
  return { at: v.at, by: v.by, closesAt: v.closesAt };
}

function idsOf(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > MAX_IDS || !v.every(isId)) return null;
  return new Set(v).size === v.length ? [...v] : null;
}

export function votePlanOf(v: unknown): VotePlanV1 | null {
  if (!isObj(v) || v.v !== 1) return null;
  const rules = rulesOf(v.rules);
  if (!rules || (v.mode !== 'open' && v.mode !== 'secret')) return null;
  if (v.closesAt !== null && !isTime(v.closesAt)) return null;
  // A fixed close needs its time.
  if (rules.close === 'fixed' && v.closesAt === null) return null;
  if (!isTime(v.setAt) || !isId(v.setBy)) return null;
  if (v.ballotAt !== undefined && !isTime(v.ballotAt)) return null;
  const ballot = idsOf(v.ballot);
  if (!ballot || !Array.isArray(v.leftOff) || v.leftOff.length > MAX_IDS) return null;
  const leftOff: VotePlanV1['leftOff'] = [];
  const seen = new Set(ballot);
  for (const o of v.leftOff) {
    if (!isObj(o) || !isId(o.id) || seen.has(o.id) || (o.why !== 'merged' && o.why !== 'noBacker')) return null;
    seen.add(o.id);
    leftOff.push({ id: o.id, why: o.why });
  }
  if (!Array.isArray(v.changes) || v.changes.length > MAX_CHANGES) return null;
  const changes = v.changes.map(changeOf);
  if (changes.some((c) => c === null)) return null;
  return {
    v: 1,
    mode: v.mode,
    rules,
    closesAt: v.closesAt,
    setAt: v.setAt,
    setBy: v.setBy,
    ballot,
    leftOff,
    ...(v.ballotAt !== undefined ? { ballotAt: v.ballotAt } : {}),
    changes: changes as VoteChange[],
  };
}
