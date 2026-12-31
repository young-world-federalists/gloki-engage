import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isPilot } from '../appMode';
import { useAppSelector } from '../store/hooks';
import { isDemoDataMode } from '../services/dataMode';
import { eventStreamService } from '../services/eventStream';
import { errorKind } from '../services/errorText';
import { stewardShouldLook } from '../services/stewardWatch';
import {
  canRegister,
  forgetReader,
  getRegistryStatus,
  personSummary,
  phaseOf,
  register,
  requiredVouches,
  trustOfAgents,
  vouchersFor,
  type PersonSummary,
  type RegistryIdentity,
  type RegistryStatus,
  type VerificationPhase,
} from '../services/verificationRegistry';

// One shared snapshot of the verification contract for the whole app, so the
// hub, the identity page and every trust check agree. Any mounted reader can
// refresh it, and it refreshes on the contract's events, which reach everyone
// who holds it (the steward, and every guest). `live` readers also poll while
// mounted, for people who don't hold it yet.
//
// Only a verified person reads the whole list. For anyone else the snapshot
// holds what concerns them, and what a page needs to know about other people
// (is this author verified?) is asked agent by agent: a page asks through
// isVerified, the questions of one moment go out as one read, and the answers
// are kept and asked again whenever the contract changes. Everything here is
// one person's: it is dropped when another person signs in.
//
// The contract is on the real network. The header stands on every page, so its
// reads follow the page's data layer (services/dataMode.ts): none on a demo
// page. In the pilot build no demo page reads it at all, and the header reads
// it once in a visit, whatever the member does: a read each time they leave a
// page would mark, at the contract's node, the moment they left the vote page
// (docs/PILOT.md, "For every screen").

/** True around the header's own readers (AppHeader): they show a dot, and no page waits for them. */
export const HeaderReader = createContext(false);

/** Whether nothing may be read here now: a demo page of the pilot build. */
const offNetwork = (): boolean => isPilot && isDemoDataMode();

interface Snapshot {
  status: RegistryStatus | null;
  error: string | null;
  /** Counts the answers about other people, so readers look again when one arrives. */
  answers: number;
  /** When the contract last answered, in ms. */
  readAt: number;
}

const POLL_MS = 15000;

let snapshot: Snapshot = { status: null, error: null, answers: 0, readAt: 0 };
let inFlight: Promise<void> | null = null;
let registering = false;
// The person closed or refused the last step: the app does not ask again by
// itself in this visit, only when they press "Complete verification".
let finishPutOff = false;
let identity: RegistryIdentity | null = null;
/** Whether the contract was asked for the person who is signed in, in this visit. */
let asked = false;
const listeners = new Set<() => void>();

const others = new Map<string, boolean>();
const wanted = new Set<string>();
// Asked and not answered yet: not known, and not asked again meanwhile.
const pending = new Set<string>();
let asking: ReturnType<typeof setTimeout> | null = null;
const ASK_TOGETHER_MS = 50;

async function askAbout(agents: string[]): Promise<void> {
  if (agents.length === 0) return;
  if (offNetwork()) {
    for (const a of agents) pending.delete(a.toLowerCase());
    return;
  }
  const asker = identity?.publicKey;
  try {
    const answers = await trustOfAgents(agents);
    // An answer for the person who was signed in is not this person's.
    if (answers.size === 0 || identity?.publicKey !== asker) return;
    for (const [agent, trust] of answers) others.set(agent, trust);
    emit({ ...snapshot, answers: snapshot.answers + 1 });
  } catch (err) {
    console.error('[Verification] trust read failed:', err);
  } finally {
    // What got no answer is asked again the next time a page wants it.
    for (const a of agents) pending.delete(a.toLowerCase());
  }
}

/** Notes an agent a page wants to know about; the questions of one moment go out together. */
function want(agent: string): void {
  const key = agent.toLowerCase();
  if (!agent || others.has(key) || wanted.has(key) || pending.has(key)) return;
  wanted.add(key);
  asking ??= setTimeout(() => {
    asking = null;
    const agents = [...wanted];
    // Kept as asked, so a page that renders again meanwhile does not ask twice.
    for (const a of agents) pending.add(a);
    wanted.clear();
    void askAbout(agents);
  }, ASK_TOGETHER_MS);
}

function forgetOthers(): void {
  others.clear();
  wanted.clear();
  pending.clear();
}

function emit(next: Snapshot): void {
  snapshot = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Once the signed-in person holds every vouch their phase needs, the app
 * registers them in the contract with those vouches (the contract re-checks
 * each one). Runs after every refresh, wherever the hook is mounted, until
 * the person says no to it once.
 */
async function registerIfEligible(status: RegistryStatus): Promise<boolean> {
  const me = identity;
  // Without the profile's id (still loading, or none yet) the list would name nobody, for good.
  if (!me || !me.profile || registering || finishPutOff || !canRegister(status, me.publicKey)) return false;
  registering = true;
  try {
    await register(me, vouchersFor(status, me.publicKey));
    return true;
  } catch (err) {
    console.error('[Verification] register failed:', err);
    // A lost connection is tried again at the next look, also one that broke after sending: the contract
    // is read again first, so what went through is not sent twice. Anything else would open the same dialog every time.
    if (!['network', 'noAnswer', 'clock'].includes(errorKind(err)) && identity?.publicKey === me.publicKey) finishPutOff = true;
    return false;
  } finally {
    registering = false;
  }
}

// Anyone's request, vouch or registration: read the contract again.
eventStreamService.addEventListener('contract_write', (event) => {
  if (event.contract && event.contract === snapshot.status?.contractId) void refreshVerificationRegistry();
});

function refreshVerificationRegistry(): Promise<void> {
  if (offNetwork()) return Promise.resolve();
  if (inFlight) return inFlight;
  asked = true;
  const reader = identity?.publicKey;
  // A read made for the person who was signed in is dropped, not shown.
  const current = () => identity?.publicKey === reader;
  const run: { read: Promise<void> | null } = { read: null };
  run.read = (async () => {
    try {
      let status = await getRegistryStatus();
      if (!current()) return;
      if (await registerIfEligible(status)) status = await getRegistryStatus();
      if (!current()) return;
      if (status.whole) forgetOthers();
      emit({ status, error: null, answers: snapshot.answers, readAt: Date.now() });
      // What was asked about other people may have changed with the contract.
      if (!status.whole) void askAbout([...others.keys()]);
    } catch (err) {
      if (current()) emit({ ...snapshot, error: err instanceof Error ? err.message : String(err) });
    } finally {
      if (inFlight === run.read) inFlight = null;
    }
  })();
  inFlight = run.read;
  return run.read;
}

/** The person's own press on "Complete verification": asks again, also after they closed the dialog. */
async function completeVerification(): Promise<void> {
  finishPutOff = false;
  // A read already on its way may have passed the step while it was put off.
  if (inFlight) await inFlight;
  return refreshVerificationRegistry();
}

/** Another person signed in, or this one signed out: nothing read for the last one stays. */
function changeReader(me: RegistryIdentity | null): void {
  identity = me;
  asked = false;
  finishPutOff = false;
  forgetOthers();
  forgetReader();
  inFlight = null;
  emit({ status: null, error: null, answers: 0, readAt: 0 });
}

export interface VerificationRegistry {
  /** null until the first read answers. */
  status: RegistryStatus | null;
  error: string | null;
  phase: VerificationPhase | null;
  /** The signed-in person, as the contract needs them. null before the profile loads. */
  me: RegistryIdentity | null;
  isVerified: (publicKey: string) => boolean;
  /** Whether isVerified's answer for `publicKey` is final: false while the list, or the answer about that person, is still on its way. */
  trustKnown: (publicKey: string) => boolean;
  /** Vouches from verified people that `publicKey` holds. */
  vouchCountOf: (publicKey: string) => number;
  /** Vouches needed now: everyone verified (sequential) or four (open). */
  required: number;
  isSteward: boolean;
  /** The reader is the steward, and one person has held the verification place for more than a day. */
  stewardShouldLook: boolean;
  refresh: () => Promise<void>;
  /** The last step once every vouch is in, when the person asks for it themselves. */
  complete: () => Promise<void>;
}

export function useVerificationRegistry({ live = false, header = false }: { live?: boolean; header?: boolean } = {}): VerificationRegistry {
  const forHeader = useContext(HeaderReader) || header;
  const demo = isDemoDataMode();
  const { serverUrl, publicKey, digitalAgentContractId } = useAppSelector((s) => s.user);
  const { status, error, answers, readAt } = useSyncExternalStore(subscribe, () => snapshot);

  const me = useMemo<RegistryIdentity | null>(
    () => (serverUrl && publicKey ? { publicKey, address: serverUrl, profile: digitalAgentContractId ?? '' } : null),
    [serverUrl, publicKey, digitalAgentContractId],
  );

  useEffect(() => {
    // Before the read below, so it is made as this person.
    if (identity?.publicKey !== me?.publicKey) changeReader(me);
    else identity = me;
    if (!me || (forHeader && (demo || (isPilot && asked)))) return;
    void refreshVerificationRegistry();
    if (!live) return;
    const id = setInterval(() => void refreshVerificationRegistry(), POLL_MS);
    return () => clearInterval(id);
  }, [me, live, forHeader, demo]);

  const verifiedKeys = useMemo(() => new Set((status?.verified ?? []).map((v) => v.key)), [status]);
  const whole = status?.whole ?? false;
  const isVerified = useCallback(
    (pk: string) => {
      if (verifiedKeys.has(pk)) return true;
      if (whole || !status?.contractId || !pk || pk === publicKey) return false;
      want(pk);
      return others.get(pk.toLowerCase()) ?? false;
    },
    // `answers` renews the function when an answer about another person arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [verifiedKeys, whole, status, publicKey, answers],
  );
  const trustKnown = useCallback(
    (pk: string) => {
      if (!status) return false;
      if (whole || !status.contractId || !pk || pk === publicKey || verifiedKeys.has(pk)) return true;
      want(pk);
      return others.has(pk.toLowerCase());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [verifiedKeys, whole, status, publicKey, answers],
  );
  // Of people who are not verified yet, only a verified reader learns how far they are.
  const vouchCountOf = useCallback(
    (pk: string) => {
      if (!status || (!whole && pk !== publicKey)) return 0;
      const record = status.verified.find((v) => v.key === pk);
      return record ? record.vouchers.length : vouchersFor(status, pk).length;
    },
    [status, whole, publicKey],
  );

  return {
    status,
    error,
    phase: status ? phaseOf(status) : null,
    me,
    isVerified,
    trustKnown,
    vouchCountOf,
    required: status ? requiredVouches(status) : 0,
    isSteward: !!status && !!publicKey && status.steward === publicKey,
    stewardShouldLook: stewardShouldLook(status, publicKey ?? '', readAt),
    refresh: refreshVerificationRegistry,
    complete: completeVerification,
  };
}

/**
 * Names + countries of people who asked for a vouch (not verified yet, so not
 * in the verified list), from the node/profile each request carries.
 */
export function useRequesterSummaries(): Map<string, PersonSummary> {
  const { status } = useSyncExternalStore(subscribe, () => snapshot);
  const [byKey, setByKey] = useState<Map<string, PersonSummary>>(() => new Map());

  useEffect(() => {
    const requests = status?.requests ?? [];
    let cancelled = false;
    Promise.all(
      requests.map((r) => personSummary({ key: r.requester, address: r.address, profile: r.profile })),
    ).then((people) => {
      if (!cancelled) setByKey(new Map(people.map((p) => [p.publicKey, p])));
    });
    return () => {
      cancelled = true;
    };
  }, [status]);

  return byKey;
}
