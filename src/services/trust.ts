// Seam-facing trust helpers. Components import from here / the hook — never the
// raw vouch graph. Re-exports the pure model for convenience.
import { contractRead, contractWrite } from './api';
import { isDemoDataMode } from './dataMode';
import type { IMethod } from './interfaces';
import { getAgent, saveAgent } from '../components/identity/agent/digitalAgentStore';
import {
  DEFAULT_STAGE_PERMISSIONS,
  type PipelineStage,
  type StageRule,
  type VouchMeta,
} from './trustModel';

export * from './trustModel';

interface Ctx {
  serverUrl: string;
  publicKey: string;
  communityId: string;
}

// Every screen of a page asks for its community's rules (the issue page, its box, each gate, each
// card): one read per community answers them all, and it is kept a minute. Not kept when it failed,
// unless the community has no such function (a contract never changes): then the defaults are its
// rules for the session, and each step's new screens do not ask again.
const RULES_KEPT_MS = 60_000;
const rulesRead = new Map<string, { at: number; rules: Promise<Record<PipelineStage, StageRule>> }>();
const rulesKey = ({ serverUrl, publicKey, communityId }: Ctx): string =>
  [isDemoDataMode() ? 'demo' : 'real', serverUrl, publicKey, communityId].join(' ');

/** A community's stage rules; the defaults where it has none (a real community keeps none yet). */
export function getStagePermissions(ctx: Ctx): Promise<Record<PipelineStage, StageRule>> {
  const key = rulesKey(ctx);
  const kept = rulesRead.get(key);
  if (kept && Date.now() - kept.at < RULES_KEPT_MS) return kept.rules;
  const rules = contractRead({
    serverUrl: ctx.serverUrl,
    publicKey: ctx.publicKey,
    contractId: ctx.communityId,
    method: { name: 'get_stage_permissions', values: {} } as IMethod,
  }).then(
    (res) => ({ ...DEFAULT_STAGE_PERMISSIONS, ...(res && typeof res === 'object' ? (res as Record<string, StageRule>) : {}) }),
    (err: unknown) => {
      const entry = rulesRead.get(key);
      if (entry?.rules === rules) {
        if (/unknown method/i.test(err instanceof Error ? err.message : String(err))) entry.at = Infinity;
        else rulesRead.delete(key);
      }
      return { ...DEFAULT_STAGE_PERMISSIONS };
    },
  );
  rulesRead.set(key, { at: Date.now(), rules });
  return rules;
}

export async function setStagePermissions(
  { serverUrl, publicKey, communityId }: Ctx,
  permissions: Record<PipelineStage, StageRule>,
): Promise<void> {
  await contractWrite({
    serverUrl,
    publicKey,
    contractId: communityId,
    method: { name: 'set_stage_permissions', values: { permissions } } as IMethod,
  });
  rulesRead.delete(rulesKey({ serverUrl, publicKey, communityId }));
}

/**
 * The current user's own vouches live in the Digital Agent store (localStorage,
 * reactive), extending the onboarding pattern. Dedup append. Used by the QR scan
 * and the verification request flow (S36). `meta` records how the vouch was
 * given; callers that don't know (QR scan) get `direct` now.
 */
export function addUserVouch(voucherPk: string, meta?: VouchMeta): void {
  const agent = getAgent();
  const current = agent?.vouchedBy ?? [];
  if (!voucherPk || current.includes(voucherPk)) return;
  const entry: VouchMeta = meta ?? { method: 'direct', at: Date.now() };
  saveAgent({
    vouchedBy: [...current, voucherPk],
    vouchMeta: { ...(agent?.vouchMeta ?? {}), [voucherPk]: entry },
  });
}
