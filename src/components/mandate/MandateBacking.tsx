import React from 'react';
import { ChevronDown } from 'lucide-react';
import ErrorBoundary from '../shared/ErrorBoundary';
import ConvictionStaking from '../collaboration/flows/voting/ConvictionStaking';
import StageGate from '../community/StageGate';
import { useI18n } from '../../i18n';
import { useOrganization } from '../../hooks/useOrganization';
import { useDemoMode } from '../../hooks/useDemoMode';
import { useMandateBacking } from '../../hooks/useMandateBacking';
import { BACKERS, BACKING_RULE } from '../../services/pathway/mandateRecord';
import { msgText } from '../../services/pathway/progressMessages';
import styles from './MandateBacking.module.scss';

interface MandateBackingProps {
  /** The issue's contract id: the mandate route's `:mandateId`. */
  mandateId: string;
  /** Owning community: the same stage permissions the issue page applies. */
  communityId: string;
  /** Demo page: the live count of people backing it, read by the page. */
  backers?: number;
  /** Demo page: the conviction control is open. */
  expanded?: boolean;
  onToggle?: () => void;
}

/**
 * Backing a mandate without leaving it. A real page counts people (W1-G): the count and its
 * rule for everyone who can read the mandate, the button behind the stage's gate. A demo page
 * keeps the conviction control, folded until asked for.
 */
const MandateBacking: React.FC<MandateBackingProps> = (props) => {
  const demo = useDemoMode();
  return demo ? <DemoBacking {...props} /> : <RealBacking {...props} />;
};

const RealBacking: React.FC<MandateBackingProps> = ({ mandateId, communityId }) => {
  const { t, tn } = useI18n();
  const { isOrganization } = useOrganization();
  const { backing } = useMandateBacking(mandateId);
  return (
    <section className={styles.backing} aria-labelledby="backing-heading">
      <h2 id="backing-heading" className={styles.heading}>{t('pathway.mandate.backingHeading', 'Backing')}</h2>
      {backing && <p className={styles.count}>{msgText(t, tn, BACKERS(backing.count))}</p>}
      <p className={styles.intro}>{msgText(t, tn, BACKING_RULE())}</p>
      {isOrganization ? (
        <p className={styles.orgNote}>
          {t('mandate.backing.orgNote', 'Backing is for people. An organisation’s answer to a mandate works in the demo only for now.')}
        </p>
      ) : (
        <ErrorBoundary fallbackMessage={t('mandate.stakeError', 'Backing did not load. This error does not change what you saved before.')}>
          {/* The issue page gates the same act (stage "mandate"): so does this page. */}
          <StageGate communityId={communityId} issueId={mandateId} stage="mandate">
            <ConvictionStaking
              instanceId={`${mandateId}_conviction`}
              parentContractId={mandateId}
              stageKey="convictionContractId"
              summary={false}
            />
          </StageGate>
        </ErrorBoundary>
      )}
    </section>
  );
};

/**
 * The demo's control mounts only once opened, and that is load-bearing: `useFlowContract`
 * deploys a demo sub-contract when the issue has none, so reading the mandate must not mount it.
 */
const DemoBacking: React.FC<MandateBackingProps> = ({ mandateId, communityId, backers, expanded = false, onToggle }) => {
  const { t, locale } = useI18n();
  const { isOrganization } = useOrganization();
  const panelId = 'mandate-backing-panel';

  return (
    <section className={styles.backing} aria-labelledby="backing-heading">
      <h2 id="backing-heading" className={styles.heading}>{t('mandate.backing.title', 'Back this mandate')}</h2>
      {/* The number stays visible while the control folds. */}
      {typeof backers === 'number' && (
        <p className={styles.count}>
          {t('mandate.backing.count', 'People backing this mandate: {n}', { n: backers.toLocaleString(locale) })}
        </p>
      )}
      {isOrganization ? (
        <p className={styles.orgNote}>
          {t('mandate.backing.orgNote', 'Backing is for people. An organisation’s answer to a mandate works in the demo only for now.')}
        </p>
      ) : (
        <>
          <p className={styles.intro}>
            {t(
              'mandate.backing.intro',
              'Backing is how people keep standing behind a mandate after the vote. The longer you keep backing it, the more your support counts, up to a limit.',
            )}
          </p>
          <button type="button" className={styles.toggle} aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>
            {expanded ? t('mandate.backing.hide', 'Hide backing') : t('mandate.backing.show', 'Add or change your backing')}
            <ChevronDown size={18} aria-hidden className={`${styles.chevron}${expanded ? ` ${styles.chevronOpen}` : ''}`} />
          </button>
          <div id={panelId} className={styles.panel} hidden={!expanded}>
            {expanded && (
              <ErrorBoundary fallbackMessage={t('mandate.stakeError', 'Backing did not load. This error does not change what you saved before.')}>
                <StageGate communityId={communityId} stage="mandate">
                  <ConvictionStaking
                    instanceId={`${mandateId}_conviction`}
                    parentContractId={mandateId}
                    stageKey="convictionContractId"
                  />
                </StageGate>
              </ErrorBoundary>
            )}
          </div>
        </>
      )}
    </section>
  );
};

export default MandateBacking;
