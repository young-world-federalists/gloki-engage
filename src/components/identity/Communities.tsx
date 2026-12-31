import React, { useCallback, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, EyeOff, Eye, Users, ScrollText, PlusCircle, Calendar } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchContracts } from '../../store/slices/userSlice';
import { fetchGlokiEngageCommunityDetails } from '../../store/slices/communitiesSlice';
import { communitiesForMode } from '../../services/dataMode';
import { Button, EmptyState, PersonFigure, TwoStatePage } from '../shared';
import { toggleStar, toggleHide, unhide } from '../../store/slices/preferencesSlice';
import { useEventStream } from '../../hooks/useEventStream';
import { intlLocale } from '../../utils/formatDateTime';
import { useI18n } from '../../i18n';
import { isPilot } from '../../appMode';
import CommunitiesDemo from './Communities.demo';
import InviteOnlyNote from '../pilot/join/InviteOnlyNote';
import styles from './Communities.module.scss';

interface CommunitiesProps {
  showHidden?: boolean;
}

const formatCreatedDate = (value: unknown, locale: string): string | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString(intlLocale(locale), { year: 'numeric', month: 'short', day: 'numeric' });
};

/** The real page: the gloki-engage communities this identity holds, read from the network. */
const CommunitiesReal: React.FC<CommunitiesProps> = ({ showHidden = false }) => {
  const { locale, t, tn } = useI18n();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.user);
  const { contracts, loading } = useAppSelector((state) => state.user);
  const { starred, hidden } = useAppSelector((state) => state.preferences);
  const { communityProperties, communityMembers, communityCollaborations, initiativeStages } = useAppSelector(
    (state) => state.communities,
  );

  const communityContracts = useMemo(
    () => communitiesForMode(contracts, false),
    [contracts],
  );

  const handleDeployContract = useCallback(() => {
    if (user.publicKey && user.serverUrl) {
      dispatch(fetchContracts());
    }
  }, [user.publicKey, user.serverUrl, dispatch]);

  useEventStream('deploy_contract', handleDeployContract);

  // Fetch each real community's details (name/description/createdAt) from
  // its actual contract. Membership and initiative counts stay at their
  // graceful zero/empty defaults below — real communities don't have that
  // data yet (member management and initiative creation aren't migrated to
  // the real seam), so there's nothing to fetch for them here.
  // dispatchedRef prevents duplicate in-flight dispatches: a data-only guard
  // would redispatch while the first fetch is still pending.
  const dispatchedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!user.serverUrl || !user.publicKey) return;
    communityContracts.forEach((c) => {
      if (dispatchedRef.current.has(c.id)) return;
      if (communityProperties[c.id]) return;
      dispatchedRef.current.add(c.id);
      dispatch(fetchGlokiEngageCommunityDetails({ serverUrl: user.serverUrl!, publicKey: user.publicKey!, contractId: c.id }));
    });
  }, [user.serverUrl, user.publicKey, communityContracts, communityProperties, dispatch]);

  const handleCommunityClick = (contractId: string) => {
    navigate(`/community/${contractId}`);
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
              <Button variant="secondary" onClick={() => navigate('/identity/communities')}>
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
          // A count that did not load is left out: "0 members" would be a statement, and a false one.
          const membersKnown = Array.isArray(communityMembers[contract.id]);
          const memberCount = membersKnown ? communityMembers[contract.id].length : 0;
          const issuesKnown = communityCollaborations[contract.id] !== undefined;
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
                {membersKnown && <span className={styles.metaItem}><Users size={12} /> {tn('community.members', memberCount, { one: '1 member', other: '{n} members' })}</span>}
                {/* Not in the pilot build: its rounds end in a result. */}
                {!isPilot && issuesKnown && <span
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

      {/* Pilot: a person with no community most often came without an invite. */}
      {isPilot && sortedContracts.length === 0 && !loading && <InviteOnlyNote />}

      {sortedContracts.length === 0 && !loading ? (
        // No community yet: the two ways to get one, as two buttons.
        <EmptyState
          icon={<PersonFigure state="notYet" size={28} />}
          title={t('communities.emptyTitle', 'No communities yet')}
          message={isPilot ? undefined : t('communities.emptyDescription', 'Create or join a community to get started')}
          action={
            <div className={styles.emptyActions}>
              <Button onClick={() => navigate('/create-community')}>
                {t('communities.createCommunity', 'Create a community')}
              </Button>
              {/* Pilot: people join from an invite link (the menu has no join page either). */}
              {!isPilot && (
                <Button variant="secondary" onClick={() => navigate('/identity/join')}>
                  {t('menu.join', 'Join a community')}
                </Button>
              )}
            </div>
          }
        />
      ) : (
        /* Create a community card */
        <button
          className={styles.createCard}
          onClick={() => navigate('/create-community')}
        >
          <PlusCircle size={20} />
          <span>{t('communities.createCommunity', 'Create a community')}</span>
        </button>
      )}

      {!showHidden && hiddenCount > 0 && (
        <button
          className={styles.hiddenToggle}
          onClick={() => navigate('/identity/hidden')}
        >
          {hiddenCount === 1 ? t('communities.hiddenCount.one', '1 hidden community') : t('communities.hiddenCount.many', '{n} hidden communities', { n: hiddenCount })}
        </button>
      )}
    </div>
  );
};

/**
 * /identity/communities and /identity/hidden. Two states per URL
 * (docs/DEMO_MODE.md): the real page, or with ?demo=true the demo variant.
 */
const Communities: React.FC<CommunitiesProps> = (props) => (
  <TwoStatePage real={<CommunitiesReal {...props} />} demo={<CommunitiesDemo {...props} />} />
);

export default Communities;
