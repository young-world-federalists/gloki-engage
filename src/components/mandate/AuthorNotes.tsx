// The top of a result, for its starter and co-authors alone: what the result waits for from them,
// each a way to its place, and a warning when the issue holds so many entries that some readers'
// nodes may not answer with them. What is open is kept in this browser for home
// (services/resultTodo.ts); nothing is read for it.
import React, { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { isDemoDataMode } from '../../services/dataMode';
import { deviceStorage, seenScope } from '../../services/lastSeen';
import { dayOf } from '../../services/pathway/pledges';
import { aimOf, reviewOf, voteClosedAt } from '../../services/pathway/resultDates';
import { keepResultTodo, todoItems, todoText, type TodoItem } from '../../services/resultTodo';
import { COUNT_ID, PLEDGES_ID, REVIEW_ID, pledgeRowId } from './resultIds';
import styles from './result.module.scss';

/** From here on the authors are told: past about 150 comments an unsigned read can fail (docs/SHORT_PATHWAY.md, "Known limits"). */
const MANY_ENTRIES = 120;

interface AuthorNotesProps {
  issueId: string;
  communityId: string;
  data: UseMandateResult;
  pledges: UsePledges;
}

const AuthorNotes: React.FC<AuthorNotesProps> = ({ issueId, communityId, data, pledges: held }) => {
  const { t, tn } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const { record, properties, oldTarget, comments } = data;
  const noAim = useMemo(() => !aimOf(properties) && !oldTarget, [properties, oldTarget]);
  const review = useMemo(
    () => (record ? reviewOf(properties, voteClosedAt(record.closesAt, record.ending?.at ?? null))?.on ?? null : null),
    [properties, record],
  );
  const quietOnes = held.pledges.filter((p) => p.quiet);
  const quiet = quietOnes.length;
  // Pledges that did not load are not "none quiet", but the rest still stands.
  const known = held.isMover && !!record && (held.ready || held.failed);

  useEffect(() => {
    if (known && me) keepResultTodo(seenScope(isDemoDataMode(), me), { issueId, communityId, noAim, review, quiet }, deviceStorage());
  }, [known, me, issueId, communityId, noAim, review, quiet]);

  if (!known) return null;
  const items = todoItems({ noAim, review, quiet }, dayOf(held.now));
  const entries = comments?.length ?? 0;
  if (!items.length && entries <= MANY_ENTRIES) return null;

  const placeOf = (item: TodoItem): string =>
    item.kind === 'aim' ? COUNT_ID : item.kind === 'review' ? REVIEW_ID : quietOnes[0] ? pledgeRowId(quietOnes[0].id) : PLEDGES_ID;
  const go = (e: React.MouseEvent, id: string) => {
    const place = document.getElementById(id);
    if (!place) return;
    // The address stays as it is: its `#` may be the one that brought the reader here.
    e.preventDefault();
    place.scrollIntoView({ block: 'start' });
    place.focus({ preventScroll: true });
  };

  return (
    <div className={`${styles.stack} ${styles.screenOnly}`}>
      {items.length > 0 && (
        <div className={styles.todo}>
          <span id="result-todo" className={styles.fact}>
            {held.starterIsMe ? t('council.r.todo.starter', 'For you as the starter:') : t('council.r.todo.coAuthor', 'For you as co-author:')}
          </span>
          <ul className={styles.todoList} aria-labelledby="result-todo">
            {items.map((item) => (
              <li key={item.kind}>
                <a className={styles.link} href={`#${placeOf(item)}`} onClick={(e) => go(e, placeOf(item))}>{todoText(item, t, tn)}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {entries > MANY_ENTRIES && (
        <p className={styles.note}>
          {t('council.r.many', 'This issue holds {n} entries: causes, comments, pledges and updates. Past about 150, some readers may not be able to load them. A follow-up issue is the way to go on.', { n: entries })}{' '}
          <Link className={styles.inlineLink} to={`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`}>
            {t('council.r.review.followUp', 'Start a follow-up issue')}
          </Link>
        </p>
      )}
    </div>
  );
};

export default AuthorNotes;
