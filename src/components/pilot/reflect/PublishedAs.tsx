import React from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listCredits, listMembers, paths, readPublicRecord, rules, type RecordRef } from '../../../services/pilot';
import { useAppSelector } from '../../../store/hooks';
import { LoadState, useLoad } from '../shared';
import CreditEntry from './CreditEntry';
import NameStays from './NameStays';
import { creditFor } from './creditFor';
import styles from './reflect.module.scss';

/**
 * How this person stands on the published result, with the way to it. For
 * every place that offered the naming choice before the record was published.
 */
const PublishedAs: React.FC<{ record: RecordRef }> = ({ record }) => {
  const t = useT();
  const { ref } = useRound();
  const agent = useAppSelector((s) => s.user.publicKey);
  const state = useLoad(async () => {
    const [members, credits, published] = await Promise.all([listMembers(ref), listCredits(ref), readPublicRecord(record)]);
    const choice = credits.find((c) => rules.sameAgent(c.agent, agent))?.choice ?? null;
    const credit = creditFor(members, agent, choice);
    // The record is frozen, the lists are not: only an entry that is really on it is shown as this person's.
    const onIt = !!credit && published.credits.some((c) => c.name === credit.name && c.country === credit.country && c.region === credit.region);
    return { choice, credit, onIt };
  }, [ref, agent, record.server, record.agent, record.record]);

  return (
    <div className={styles.stack}>
      <LoadState state={state}>
        {({ choice, credit, onIt }) => (credit && onIt ? (
          <>
            <p className={styles.text}>{t('pilot.reflect.published.listed', 'The result is published, so this can no longer be changed. You are listed like this:')}</p>
            <p className={styles.text}><CreditEntry credit={credit} /></p>
            {credit.name && <NameStays published />}
          </>
        ) : (
          <p className={styles.text}>
            {credit
              ? t('pilot.reflect.published.other', 'The result is published, so this can no longer be changed. The page keeps the choices as they were when it was published.')
              : choice === 'none'
                ? t('pilot.reflect.credit.publishedNone', 'The result is published. You asked not to be listed, so your name is not on it.')
                : t('pilot.reflect.credit.publishedUnset', 'The result is published. You had not chosen how to be named, so your name is not on it.')}
          </p>
        ))}
      </LoadState>
      <Link className={styles.link} to={paths.publicResultPath(record)}>{t('pilot.reflect.published.open', 'Open the public result')}</Link>
    </div>
  );
};

export default PublishedAs;
