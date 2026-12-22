import { rules, type Credit, type Draft, type Member, type PublishedCredit } from '../../../services/pilot';

/** A country is shown beside a listed name only when this many listed people share it. */
const SMALLEST_COUNTRY = 3;

export interface CreditPreview {
  /** The names as `publishRecord` will write them (src/services/pilot/real/record.ts, `creditsOf`). */
  credits: PublishedCredit[];
  /** Members who chose not to be listed. */
  declined: number;
  /** Members who have not chosen; they are not listed either. */
  pending: number;
}

/** What the published record will say about people. The service resolves it again when it publishes. */
export function previewCredits(members: Member[], choices: Credit[], frozen: Draft[]): CreditPreview {
  const choiceOf = (m: Member) => choices.find((c) => rules.sameAgent(c.agent, m.agent))?.choice;
  const listed = members.flatMap((m) => {
    const choice = choiceOf(m);
    if (!choice || choice === 'none') return [];
    const name = choice === 'full' ? m.name : choice === 'first' ? m.name.split(/\s+/)[0] : '';
    return [{ name: name || null, country: m.country || null, wrote: frozen.some((d) => rules.sameAgent(d.author, m.agent)) }];
  });
  const sharing = (country: string | null) => listed.filter((c) => c.country === country).length;
  const order = (c: PublishedCredit) => `${c.wrote ? 0 : 1}${c.name === null ? 1 : 0}${c.name ?? c.country ?? ''}`;
  return {
    credits: listed
      .map((c) => ({ ...c, country: c.country && sharing(c.country) >= SMALLEST_COUNTRY ? c.country : null }))
      .sort((a, b) => order(a).localeCompare(order(b))),
    declined: members.filter((m) => choiceOf(m) === 'none').length,
    pending: members.filter((m) => !choiceOf(m)).length,
  };
}
