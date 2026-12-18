import { useCallback, useEffect, useState } from 'react';
import { useAppSelector } from '../store/hooks';
import { secretVoteOffered } from '../services/secretVote';
import { ensureBallotPaper, paperPlace, readPapers, type CommunityPapers, type PaperPlace } from '../services/contracts/secretBallot';

export interface BallotPaperState {
  /** Where the member's ballot paper for the community is; null until known, or where there is none to have. */
  place: PaperPlace | null;
  papers: CommunityPapers | null;
  /** Looks again, after this device took a key or a new paper. */
  refresh: () => Promise<void>;
}

/**
 * The signed-in member's ballot paper for a community's secret votes. A
 * member who has none gets one here, for this device, without a click: it
 * comes with being a member, so that every vote finds them on its list.
 * Only in a build that knows ballot boxes, on real data, for a member
 * (`isMember`), and never for a community from before ballot papers.
 */
export function useBallotPaper(communityId: string | undefined, isMember: boolean): BallotPaperState {
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const active = !!communityId && !!publicKey && isMember && secretVoteOffered();
  const [known, setKnown] = useState<{ key: string; place: PaperPlace; papers: CommunityPapers } | null>(null);
  const key = `${communityId}/${publicKey}`;

  const look = useCallback(async (take: boolean) => {
    if (!active || !communityId || !publicKey) return null;
    try {
      if (take) await ensureBallotPaper(communityId);
      const papers = await readPapers(communityId, true);
      return { key: `${communityId}/${publicKey}`, place: await paperPlace(papers, publicKey), papers };
    } catch (err) {
      // A community from before ballot papers, or a node that did not answer: nothing to show, and the next visit tries again.
      console.warn('No ballot paper for this community:', err);
      return null;
    }
  }, [active, communityId, publicKey]);

  useEffect(() => {
    let cancelled = false;
    void look(true).then((found) => { if (!cancelled && found) setKnown(found); });
    return () => { cancelled = true; };
  }, [look]);

  const refresh = useCallback(async () => {
    const found = await look(false);
    if (found) setKnown(found);
  }, [look]);
  const current = active && known?.key === key ? known : null;
  return { place: current?.place ?? null, papers: current?.papers ?? null, refresh };
}
