// Writes the record of a vote's start when it was not saved (services/pathway/voteRecord.ts), from the
// page of someone who can move the issue on. Silent: never opens the node's page, and tried once per visit.
import { useEffect } from 'react';
import { useAppSelector } from '../../../store/hooks';
import { isDemoDataMode } from '../../../services/dataMode';
import { write } from '../../../services/ibc';
import { readIssuePlans } from '../../../services/contracts/issuePlan';
import { STAGE_LOG_PROPERTY, stageLogValue, withLogEntry } from '../../../services/pathway/plan';
import { RECORD_WAIT_MS, missingVoteRecord } from '../../../services/pathway/voteRecord';
import type { NowNextState } from './useProgressInput';

export function useVoteRecord(state: Pick<NowNextState, 'issueId' | 'snapshot' | 'votePlan' | 'log'>, isMover: boolean): void {
  const { issueId, snapshot, votePlan, log } = state;
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const missing = isMover && !isDemoDataMode() && missingVoteRecord(snapshot.liveStage, votePlan, log) !== null;
  useEffect(() => {
    if (!missing || !serverUrl || !publicKey) return undefined;
    const timer = setTimeout(() => {
      void (async () => {
        // As the issue stands now: another author's app may have written it meanwhile.
        const now = await readIssuePlans(serverUrl, publicKey, issueId);
        const entry = missingVoteRecord(now.stage, now.vote, now.log);
        if (entry) await write(issueId, 'set_property', { key: STAGE_LOG_PROPERTY, value: stageLogValue(withLogEntry(now.log, entry)) }, { quiet: true });
      })().catch((err: unknown) => console.error('[NowNext] the start of the vote was not recorded:', err));
    }, RECORD_WAIT_MS);
    return () => clearTimeout(timer);
  }, [missing, issueId, serverUrl, publicKey]);
}
