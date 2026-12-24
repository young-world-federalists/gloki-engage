// "Can move this issue on: {names}" (PLAN.md 5.2 W1-B, AddMoverSheet): shown
// to everyone once the starter added someone who can move the issue on.
// W2-1 places it (in "About this issue").
import { useI18n } from '../../../i18n';
import { useIssueMoverDetail } from '../../../hooks/useIssueMovers';
import styles from './nowNext.module.scss';

export interface MoversLineProps {
  issueId: string;
}

export default function MoversLine({ issueId }: MoversLineProps) {
  const { t } = useI18n();
  const { roles, names } = useIssueMoverDetail(issueId);
  if (!roles || roles.coAuthors.length === 0 || !names) return null;
  return <p className={styles.status}>{t('pathway.nowNext.movers', 'Can move this issue on: {names}', { names })}</p>;
}
