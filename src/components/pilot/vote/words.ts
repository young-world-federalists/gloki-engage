import type { TFunction } from '../../../i18n';
import type { BallotKind } from '../../../services/pilot';

export const ballotName = (t: TFunction, kind: BallotKind): string =>
  kind === 'approval' ? t('pilot.vote.kind.approval', 'Approval ballot') : t('pilot.vote.kind.quadratic', 'Quadratic ballot');

export const votesText = (t: TFunction, n: number): string =>
  n === 1 ? t('pilot.vote.votes.one', '1 vote') : t('pilot.vote.votes.many', '{n} votes', { n });

export const creditsText = (t: TFunction, n: number): string =>
  n === 0 ? t('pilot.vote.credits.zero', '0 credits') : n === 1 ? t('pilot.vote.credits.one', '1 credit') : t('pilot.vote.credits.many', '{n} credits', { n });
