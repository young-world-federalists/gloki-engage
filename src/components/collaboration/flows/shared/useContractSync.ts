import { useEffect, useEffectEvent } from 'react';
import { eventStreamService } from '../../../../services/eventStream';
import type { BlockchainEvent } from '../../../../services/eventStream';
import { eventsMayBeLost, onStreamStatus } from '../../../../services/ibc';
import { DEBOUNCE_MS, READ_GAP_MS, debounce, pageHolds, streamCatchUp, visibilityCatchUp, type Debounced } from '../../../../services/liveSync';

/**
 * How a subscriber is called.
 *
 * `debounceMs` (default 300): one call for a burst of writes, this long after
 * the last, and never two within a second (READ_GAP_MS); 0 calls at once on
 * every write, as before W0-4.
 *
 * `catchUp` (default false): also call when events may have been lost: the
 * stream is open again after reconnecting (or after it was turned back on), the
 * tab comes back after 30 s or more hidden, the browser is `online` again, and
 * on the issue page's 60 s re-read for a reader whose node holds nothing
 * (`refireContract`, from useIssueSnapshot). Never set it for a read of a
 * secret ballot: those keep their own rhythm (hooks/useSecretVote.ts), and
 * nothing may make them read more or less often. A function is asked at each
 * catch-up: a subscriber shared by a page and its feed cards catches up only
 * while the page wants it (a card does not catch up on its own).
 */
export interface SyncOptions {
  debounceMs?: number;
  catchUp?: boolean | (() => boolean);
}

interface CatchUpWatcher {
  watches(contractId: string): boolean;
  /** One contract of this watcher's (refireContract). */
  poke(contractId: string): void;
  /** Everything it watches (a lost stretch of events). */
  pokeAll(): void;
}

const catchUpWatchers = new Set<CatchUpWatcher>();

function catchUpAll(): void {
  // What is read now must not be answered from before (services/ibc.ts keeps some answers).
  eventsMayBeLost();
  for (const watcher of [...catchUpWatchers]) watcher.pokeAll();
}

// The catch-up triggers are set up by the first subscriber that asks for them,
// once for the page's life.
let triggersOn = false;
function startCatchUpTriggers(): void {
  if (triggersOn) return;
  triggersOn = true;
  const fromStream = streamCatchUp();
  onStreamStatus((status) => {
    if (fromStream(status)) catchUpAll();
  });
  if (typeof document !== 'undefined') {
    const fromTab = visibilityCatchUp(undefined, document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', () => {
      if (fromTab(document.visibilityState !== 'hidden')) catchUpAll();
    });
  }
  if (typeof window !== 'undefined') window.addEventListener('online', catchUpAll);
}

/**
 * Calls the catch-up subscribers of `contractId` (those with `catchUp`), each
 * through its own debounce: for a page whose reader gets no events from it.
 */
export function refireContract(contractId: string): void {
  for (const watcher of [...catchUpWatchers]) if (watcher.watches(contractId)) watcher.poke(contractId);
}

/**
 * {@link useContractSync} without React: `onChange` is called on each write to
 * `contractId` (as `options` say). Returns a function that stops it.
 */
export function watchContract(contractId: string, onChange: () => void, options: SyncOptions = {}): () => void {
  return watchContracts(() => [contractId], () => onChange(), options);
}

/** Watches the contracts `ids()` names at each event; `onChange(id)` for each that changed. */
function watchContracts(
  ids: () => readonly string[],
  onChange: (contractId: string) => void,
  { debounceMs = DEBOUNCE_MS, catchUp = false }: SyncOptions,
): () => void {
  const calls = new Map<string, Debounced>();
  const callFor = (contractId: string): Debounced => {
    let call = calls.get(contractId);
    if (!call) {
      call = debounce(() => onChange(contractId), debounceMs, undefined, READ_GAP_MS);
      calls.set(contractId, call);
    }
    return call;
  };
  // While this page holds a contract (its own move, liveSync.ts contractHolds), a debounced
  // call waits for the hold to end and is made once then. A call made at once on every
  // write (`debounceMs` 0: a secret ballot's read) is never held.
  const holdable = debounceMs > 0;
  const waiting = new Set<string>();
  const poke = (contractId: string) => {
    if (holdable && pageHolds.held(contractId)) {
      waiting.add(contractId);
      return;
    }
    callFor(contractId).poke();
  };
  const stopHolds = holdable
    ? pageHolds.watch(
      (contractId) => {
        const call = calls.get(contractId);
        if (!call?.pending()) return;
        call.cancel();
        waiting.add(contractId);
      },
      (contractId) => {
        if (waiting.delete(contractId)) callFor(contractId).poke();
      },
    )
    : () => {};
  const handler = (event: BlockchainEvent) => {
    if (event.contract && ids().includes(event.contract)) poke(event.contract);
  };
  eventStreamService.addEventListener('contract_write', handler);
  const wanted = (): boolean => (typeof catchUp === 'function' ? catchUp() : catchUp);
  const watcher: CatchUpWatcher = {
    watches: (contractId) => ids().includes(contractId),
    poke: (contractId) => {
      if (wanted()) poke(contractId);
    },
    pokeAll: () => {
      if (!wanted()) return;
      for (const contractId of ids()) poke(contractId);
    },
  };
  if (catchUp) {
    startCatchUpTriggers();
    catchUpWatchers.add(watcher);
  }
  return () => {
    eventStreamService.removeEventListener('contract_write', handler);
    catchUpWatchers.delete(watcher);
    stopHolds();
    waiting.clear();
    for (const call of calls.values()) call.cancel();
    calls.clear();
  };
}

/**
 * Holds this page's debounced subscribers of `contractId` while the page makes
 * several writes of its own in a row (an author's move): each reads once when
 * the returned function is called, from the writes' own events (liveSync.ts
 * contractHolds). Ends by itself after 30 s. Never for a ballot.
 */
export function holdContract(contractId: string): () => void {
  return pageHolds.hold(contractId);
}

/**
 * Keeps a flow's data fresh WITHOUT ever refetching directly after the
 * flow's own write — data is only ever read from the server on initial
 * mount (the caller's own fetch effect) and here, in reaction to a real
 * `contract_write` SSE event for this exact contract. That's the only way
 * a flow correctly reflects a write from ANOTHER client too, not just its
 * own: a "write, then refetch" call only ever refreshes the person who
 * wrote it.
 *
 * This also covers your OWN write with no special-casing: `contractWrite`
 * (services/api.ts) already waits on this exact same `contract_write` event
 * to resolve its own promise (via watchForChainAck) — the event is a normal
 * pub/sub broadcast, so this hook's listener receives it too, just fired
 * with everyone else's instead of a direct call.
 *
 * A burst of writes calls `onChange` once, 300 ms after the last (see
 * {@link SyncOptions}); with `catchUp` it is also called when events may have
 * been lost. Catching up is opt-in, and never for a secret ballot's read.
 *
 * Real contracts only — the demo/mock layer has no server and emits no
 * events at all, so demo flows must keep refetching directly after their
 * own writes (their only reconciliation mechanism); gate that on
 * `isDemoDataMode()` at the call site instead of here.
 */
export function useContractSync(
  contractId: string | null | undefined,
  onChange: () => void,
  { debounceMs = DEBOUNCE_MS, catchUp = false }: SyncOptions = {},
): void {
  const onWrite = useEffectEvent(onChange);

  useEffect(() => {
    if (!contractId) return;
    return watchContract(contractId, () => onWrite(), { debounceMs, catchUp });
  }, [contractId, debounceMs, catchUp]);
}

/**
 * Same idea as {@link useContractSync}, for a list-level view watching many
 * contracts at once (e.g. every initiative currently shown in a feed) rather
 * than one flow's own single contract. Registers exactly one listener, which
 * always sees the latest ids, so passing a new array each render doesn't churn
 * the subscription. `onChange` receives the specific contract id that changed —
 * callers dispatch a per-id refetch (e.g. fetchInitiativeStage) with it. Each
 * id is debounced on its own; with `catchUp`, a lost stretch of events calls
 * `onChange` once for every id shown.
 */
export function useContractSyncMany(
  contractIds: readonly string[],
  onChange: (contractId: string) => void,
  { debounceMs = DEBOUNCE_MS, catchUp = false }: SyncOptions = {},
): void {
  const idsNow = useEffectEvent(() => contractIds);
  const onWrite = useEffectEvent((contractId: string) => {
    if (contractIds.includes(contractId)) onChange(contractId);
  });

  useEffect(
    () => watchContracts(() => idsNow(), (contractId) => onWrite(contractId), { debounceMs, catchUp }),
    [debounceMs, catchUp],
  );
}
