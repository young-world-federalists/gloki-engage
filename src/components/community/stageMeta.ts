import React from 'react';
import { AlertCircle, MessageCircle, Lightbulb, Vote, ScrollText } from 'lucide-react';
import type { TFunction } from '../../i18n';
import { pathStage } from '../../services/pathway/shortPath';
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

/** What a short issue calls its last step, in place of "Mandate". It has no step number. */
export const RESULT_LABEL = { labelKey: 'council.p.step.result', labelDefault: 'Result' };

/** A step's name on an issue: a short issue has Problem, Solutions, Vote and its Result. */
export function stageLabel(stage: Step, short: boolean, t: TFunction): string {
  const { labelKey, labelDefault } = short && stage === 'mandate' ? RESULT_LABEL : STAGE_META[pathStage(stage, short)];
  return t(labelKey, labelDefault);
}
