import { rules, type Credit, type Draft, type Member, type PublishedCredit } from '../../../services/pilot';

export interface CreditPreview {
  /** The names as `publishRecord` will write them (`rules.publishedCredits`). */
  credits: PublishedCredit[];
  /** Members who chose not to be listed. */
  declined: number;
  /** Members who have not chosen; they are not listed either. */
  pending: number;
}

/** What the published record will say about people. The service resolves it again when it publishes. */
export function previewCredits(members: Member[], choices: Credit[], frozen: Draft[]): CreditPreview {
  const choiceOf = (m: Member) => choices.find((c) => rules.sameAgent(c.agent, m.agent))?.choice;
  const { credits } = rules.publishedCredits(members.map((m) => ({
    name: m.name, country: m.country, choice: choiceOf(m), wrote: frozen.some((d) => rules.sameAgent(d.author, m.agent)),
  })));
  return {
    credits,
    declined: members.filter((m) => choiceOf(m) === 'none').length,
    pending: members.filter((m) => !choiceOf(m)).length,
  };
}
