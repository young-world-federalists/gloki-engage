import React, { useEffect, useState } from 'react';
import { ShieldCheck, Users, Globe } from 'lucide-react';
import { useAppSelector } from '../../store/hooks';
import { useT } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import { Banner, SegmentedControl, type SegmentOption } from '../shared';
import {
  getStagePermissions,
  setStagePermissions,
  DEFAULT_STAGE_PERMISSIONS,
  PIPELINE_STAGES,
  type PipelineStage,
  type StageRule,
} from '../../services/trust';
import styles from './CommunitySettings.module.scss';

const STAGE_LABEL: Record<PipelineStage, string> = {
  problem: 'Problem',
  discussion: 'Causes',
  proposals: 'Solutions',
  vote: 'Vote',
  mandate: 'Mandate',
};

interface Props {
  communityId: string;
}

/**
 * Admin-facing per-stage participation settings. Each pipeline stage gets a rule
 * (Anyone / Members / Verified). Reads + persists through the community contract
 * seam (optimistic with snapshot rollback). In the UI-only demo the current user
 * owns the seeded communities, so we treat them as admin (documented in copy).
 * Permissions gate WHO may act — never how much a vote counts (one person, one vote).
 *
 * Discussion has no row (W3, §5 rule 10): it is a per-post function, not a
 * pipeline stage. Its rule stays at the stored/default value ('members') and
 * still round-trips through the contract unchanged.
 */
const CommunitySettings: React.FC<Props> = ({ communityId }) => {
  const t = useT();
  const fail = useFailure();
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const [perms, setPerms] = useState<Record<PipelineStage, StageRule>>(DEFAULT_STAGE_PERMISSIONS);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    let cancelled = false;
    getStagePermissions({ serverUrl, publicKey, communityId }).then((p) => {
      if (!cancelled) {
        setPerms(p);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [serverUrl, publicKey, communityId]);

  const ruleOptions: SegmentOption<StageRule>[] = [
    { value: 'anyone', label: t('perm.anyone', 'Anyone'), icon: <Globe size={16} /> },
    { value: 'members', label: t('perm.members', 'Members'), icon: <Users size={16} /> },
    { value: 'verified', label: t('perm.verified', 'Verified'), icon: <ShieldCheck size={16} /> },
  ];

  const onChange = async (stage: PipelineStage, rule: StageRule) => {
    if (!serverUrl || !publicKey) return;
    const prev = perms;
    const next = { ...perms, [stage]: rule };
    setPerms(next);
    setSaved(false);
    try {
      await setStagePermissions({ serverUrl, publicKey, communityId }, next);
      setSaved(true);
    } catch (err) {
      setPerms(prev); // rollback (optimistic pattern)
      fail('CommunitySettings', err, 'settings.saveFailed', 'We could not confirm that the rule was changed. {detail}');
    }
  };

  return (
    <div className={styles.container}>
      {/* The section title + lead render in the AppHeader title block (S23). */}
      <Banner tone="info" title={t('settings.adminTitle', 'Rules for everyone')} className={styles.adminBanner}>
        {t(
          'settings.adminBody',
          'These rules apply to everyone in this community. They decide who can take part. Every vote counts the same.',
        )}
      </Banner>

      {!loading &&
        PIPELINE_STAGES.filter((stage) => stage !== 'discussion').map((stage) => (
          <section key={stage} className={styles.stageRow}>
            <div className={styles.stageLabel}>{t(`nav.${stage}`, STAGE_LABEL[stage])}</div>
            <SegmentedControl<StageRule>
              options={ruleOptions}
              value={perms[stage]}
              onChange={(rule) => onChange(stage, rule)}
              fullWidth
              ariaLabel={t('settings.ruleFor', 'Participation rule for {stage}', { stage: t(`nav.${stage}`, STAGE_LABEL[stage]) })}
            />
          </section>
        ))}

      {saved && (
        <p className={styles.saved} role="status">
          {t('settings.saved', 'Saved')}
        </p>
      )}
    </div>
  );
};

export default CommunitySettings;
