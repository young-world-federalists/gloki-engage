// What the main site shows (Eston, 22 Dec 2026; docs/STAGING_AND_MAIN.md).
//
// Two sites are built from this one codebase. The staging site shows every part
// of the app and its demo layer: new work goes there first. The main site shows
// only the parts marked `true` below, on the real network only. Eston chose
// "Communities and issues" for the main site: people join communities, raise
// issues, vote and pass mandates. Funds, chat, shared workspaces and anything
// unfinished stay on staging.
//
// Bringing a part to the main site is one line: set it to `true`, merge, publish
// staging from `main` and try it there, then publish the main site. A part that
// is still a demo (DemoOnlyPage, docs/DEMO_MODE.md) shows nothing real even when
// set to `true`: make its real page first.
//
// The pilot and the beta builds keep their own rules (src/appMode.ts); this file
// changes nothing there.

import { isBeta, isMain, isPilot } from './appMode';

export const ON_MAIN_SITE = {
  /** `?demo=true` and every demo-only page. Off: every page is the real one, and a demo-only address is "not found". */
  sampleData: false,
  /** The shared forum (`/forum`), the beta's one place to talk. */
  forum: true,
  /** Community funds (`/community/:id/currency`). Demo only so far. */
  funds: false,
  /** Community chat (`/community/:id/chat`). Demo only so far. */
  chat: false,
  /** Shared workspaces (`/community/:id/collab`). Demo only so far. */
  workspaces: false,
  /** Write together (`/community/:id/write-together`). Demo only so far. */
  writeTogether: false,
  /** A community's settings page (`/community/:id/settings`). Demo only so far. */
  communitySettings: false,
  /** The notifications page and the bell that leads to it. Demo only so far. */
  notifications: false,
  /** Signing in as an organisation, and the organisation's home. Answering a mandate works in the demo only. */
  organizations: false,
  /** The SDU pilot's round pages. The pilot has a site of its own. */
  pilotRounds: false,
  /** Developer pages (`/lab/…`). */
  labs: false,
  /** A person's own public page and other people's (`/identity/person/:agent`). */
  profiles: true,
  /** Encrypted messages between two people (`/identity/messages`). No one outside has checked how they are encrypted (docs/MESSAGES.md). */
  messages: true,
} as const;

export type Feature = keyof typeof ON_MAIN_SITE;

/** Whether this build shows a part of the app. Every part is shown everywhere except on the main site. */
export function has(feature: Feature): boolean {
  return !isMain || ON_MAIN_SITE[feature];
}

/**
 * Public pages and messages. Unlike the parts above, the beta and pilot builds
 * never have them (they ignore this list otherwise). Ask this, not `has`, before
 * a route, a link, a read, a deploy or a sentence about either.
 */
export function hasPeople(feature: 'profiles' | 'messages'): boolean {
  return has(feature) && !isBeta && !isPilot;
}

/** A community's sections that the list above names, by the last part of their address. */
const COMMUNITY_SECTIONS: Record<string, Feature> = {
  'write-together': 'writeTogether',
  collab: 'workspaces',
  chat: 'chat',
  currency: 'funds',
  settings: 'communitySettings',
};

/**
 * The community sections that exist as demo pages alone so far (DemoOnlyPage in CommunityView), by the last
 * part of their address. A real community's menus leave them out: they would open "This part is planned".
 */
export const DEMO_ONLY_SECTIONS: ReadonlySet<string> = new Set(['write-together', 'collab', 'chat', 'currency', 'settings']);

/** Whether this build shows a community section (`collab`, `chat`, …). Sections the list does not name are always shown. */
export function hasCommunitySection(section: string): boolean {
  const feature = COMMUNITY_SECTIONS[section];
  return feature === undefined || has(feature);
}
