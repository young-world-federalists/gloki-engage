// The words a share button sends and shows (PLAN.md 5.5.5): the message from
// services/pathway/messages, filled with what the issue and community say.
import { useI18n, type TFunction } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { useIssueSnapshot } from '../../../hooks/useIssueSnapshot';
import { shareMessage, type ReadyReason, type ShareClose, type ShareInput } from '../../../services/pathway/messages';
import { isShortIssue } from '../../../services/pathway/shortPath';
import type { ShareMessageButtonProps, Step } from '../../../types/pathway';
import { useIssueLink, useMembersOnly } from './shareBasics';

/** What one kind of message needs beyond the issue (each is read only by its kind). */
export interface ShareDetails {
  /** tellMembers, remindPeople: the vote's closing time, formatted. */
  close?: ShareClose | null;
  /** remindPeople at the Vote: ballots so far, of the people who can vote. */
  turnout?: { voted: number; of: number } | null;
  /** remindMover: the mover's first name ('' when they have none). */
  firstName?: string;
  /** remindMover: the step it would move to. */
  next?: Step;
  /** remindMover: why it looks ready. */
  ready?: ReadyReason;
  /** remindMover: they are the only one who can move it. */
  onlyThem?: boolean;
  /** askSeconders: how many more members must second the problem. */
  missing?: number;
}

/** The message in the sender's language, or null where its kind has none at this step. */
export function useShareMessage(props: ShareMessageButtonProps & ShareDetails): { message: string | null; membersOnly: boolean } {
  const { t, tn } = useI18n();
  const snapshot = useIssueSnapshot(props.issueId);
  const community = useAppSelector((s) => String(s.communities.communityProperties[props.communityId]?.name ?? ''));
  const link = useIssueLink(props.issueId, props.communityId);
  // Unknown counts as members-only: the message then names no title.
  const membersOnly = useMembersOnly(props.communityId) !== false;
  const base = { title: snapshot.details?.title ?? '', community, membersOnly, link, short: isShortIssue(snapshot.properties) };
  let input: ShareInput | null;
  switch (props.kind) {
    case 'tellMembers':
      input = { ...base, kind: 'tellMembers', stage: props.stage, close: props.close ?? null };
      break;
    case 'remindPeople':
      input = { ...base, kind: 'remindPeople', stage: props.stage, close: props.close ?? null, turnout: props.turnout ?? null };
      break;
    case 'remindMover':
      input = props.next && props.ready
        ? { ...base, kind: 'remindMover', firstName: props.firstName ?? '', next: props.next, ready: props.ready, onlyThem: props.onlyThem ?? true }
        : null;
      break;
    case 'askSeconders':
      input = props.missing && props.missing > 0 ? { ...base, kind: 'askSeconders', missing: props.missing } : null;
      break;
    default:
      input = { ...base, kind: 'askBackers' };
  }
  return { message: input && base.title ? shareMessage(input, { t, tn }) : null, membersOnly };
}

/** The words of a share button of this kind. */
export function shareLabel(props: Pick<ShareMessageButtonProps, 'kind'> & Pick<ShareDetails, 'firstName'>, t: TFunction): string {
  switch (props.kind) {
    case 'tellMembers':
      return t('pathway.nowNext.tellMembers', 'Tell the members');
    case 'remindMover':
      return props.firstName
        ? t('pathway.nowNext.remindFirst', 'Remind {first}', { first: props.firstName })
        : t('pathway.nowNext.remindMover', "Remind the issue's author");
    case 'remindPeople':
      return t('pathway.nowNext.remindPeople', 'Remind the members');
    case 'askSeconders':
      return t('pathway.nowNext.askSeconders', 'Ask others to second it');
    default:
      return t('pathway.nowNext.askBackers', 'Ask someone to back it');
  }
}
