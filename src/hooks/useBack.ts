import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * The header's back arrow: one step back inside Gloki, or `fallback` when the
 * page was opened from a link and there is no earlier page of Gloki in this tab.
 * React Router counts its steps in the history state (`idx`, 0 for the first page;
 * a replaced address keeps its number, so a redirect on arrival does not count).
 */
export function useBack(fallback = '/'): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate(fallback);
  }, [navigate, fallback]);
}
