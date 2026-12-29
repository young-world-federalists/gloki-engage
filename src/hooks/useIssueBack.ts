import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Back from an issue or its result: the page before, or the community (home for a reader who does
 * not hold it) when the page was opened from outside the app.
 */
export function useIssueBack(communityId: string, toCommunity: boolean): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    if (location.key !== 'default') navigate(-1);
    else navigate(toCommunity ? `/community/${communityId}` : '/');
  }, [location.key, navigate, communityId, toCommunity]);
}
