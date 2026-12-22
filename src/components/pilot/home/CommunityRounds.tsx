import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '../../shared';
import { LoadState, Section, useLoad } from '../shared';
import { useT } from '../../../i18n';
import { listRounds, paths } from '../../../services/pilot';
import styles from './RoundHome.module.scss';

/** The rounds of one community, on its page in the pilot build. */
const CommunityRounds: React.FC<{ communityId: string }> = ({ communityId }) => {
  const t = useT();
  const navigate = useNavigate();
  const rounds = useLoad(() => listRounds(communityId), [communityId]);
  return (
    <Section title={t('pilot.home.community.title', 'Rounds')}>
      <LoadState state={rounds}>
        {(all) => (all.length === 0 ? (
          <p className={styles.quiet}>{t('pilot.home.community.none', 'No round has been started in this community yet.')}</p>
        ) : (
          <ul className={styles.cards}>
            {all.map((r) => (
              <Card as="li" key={r.ref.round}>
                <h3 className={styles.cardTitle} dir="auto">{r.title}</h3>
                <Button variant="secondary" onClick={() => navigate(paths.roundPath(r.ref))}>{t('pilot.home.community.open', 'Open the round')}</Button>
              </Card>
            ))}
          </ul>
        ))}
      </LoadState>
    </Section>
  );
};

export default CommunityRounds;
