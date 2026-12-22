import { rules, type CreditChoice, type Member, type PublishedCredit } from '../../../services/pilot';

/** What the rule prints for one member's choice, among all members; null when they are not listed. */
export function creditFor(members: Member[], agent: string | null | undefined, choice: CreditChoice | null): PublishedCredit | null {
  // Only this member is given a choice, so only their entry comes back; the places are counted from everyone.
  const { credits } = rules.publishedCredits(members.map((m) => ({
    name: m.name, country: m.country, choice: rules.sameAgent(m.agent, agent) ? choice ?? undefined : undefined, wrote: false,
  })));
  return credits[0] ?? null;
}
