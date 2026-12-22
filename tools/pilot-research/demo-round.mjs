// The finished sample round of the app's demo (`?demo=true`) as a `RoundExport`
// (dataset.mjs): the same drafts, people and ballots the demo shows when nobody
// has voted or written in it, so the sample dataset and the demo cannot drift
// apart. Members go in as a count; no name and no id of a person comes out.
import { ROUND_TITLE } from '../../src/services/demo/pilot/content.ts';
import { sampleDrafts, sampleRound } from '../../src/services/demo/pilot/sampleRound.ts';
import { DEMO_ROUND } from '../../src/services/demo/pilot/state.ts';

/** The demo's dates move with the clock; a dataset needs one that stays. */
const CLOSES_AT = '2027-05-28T16:00:00Z';

/**
 * @returns {{
 *   data: import('./dataset.mjs').RoundExport,
 *   voters: { approval: number[] | null, quadratic: Record<number, number> | null }[],
 * }} the export, and each voter's two ballots together in the form a research
 *   record holds them (draft ids; drafts without votes left out)
 */
export function demoRound() {
  const round = sampleRound();
  const written = new Map(sampleDrafts().map((d) => [d.id, d]));
  const ids = round.drafts.map((d) => d.id);
  const cast = (method) => round.voters.flatMap((v) => (v[method] ? [v[method]] : []));
  return {
    data: {
      format: 'pilot-round-export',
      v: 1,
      synthetic: true,
      round: { id: DEMO_ROUND.round, title: ROUND_TITLE, decides: round.decides, credits: round.credits, eligible: round.eligible, closesAt: CLOSES_AT },
      drafts: round.drafts.map((d) => ({ ...d, text: written.get(d.id).body })),
      ballots: {
        approval: cast('approval').map((approved) => ids.map((id) => Number(approved.includes(id)))),
        quadratic: cast('quadratic').map((votes) => ids.map((id) => votes[id] ?? 0)),
      },
    },
    voters: round.voters.map(({ approval, quadratic }) => ({
      approval,
      quadratic: quadratic && Object.fromEntries(Object.entries(quadratic).filter(([, votes]) => votes > 0)),
    })),
  };
}
