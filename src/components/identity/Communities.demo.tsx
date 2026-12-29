import React, { useCallback, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, EyeOff, Eye, Users, ScrollText, PlusCircle, Calendar } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchContracts } from '../../store/slices/userSlice';
import { fetchCommunityProperties, fetchCommunityMembers, fetchCollaborations, fetchInitiativeStage } from '../../store/slices/communitiesSlice';
import { toggleStar, toggleHide, unhide } from '../../store/slices/preferencesSlice';
import { useEventStream } from '../../hooks/useEventStream';
import { useDemoLink } from '../../hooks/useDemoMode';
import { intlLocale } from '../../utils/formatDateTime';
import { communitiesForMode } from '../../services/dataMode';
import { useI18n } from '../../i18n';
import { isPilot } from '../../appMode';
import { Button, EmptyState } from '../shared';
import styles from './Communities.module.scss';

// DEMO VARIANT of /identity/communities (docs/DEMO_MODE.md): rendered by
// Communities.tsx (TwoStatePage) when the URL has ?demo=true; the wrapper shows
// the demo notice. The seeded demo communities, through the demo layer only. Its store entries are
// keyed by demo ids (`demo-…`), so they never collide with the real page's.
// Links keep ?demo=true. Delete this file once the real page replaces it.

interface CommunitiesProps {
  showHidden?: boolean;
}

const formatCreatedDate = (value: unknown, locale: string): string | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString(intlLocale(locale), { year: 'numeric', month: 'short', day: 'numeric' });
};

const CommunitiesDemo: React.FC<CommunitiesProps> = ({ showHidden = false }) => {
  const { locale, t, tn } = useI18n();
  const navigate = useNavigate();
  const demoLink = useDemoLink();
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.user);
  const { contracts, loading } = useAppSelector((state) => state.user);
  const { starred, hidden } = useAppSelector((state) => state.preferences);
  const { communityProperties, communityMembers, communityCollaborations, initiativeStages } = useAppSelector(
    (state) => state.communities,
  );

  const communityContracts = useMemo(
    () => communitiesForMode(contracts, true),
    [contracts],
  );

  const handleDeployContract = useCallback(() => {
    if (user.publicKey && user.serverUrl) {
      dispatch(fetchContracts());
    }
  }, [user.publicKey, user.serverUrl, dispatch]);

  useEventStream('deploy_contract', handleDeployContract);

  // Fetch properties, members, and collaborations for each community.
  // dispatchedRef prevents duplicate in-flight dispatches: when one fetch's
  // .fulfilled re-runs this effect, sibling fetches may still be pending (data
  // still undefined), so a data-only guard would redispatch them. The ref tracks
  // "already kicked off fetches for this community" regardless of which ones
  // have settled.
  const dispatchedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!user.serverUrl || !user.publicKey) return;
    communityContracts.forEach((c) => {
      if (dispatchedRef.current.has(c.id)) return;
      const needsProps = !communityProperties[c.id];
      const needsMembers = !communityMembers[c.id];
      const needsCollabs = !communityCollaborations[c.id];
      if (!needsProps && !needsMembers && !needsCollabs) return;
      dispatchedRef.current.add(c.id);
      if (needsProps) {
        dispatch(fetchCommunityProperties({ serverUrl: user.serverUrl!, publicKey: user.publicKey!, contractId: c.id }));
      }
      if (needsMembers) {
        dispatch(fetchCommunityMembers({ serverUrl: user.serverUrl!, publicKey: user.publicKey!, contractId: c.id }));
      }
      if (needsCollabs) {
        dispatch(fetchCollaborations({ serverUrl: user.serverUrl!, publicKey: user.publicKey!, contractId: c.id }));
      }
    });
  }, [
    user.serverUrl,
    user.publicKey,
    communityContracts,
    communityProperties,
    communityMembers,
    communityCollaborations,
    dispatch,
  ]);

  // Fetch stage for each initiative so mandate count can be stage-accurate.
  // `stageDispatchedRef` tracks initiatives we have already dispatched for
  // this session — without it, every fulfilled stage fetch would re-run the
  // effect (because `initiativeStages` is in deps) and redispatch reads for
  // every still-pending sibling, producing O(N^2) traffic on large communities.
  const stageDispatchedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!user.serverUrl || !user.publicKey) return;
    communityContracts.forEach((c) => {
      const collabs = communityCollaborations[c.id];
      if (!Array.isArray(collabs)) return;
      collabs.forEach((item) => {
        if (item.type !== 'initiative') return;
        if (initiativeStages[item.id] !== undefined) return;
        if (stageDispatchedRef.current.has(item.id)) return;
        stageDispatchedRef.current.add(item.id);
        dispatch(fetchInitiativeStage({ serverUrl: user.serverUrl!, publicKey: user.publicKey!, initiativeId: item.id }));
      });
    });
  }, [user.serverUrl, user.publicKey, communityContracts, communityCollaborations, initiativeStages, dispatch]);

  const handleCommunityClick = (contractId: string) => {
    navigate(demoLink(`/community/${contractId}`));
  };

  const sortedContracts = useMemo(() => {
    const list = showHidden
      ? communityContracts.filter((c) => hidden.includes(c.id))
      : communityContracts.filter((c) => !hidden.includes(c.id));

    return list.sort((a, b) => {
      const aStarred = starred.includes(a.id);
      const bStarred = starred.includes(b.id);
      if (aStarred && !bStarred) return -1;
      if (!aStarred && bStarred) return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [communityContracts, starred, hidden, showHidden]);

  const hiddenCount = communityContracts.filter((c) => hidden.includes(c.id)).length;

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingState}>
          <div className={styles.spinner}></div>
          <p className={styles.text}>{t('communities.loading', 'Loading communities…')}</p>
        </div>
      </div>
    );
  }

  if (showHidden) {
    return (
      <div className={styles.container}>
        {/* The title and the back arrow render in the AppHeader (D3). */}
        {sortedContracts.length === 0 ? (
          <EmptyState
            compact
            title={t('communities.hiddenEmpty', 'No hidden communities.')}
            action={
              <Button variant="secondary" onClick={() => navigate(demoLink('/identity/communities'))}>
                {t('communities.backToList', 'Back to communities')}
              </Button>
            }
          />
        ) : (
          <div className={styles.grid}>
            {sortedContracts.map((contract) => (
              <div key={contract.id} className={`${styles.card} ${styles.hiddenCard}`}>
                <h2 className={styles.cardName}>{contract.name || t('communities.communityFallback', 'Community')}</h2>
                <button
                  type="button"
                  className={styles.unhideBtn}
                  onClick={() => dispatch(unhide(contract.id))}
                  title={t('communities.show', 'Show {name}', { name: contract.name || t('communities.communityFallback', 'Community') })}
                  aria-label={t('communities.show', 'Show {name}', { name: contract.name || t('communities.communityFallback', 'Community') })}
                >
                  <Eye size={18} strokeWidth={2.25} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* The title renders in the AppHeader block (D3); the description leads the content. */}
      <div className={styles.pageHeader}>
        <p className={styles.pageDescription}>
          {t('communities.description', "Star a community to keep it at the top. Hide the ones you do not need.")}
        </p>
      </div>

      <div className={styles.grid}>
        {sortedContracts.map((contract) => {
          const isStarred = starred.includes(contract.id);
          const name = contract.name || t('communities.communityFallback', 'Community');
          const props = communityProperties[contract.id] || {};
          const description = props.description || '';
          const memberCount = Array.isArray(communityMembers[contract.id]) ? communityMembers[contract.id].length : 0;
          const collaborations = communityCollaborations[contract.id] || [];
          // Separate truly-in-mandate from initiatives whose stage lookup
          // failed (`_unknown`, e.g. old contracts or transient errors).
          // Treating `_unknown` as "not mandate" silently undercounts — show
          // it as an explicit "unresolved" hint instead.
          const initiatives = collaborations.filter((c) => c.type === 'initiative');
          const mandateCount = initiatives.filter(
            (c) => initiativeStages[c.id] === 'mandate',
          ).length;
          const unresolvedCount = initiatives.filter(
            (c) => initiativeStages[c.id] === '_unknown',
          ).length;
          const createdDate = props.createdAt ? formatCreatedDate(props.createdAt, locale) : null;
          return (
            // The card is a plain box. Its one way in is the title button, whose
            // ::after covers the card; Star and Hide are separate buttons above it,
            // so Enter or Space on them stars or hides and never opens the community.
            <div key={contract.id} className={styles.card}>
              <div className={styles.cardTop}>
                <h2 className={styles.cardName}>
                  <button
                    type="button"
                    className={styles.cardOpen}
                    onClick={() => handleCommunityClick(contract.id)}
                  >
                    {name}
                  </button>
                </h2>
                <div className={styles.cardActions}>
                  <button
                    type="button"
                    className={`${styles.starBtn} ${isStarred ? styles.starBtnActive : ''}`}
                    onClick={() => dispatch(toggleStar(contract.id))}
                    aria-pressed={isStarred}
                    title={isStarred ? t('communities.unstar', 'Unstar') : t('communities.star', 'Star')}
                    aria-label={isStarred ? t('communities.unstarNamed', 'Unstar {name}', { name }) : t('communities.starNamed', 'Star {name}', { name })}
                  >
                    <Star size={18} strokeWidth={2.25} fill={isStarred ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className={styles.hideBtn}
                    onClick={() => dispatch(toggleHide(contract.id))}
                    title={t('communities.hide', 'Hide {name}', { name })}
                    aria-label={t('communities.hide', 'Hide {name}', { name })}
                  >
                    <EyeOff size={18} strokeWidth={2.25} />
                  </button>
                </div>
              </div>
              {description && <p className={styles.cardDescription}>{description}</p>}
              <div className={styles.cardMeta}>
                <span className={styles.metaItem}><Users size={12} /> {tn('community.members', memberCount, { one: '1 member', other: '{n} members' })}</span>
                {/* Not in the pilot build: its rounds end in a result. */}
                {!isPilot && <span
                  className={styles.metaItem}
                  title={unresolvedCount > 0 ? (unresolvedCount === 1 ? t('communities.unresolvedTitle.one', "1 issue did not load and is not counted") : t('communities.unresolvedTitle.many', "{n} issues did not load and are not counted", { n: unresolvedCount })) : undefined}
                >
                  <ScrollText size={12} /> {tn('communities.mandates', mandateCount, { one: '1 mandate', other: '{n} mandates' })}
                  {unresolvedCount > 0 && <span className={styles.metaItemHint}> · {tn('communities.unresolved', unresolvedCount, { one: '{n} not loaded', other: '{n} not loaded' })}</span>}
                </span>}
                {createdDate && (
                  <span className={styles.metaItem}><Calendar size={12} /> {createdDate}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create a community card */}
      <button
        className={styles.createCard}
        onClick={() => navigate(demoLink('/create-community'))}
      >
        <PlusCircle size={20} />
        <span>{t('communities.createCommunity', 'Create a community')}</span>
      </button>

      {sortedContracts.length === 0 && !loading && (
        <div className={styles.emptyState}>
          <h3 className={styles.title}>{t('communities.emptyTitle', 'No communities yet')}</h3>
          <p className={styles.description}>{t('communities.emptyDescription', 'Create or join a community to get started')}</p>
        </div>
      )}

      {!showHidden && hiddenCount > 0 && (
        <button
          className={styles.hiddenToggle}
          onClick={() => navigate(demoLink('/identity/hidden'))}
        >
          {hiddenCount === 1 ? t('communities.hiddenCount.one', '1 hidden community') : t('communities.hiddenCount.many', '{n} hidden communities', { n: hiddenCount })}
        </button>
      )}
    </div>
  );
};

export default CommunitiesDemo;
