// Where "Join" takes a reader who is not a member of an issue's community. One
// place for the box's button, the ballot's note and the Causes and Solutions
// notes, so every "Join" on the issue page goes to the same page.
import { useDemoLink } from '../../../hooks/useDemoMode';

/**
 * The page for joining. A reader whose node holds the community (one who
 * joined it but is not on its member list) goes to the community's page;
 * anyone else goes to "Join a community", where an invitation is opened,
 * pasted or scanned: joining always takes one.
 */
export function joinPath(communityId: string, holdsCommunity: boolean): string {
  return holdsCommunity ? `/community/${communityId}` : '/identity/join';
}

/** {@link joinPath} on the page's data layer: a demo page's link keeps `?demo=true`. */
export function useJoinPath(communityId: string, holdsCommunity: boolean): string {
  const demoLink = useDemoLink();
  return demoLink(joinPath(communityId, holdsCommunity));
}
