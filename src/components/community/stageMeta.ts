import React from 'react';
import { AlertCircle, MessageCircle, Lightbulb, Vote, ScrollText } from 'lucide-react';
import type { Step } from '../../types/pathway';

export interface StageMeta {
  icon: React.ComponentType<{ size?: number }>;
  labelKey: string;
  labelDefault: string;
}

// Every stage name chip is <Badge tone="stage"> (21 Dec 2026): stages are ink,
// the icon and the label carry the stage, so there is no tone per stage here.
export const STAGE_META: Record<string, StageMeta> = {
  problem:    { icon: AlertCircle,   labelKey: 'stage.problem',    labelDefault: 'Problem' },
  discussion: { icon: MessageCircle, labelKey: 'stage.discussion', labelDefault: 'Causes' },
  proposals:  { icon: Lightbulb,     labelKey: 'stage.proposals',  labelDefault: 'Solutions' },
  vote:       { icon: Vote,          labelKey: 'stage.vote',       labelDefault: 'Vote' },
  mandate:    { icon: ScrollText,    labelKey: 'stage.mandate',    labelDefault: 'Mandate' },
};

/** An issue's five steps, in order (the contract's stages). The browse bar keeps four. */
export const ISSUE_STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

/** "Step {n} of 5": an issue's step, counted from 1. */
export function stepNumberOf(step: Step): number {
  return ISSUE_STEPS.indexOf(step) + 1;
}
