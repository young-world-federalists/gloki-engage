import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import StageGate from '../../community/StageGate';
import MandateStage from '../../stages/MandateStage';
import JourneyRecap from '../../mandate/JourneyRecap';
import { useMandateJourney, type UseMandateJourneyResult } from '../useMandateJourney';
import { useT } from '../../../i18n';
import styles from './MandateEngage.module.scss';
import { bareTitle } from '../../../utils/bareTitle';

interface MandateEngageProps {
  /** The initiative contract id — the shared parent contract. */
  initiativeId: string;
  /** Hosting community — gates the conviction staking via {@link StageGate}. */
  communityId: string;
  /**
   * Render JourneyRecap's own "View the published mandate" button. Default `true`
   * for standalone use (the InitiativeStagePanel mandate branch, which has no card
   * shell). The shared `InitiativeStageCard` appends its own blue Open button, so
   * `MandateActivityCard` passes `false` to avoid a duplicate CTA.
   */
  showViewMandate?: boolean;
  /**
   * The journey, when the caller has read it already (the community card reads it for its
   * collapsed line and its open button); this panel then reads nothing itself.
   */
  journey?: UseMandateJourneyResult;
}

/**
 * The Mandate stage's **Engage** slot, rendered inside the shared
 * `InitiativeStageCard`. Mandate is the LAST pipeline stage — there is no
 * "advance" control. It carries the journey recap (the whole arc culminating in
 * the published mandate, data via {@link useMandateJourney}) plus the real
 * mandate ACTION: time-weighted conviction staking ({@link MandateStage} →
 * `ConvictionStaking`), gated by the community's per-stage trust rule
 * ({@link StageGate}).
 *
 * NOTE (spec discrepancy): spec §3 calls Mandate "read-only", but the live
 * mandate participation is conviction/commitment staking. We KEEP it — dropping
 * it would remove the only commitment control. Flagged for the product owner.
 *
 * A vote that ended with no winner (a tie, nobody voted, no hearts given) publishes no
 * mandate: then there is nothing to back and no published mandate to open, and the recap
 * says why.
 */
const MandateEngage: React.FC<MandateEngageProps> = ({
  initiativeId,
  communityId,
  showViewMandate = true,
  journey,
}) => {
  const navigate = useNavigate();
  const t = useT();
  // An empty id reads nothing: the caller's journey is used instead.
  const own = useMandateJourney(journey ? '' : initiativeId);
  const { problemUp, discussion, proposals, vote, loaded } = journey ?? own;

  // Known only once the vote's summary is read. Nothing to back shows before that; a
  // summary that cannot be read leaves the backing as before.
  const noWinner = !!vote && !vote.winnerText;
  const showBacking = loaded && !noWinner;
  // A tie has no winner: name the solutions that share first place, as the mandate page does.
  const tied = (vote?.tied ?? []).map(bareTitle);
  const tieLine = tied.length > 1
    ? t('mandate.tied', 'Tied: {a} and {b}', { a: tied.slice(0, -1).join(', '), b: tied[tied.length - 1] })
    : null;

  return (
    <div className={styles.engage}>
      {/* Mandate identity, mirroring the published-mandate hero (S23): the same
          "Gloki Mandate" label + the winning solution as the title, so arriving
          here from the mandate page's "Back this mandate" clearly lands on the
          SAME mandate (the card headline shows the problem, not the mandate). The
          winner text comes from the read-only journey read — no extra contract. */}
      {vote?.winnerText ? (
        <div className={styles.mandateSummary}>
          <span className={styles.brand}>
            <ShieldCheck size={14} aria-hidden />
            {t('mandate.card.brand', 'Mandate')}
          </span>
          <p className={styles.mandateTitle}>{vote.winnerText}</p>
        </div>
      ) : tieLine && (
        <p className={styles.mandateTitle}>{tieLine}</p>
      )}

      <JourneyRecap
        problemUp={problemUp}
        discussion={discussion}
        proposals={proposals}
        vote={vote}
        onViewMandate={
          showViewMandate ? () => navigate(`/mandate/${communityId}/${initiativeId}`) : undefined
        }
      />

      {/* No mandate, nothing to back. */}
      {showBacking && (
        <StageGate communityId={communityId} stage="mandate">
          <MandateStage initiativeId={initiativeId} variant="dashboard" />
        </StageGate>
      )}
    </div>
  );
};

export default MandateEngage;
