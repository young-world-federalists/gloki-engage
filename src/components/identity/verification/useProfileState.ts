import { useAppSelector } from '../../../store/hooks';

/**
 * Whether the signed-in person has a profile, by the same test the root route
 * uses to send a newcomer to the welcome steps: 'checking' until the node has
 * answered, then 'none' or 'has'.
 */
export function useProfileState(): 'checking' | 'none' | 'has' {
  const checked = useAppSelector((s) => s.user.digitalAgentProfileChecked);
  const profile = useAppSelector((s) => s.user.digitalAgentProfile);
  if (!checked) return 'checking';
  return profile ? 'has' : 'none';
}
