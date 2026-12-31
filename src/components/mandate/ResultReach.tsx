import React, { useId } from 'react';
import { useI18n } from '../../i18n';
import { msgText } from '../../services/pathway/progressMessages';
import { reachLines, type MandateRecord } from '../../services/pathway/mandateRecord';
import { splitLead } from '../../utils/leadText';
import styles from './ResultReach.module.scss';
import CommunityText from '../shared/CommunityText';

interface ResultReachProps {
  record: MandateRecord;
  /** The community's name, as the record's other sentences say it. */
  community: string;
  /** The heading's level: under the page's title (2), or inside a section (3). */
  level?: 2 | 3;
  /** The community: its name in the sentences links to it. */
  communityId?: string;
  /** A members vote: how many of its people are verified (useMandate `verifiedVoters`); null says nothing. */
  verified?: number | null;
}

/**
 * "How far this result reaches" (council plan, December 2026, decision 3): who could vote, how many
 * of them are verified, who did, whether ballots carry names, and that the result is not binding.
 * Built from the record, on every mandate and every vote with no winner. Never folded, and printed.
 * That the software is not audited stands once, at the foot of the result.
 */
const ResultReach: React.FC<ResultReachProps> = ({ record, community, communityId, level = 2, verified = null }) => {
  const { t, tn } = useI18n();
  const id = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section className={styles.reach} aria-labelledby={id} data-pathway="result-reach">
      <Heading id={id} className={styles.heading}>{t('council.a.reachHeading', 'How far this result reaches')}</Heading>
      <ul className={styles.lines}>
        {reachLines(record, { community, verified }).map((m) => {
          // "Who voted: 16." The label in bold ink, so the list can be scanned (26 Dec 2026); the
          // community's name, where a sentence has it, a quiet link (27 Dec 2026).
          const text = msgText(t, tn, m);
          const lead = splitLead(text);
          return (
            <li key={m.key}>
              {lead
                ? <><strong className={styles.lead}>{lead[0]}</strong><CommunityText text={lead[1]} name={community} communityId={communityId} /></>
                : <CommunityText text={text} name={community} communityId={communityId} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default ResultReach;
