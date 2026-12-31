import React from 'react';
import { Card, Button, Badge, CountryFlag, CountryPresence } from '../shared';
import { Pencil, History } from 'lucide-react';
import { useT } from '../../i18n';
import { relativeTimeKey } from '../../utils/formatTimeAgo';
import { type DigitalAgent } from './agent/digitalAgentStore';
import { initialsOf } from '../../utils/initials';
import { getPersona, DEMO_PARTICIPATION } from '../../services/demo/fixtures/identity';
import { getLanguageNative } from '../../utils/languages';
import { accountKindLabel } from '../onboarding/accountKinds';
import { isDemoDataMode } from '../../services/dataMode';
import { SmartImage } from '../shared/connectivity';
import styles from './DigitalAgentCard.module.scss';

interface Props {
  agent: DigitalAgent;
  onEdit?: () => void;
}

const DigitalAgentCard: React.FC<Props> = ({ agent, onEdit }) => {
  const t = useT();
  const when = (daysAgo: number) => {
    const k = relativeTimeKey(daysAgo * 24 * 60);
    return t(k.key, k.def, k.vars);
  };
  const name = agent.displayName?.trim() || t('agent.unnamed', 'Your profile');
  // Who vouched and the participation list below come from sample people and a
  // sample history (services/demo/fixtures). A real page shows neither: a
  // person's own card must not show vouches or activity they never had.
  // The page's data layer decides, not the flag in the address: the profile page has no
  // demo and ignores the flag.
  const isDemo = isDemoDataMode();
  const voucherCountries = isDemo
    ? agent.vouchedBy.map((k) => getPersona(k)?.country).filter((c): c is string => !!c)
    : [];

  return (
    <Card className={styles.card}>
      <div className={styles.top}>
        <div className={styles.avatar} aria-hidden>
          {agent.photo ? (
            <SmartImage src={agent.photo} alt="" fallbackLabel={agent.displayName} size={64} rounded />
          ) : (
            <span>{initialsOf(agent.displayName)}</span>
          )}
        </div>
        <div className={styles.identity}>
          <h2 className={styles.name}>{name}</h2>
          {agent.country && <CountryFlag code={agent.country} showName />}
          {agent.accountKind && (
            <Badge tone="neutral" size="sm" className={styles.kind}>
              {accountKindLabel(t, agent.accountKind)}
            </Badge>
          )}
          {onEdit && (
            <Button
              className={styles.editBtn}
              variant="ghost"
              size="md"
              leftIcon={<Pencil size={16} />}
              // S43 (critique): 44px target; the sm button is 32px tall.
              onClick={onEdit}
            >
              {t('agent.editProfile', 'Edit profile')}
            </Button>
          )}
        </div>
      </div>

      {(agent.languages?.length ?? 0) > 0 && (
        <div className={styles.langs}>
          {agent.languages.map((code) => (
            <Badge key={code} tone="neutral">
              {getLanguageNative(code)}
            </Badge>
          ))}
        </div>
      )}

      {isDemo && (agent.vouchedBy?.length ?? 0) > 0 && (
        <div className={styles.vouch}>
          <CountryPresence
            countries={voucherCountries}
            size="sm"
            label={t('agent.vouchedBy', 'Vouched by {count}', { count: agent.vouchedBy.length })}
          />
        </div>
      )}

      {/* DEMO_PARTICIPATION is seeded demo history: demo mode only. */}
      {isDemo && <div className={styles.history}>
        <span className={styles.historyTitle}>
          <History size={16} aria-hidden /> {t('agent.activity.title', 'Participation')}
        </span>
        {DEMO_PARTICIPATION.length === 0 ? (
          <p className={styles.historyEmpty}>{t('agent.activity.none', 'No activity yet')}</p>
        ) : (
          <ul className={styles.historyList}>
            {DEMO_PARTICIPATION.map((e, i) => (
              <li key={i} className={styles.historyItem}>
                <span className={styles.historyName}>{t(e.titleKey, e.defaultTitle)}</span>
                <Badge tone="info" size="sm">
                  {t(e.stageKey, e.defaultStage)}
                </Badge>
                <span className={styles.historyWhen}>{when(e.daysAgo)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>}
    </Card>
  );
};

export default DigitalAgentCard;
