import React from 'react';
import { AlertCircle, Lightbulb, Vote, ScrollText } from 'lucide-react';

export interface StageMeta {
  icon: React.ComponentType<{ size?: number }>;
  labelKey: string;
  labelDefault: string;
}

// Every stage name chip is <Badge tone="stage"> (21 Dec 2026): stages are ink,
// the icon and the label carry the stage, so there is no tone per stage here.
// No `discussion` entry (W3, campaign §5 rule 10): discussion is a function,
// not a peer stage — consumers fall back to the Problem badge, because an
// initiative in the Problem→Solutions gap is still a problem being discussed.
export const STAGE_META: Record<string, StageMeta> = {
  problem:    { icon: AlertCircle,   labelKey: 'stage.problem',    labelDefault: 'Problem' },
  proposals:  { icon: Lightbulb,     labelKey: 'stage.proposals',  labelDefault: 'Solutions' },
  vote:       { icon: Vote,          labelKey: 'stage.vote',       labelDefault: 'Vote' },
  mandate:    { icon: ScrollText,    labelKey: 'stage.mandate',    labelDefault: 'Mandate' },
};
