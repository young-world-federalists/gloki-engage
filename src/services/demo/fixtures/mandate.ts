// Mandate fixtures.
//
// Two kinds of data live here, joined to the initiatives by `key` (problems.ts):
//   1. CONVICTION_BY_KEY — conviction-staking configuration for the mandate
//      stage (fraction of members who stake, max per staker).
//   2. MANDATES_BY_KEY — the *published* Mandate artifact + its adoption
//      framework: the readable collective output a community can point to, and
//      the organizations endorsing / subscribing / reporting progress on it.
//
// All hardcoded UI data — read through the demo layer, never a backend.

import type { ImpactAssessment } from '../../../components/collaboration/flows/voting/approvalApi';

export interface ConvictionConfig {
  participationRate: number; // 0..1 fraction of members who stake
  maxAmount: number; // max stake per member
}

export const CONVICTION_BY_KEY: Record<string, ConvictionConfig> = {
  water: { participationRate: 0.5, maxAmount: 40 },
  amr: { participationRate: 0.6, maxAmount: 50 },
  misinfo: { participationRate: 0.55, maxAmount: 45 },
  privacy: { participationRate: 0.7, maxAmount: 60 },
  ocean: { participationRate: 0.5, maxAmount: 40 },
  adaptation: { participationRate: 0.9, maxAmount: 100 },
  jobs: { participationRate: 0.6, maxAmount: 50 },
  housing: { participationRate: 0.55, maxAmount: 45 },
};

// ---------------------------------------------------------------------------
// Published Mandate artifact (E1) + Adoption framework (E2)
// ---------------------------------------------------------------------------

/** One binding commitment of the mandate (rendered as a numbered article). */
export interface MandateArticle {
  /** Stable id, e.g. "art-1" — also used as the spec key. */
  id: string;
  /** Short heading. */
  title: string;
  /** Plain-language commitment, one or two sentences. */
  body: string;
}

/** A measurable success indicator ("how we'll know it's working"). */
export interface MandateIndicator {
  label: string;
  /** The value we're aiming for, e.g. "500 by end of 2028". */
  target: string;
  /** Where we start from today, e.g. "About 40 communities funded in 2025". */
  baseline?: string;
  /** How often it's measured & reported, e.g. "Quarterly". */
  cadence?: string;
}

/** The type of organization that can adopt a mandate. */
export type AdopterType = 'youth-network' | 'government' | 'ngo' | 'academic' | 'intergov';

/** How an organization has engaged with the mandate. */
export type AdoptionLevel = 'endorsed' | 'subscribed';

/** An organization that has endorsed or subscribed to the mandate. */
export interface MandateAdopter {
  id: string;
  name: string;
  type: AdopterType;
  /** ISO 3166-1 alpha-2 code, or omitted for a regional / international body. */
  country?: string;
  level: AdoptionLevel;
  /** 0..1 — only meaningful for subscribers reporting progress. */
  progress?: number;
  /** Latest community-reported progress note (subscribers). */
  progressNote?: string;
  /** Human "since" label, e.g. "Apr 2026". */
  since: string;
  /**
   * Claimed vs verified: `true` only when the adoption has been confirmed
   * (stub = seeded data; FOR OURI: a real attestation). Viewer-added
   * endorsements are always `false` (claimed).
   */
  verified: boolean;
}

/** Where the mandate's legitimacy comes from — shown as a provenance strip. */
interface MandateProvenance {
  participants: number;
  countries: number;
  deliberationMonths: number;
  /** Text of the proposal that won the vote. */
  voteWinner: string;
  /** People who backed the mandate with conviction staking. */
  convictionBackers: number;
  /** Turnout denominator N — eligible voters (community member count). */
  eligible: number;
  /** Turnout numerator X — members who cast a vote (allocated). */
  voters: number;
}

/** A published, ratified Mandate — the collective output of an initiative. */
export interface PublishedMandate {
  /** Matches the initiative `key`. */
  id: string;
  title: string;
  /** One-line problem the mandate answers (card lead-in; hand-authored, not derived). */
  problem: string;
  status: 'ratified' | 'published';
  /** ISO date the mandate was ratified, e.g. "2026-04-18". */
  ratifiedOn: string;
  /** Jurisdictions the mandate directly addresses (ISO alpha-2). */
  countries: string[];
  preamble: string;
  articles: MandateArticle[];
  indicators: MandateIndicator[];
  provenance: MandateProvenance;
  adopters: MandateAdopter[];
  // S35 F2 (Task 11) — the winning solution's cause alignment, read back from
  // its approval-contract twin + the discussion contract's rank. Absent on
  // the hand-authored fixture (no spine to derive it from); populated in
  // `useMandate` once a live winner resolves. Rendered via the shared
  // <CauseLine> on MandateCard.
  causeId?: string;
  causeText?: string;
  causeRank?: number | null;
  // P12 — whether the caller's rank list had loaded when this mandate was
  // derived. Lets <CauseLine> tell "not loaded" from "demoted" instead of
  // asserting "no longer ranked" for a cause that simply hasn't resolved yet.
  causeResolvable?: boolean;
  // Task 14 — the winning solution's impact assessments, read back from the
  // same approval contract as `articles`/`indicators`. Absent on the
  // hand-authored fixture (no spine to derive it from); populated in
  // `useMandate` once a live winner resolves (possibly `[]`, when the winner
  // has none). Rendered by MandateCard only when non-empty.
  assessments?: ImpactAssessment[];
  /** Machine-readable spec version. */
  specVersion: string;
}

/**
 * Host/expert-entered ratification data, keyed by indicator label. Stored as a
 * JSON `mandate_ratification` property on the initiative contract and merged
 * onto the derived indicators by label (see `useMandate`).
 * FOR OURI: a real mandate/ratification contract.
 */
export interface MandateRatification {
  indicators: Record<string, { target: string; baseline: string; cadence: string }>;
}

/** A mandate is ratified only when every indicator carries target + baseline + cadence. */
export function isMandateRatified(indicators: MandateIndicator[]): boolean {
  return indicators.length > 0 && indicators.every(
    (i) => !!i.target?.trim() && !!i.baseline?.trim() && !!i.cadence?.trim(),
  );
}

/**
 * The deeply-authored flagship mandate: a global deliberation on a community
 * climate-adaptation fund, ratified after the cross-border vote. Its
 * articles/indicators are now DERIVED from the winning solution's
 * commitments/expert-metrics (see `useMandate`); this fixture is the graceful
 * fallback when no spine exists.
 */
const ADAPTATION_MANDATE: PublishedMandate = {
  id: 'adaptation',
  title: 'A Universal Climate Adaptation Fund',
  problem: 'Frontline communities face climate disasters without the resources to adapt.',
  status: 'ratified',
  ratifiedOn: '2026-04-18',
  countries: ['BD', 'PH', 'MX', 'KE', 'FJ'],
  preamble:
    'We, communities on the front line of a changing climate, across river deltas, low-lying ' +
    'coasts and island nations, having chosen this problem together and refined it in open ' +
    'deliberation, adopt this mandate so that no community is left to face the climate ' +
    'alone for want of the resources to adapt.',
  articles: [
    {
      id: 'art-1',
      title: 'A community-governed adaptation fund, reachable directly',
      body:
        'A standing adaptation fund shall accept applications directly from frontline towns, ' +
        'islands and neighbourhoods, not only from national governments, with a simple application ' +
        'and a community-majority voice on the allocation board.',
    },
    {
      id: 'art-2',
      title: 'Fund what communities can build and maintain',
      body:
        'Priority goes to low-cost resilience that can be maintained locally (drainage, mangrove and ' +
        'wetland restoration, water storage, and early-warning systems) over large contracts ' +
        'that leave nothing local behind.',
    },
    {
      id: 'art-3',
      title: 'Open, community-reported monitoring',
      body:
        'Every funded project shall publish progress on a simple public dashboard, updated by the ' +
        'community over SMS or web, so the money is seen to reach the ground.',
    },
  ],
  indicators: [
    {
      label: 'Frontline communities funded',
      target: '500 by end of 2028',
      baseline: 'About 40 communities funded in 2025',
      cadence: 'Reported quarterly',
    },
    {
      label: 'Funds reaching local control',
      target: '≥ 70% of every grant',
      baseline: 'Roughly 45% under current national-only channels',
      cadence: 'Reported per grant, reviewed annually',
    },
    {
      label: 'Projects with open progress reporting',
      target: '100%',
      baseline: '30% of comparable projects report publicly today',
      cadence: 'Continuous public dashboard',
    },
    {
      label: 'Application to first disbursement',
      target: 'Under 90 days',
      baseline: 'Typically 8 to 14 months through existing funds',
      cadence: 'Reported quarterly',
    },
  ],
  provenance: {
    // Numbers a demo visitor can count: the sample community has 18 seeded members, its
    // seeded vote and backing have 16 people each, and 5 is this mandate's own country list.
    participants: 18,
    countries: 5,
    deliberationMonths: 0,
    voteWinner: 'A community-governed adaptation fund frontline towns can apply to directly',
    convictionBackers: 16,
    eligible: 18,
    voters: 16,
  },
  adopters: [
    {
      id: 'adopt-gra',
      name: 'Riverbend Resilience Network',
      type: 'youth-network',
      level: 'subscribed',
      progress: 0.32,
      progressNote: 'First 40 community projects funded across 9 countries.',
      since: '2026-04',
      verified: false,
    },
    {
      id: 'adopt-bd-dm',
      name: 'Delta Province Disaster Office',
      type: 'government',
      country: 'BD',
      level: 'subscribed',
      progress: 0.21,
      progressNote: 'Co-funding drainage and shelters in 25 delta wards.',
      since: '2026-04',
      verified: false,
    },
    {
      id: 'adopt-pif',
      name: 'Outer Islands Council',
      type: 'intergov',
      level: 'subscribed',
      progress: 0.44,
      progressNote: 'Channeling direct grants to 12 island communities.',
      since: '2026-05',
      verified: false,
    },
    {
      id: 'adopt-mercycorps',
      name: 'Harbourlight Relief',
      type: 'ngo',
      level: 'subscribed',
      progress: 0.5,
      progressNote: 'Mangrove restoration and early-warning pilots in three regions.',
      since: '2026-05',
      verified: false,
    },
    {
      id: 'adopt-c40',
      name: 'Seven Rivers Cities League',
      type: 'ngo',
      level: 'endorsed',
      since: '2026-04',
      verified: false,
    },
    {
      id: 'adopt-undrr',
      name: 'Meridian Office for Risk Reduction',
      type: 'intergov',
      level: 'endorsed',
      since: '2026-05',
      verified: false,
    },
  ],
  specVersion: '1.0',
};

export const MANDATES_BY_KEY: Record<string, PublishedMandate> = {
  adaptation: ADAPTATION_MANDATE,
};

/** The flagship mandate used as a graceful fallback for any initiative. */
export const DEFAULT_MANDATE_KEY = 'adaptation';
