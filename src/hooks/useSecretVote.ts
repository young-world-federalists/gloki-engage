import { useCallback, useRef, useState } from 'react';
import { useLoadWhenReady } from './useLoadWhenReady';
import { useAppSelector } from '../store/hooks';
import { secretVoteLinkOf, secretVoteOffered } from '../services/secretVote';
import {
  ballotIsRecorded,
  enrolmentOf,
  latestPoll,
  myBallot,
  readSecretBallot,
  resultsAreOut,
  type BallotLink,
  type Enrolment,
  type MyBallot,
  type SecretBallotState,
  type SecretPoll,
} from '../services/contracts/secretBallot';

/** `open`: ballots are taken. `closed`: no more ballots, totals not out yet. `results`: the totals are out. */
export type SecretVotePhase = 'open' | 'closed' | 'results';

export interface SecretVoteView {
  link: BallotLink;
  state: SecretBallotState;
  poll: SecretPoll;
  phase: SecretVotePhase;
  /** Where the signed-in member stands on the roll. */
  enrolment: Enrolment;
  /** The ballot this device made for the poll, if any. */
  mine: MyBallot | null;
  /** Whether that ballot was found on the ledger, unchanged. */
  recorded: boolean;
  /** When this was read, in seconds. */
  readAt: number;
}

/** Whether the member can make a ballot now. */
export const canCastSecretVote = (view: SecretVoteView): boolean =>
  view.phase === 'open' && !view.mine && view.enrolment === 'here' && view.poll.safe && view.state.members.length >= view.poll.minRoll;

export interface SecretVote {
  /**
   * `off`: the issue votes in the open (or this page cannot offer a secret vote).
   * `loading`: not known yet. `error`: the issue has a secret vote that could not be read.
   */
  status: 'off' | 'loading' | 'on' | 'error';
  /** Whether a secret vote could be set up here: the build knows ballot boxes and the page shows real data. */
  offered: boolean;
  view: SecretVoteView | null;
  /** Reads everything again. */
  refresh: () => Promise<void>;
}

const REFRESH_MS = 15_000;

const phaseOf = (poll: SecretPoll): SecretVotePhase =>
  Date.now() / 1000 < poll.closesAt ? 'open' : resultsAreOut(poll) ? 'results' : 'closed';

/**
 * An issue's secret vote, as the Vote stage shows it to the signed-in member.
 * Reads again every few seconds while the vote runs or is being counted: the
 * ballot lives on its organizer's node, which sends this page no events.
 */
export function useSecretVote(initiativeId: string | undefined): SecretVote {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const offered = secretVoteOffered();
  const [status, setStatus] = useState<SecretVote['status']>(offered ? 'loading' : 'off');
  const [view, setView] = useState<SecretVoteView | null>(null);
  const recorded = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!offered || !serverUrl || !publicKey || !initiativeId) return;
    try {
      const link = await secretVoteLinkOf(serverUrl, publicKey, initiativeId);
      if (!link) {
        setView(null);
        setStatus('off');
        return;
      }
      const state = await readSecretBallot(link, true);
      const poll = state.subject === initiativeId ? latestPoll(state, 'quadratic') : null;
      if (!poll) {
        setView(null);
        setStatus('off');
        return;
      }
      const key = `${link.contract}/${poll.id}/${publicKey}`;
      // Once found on the ledger a ballot stays there: no need to look again.
      if (recorded.current !== key && (await ballotIsRecorded(link, poll, publicKey))) recorded.current = key;
      const mine = myBallot(link, poll.id, publicKey);
      setView({
        link,
        state,
        poll,
        phase: phaseOf(poll),
        enrolment: await enrolmentOf(state, publicKey),
        mine,
        recorded: recorded.current === key,
        readAt: Date.now() / 1000,
      });
      setStatus('on');
    } catch (err) {
      console.error('Failed to read the secret vote:', err);
      // A reading that fails once the vote is on screen keeps what is shown.
      setStatus((s) => (s === 'on' ? 'on' : 'error'));
    }
  }, [offered, serverUrl, publicKey, initiativeId]);

  // Nothing left to wait for: the issue votes in the open (its own events
  // say when that changes), or every ballot is counted.
  const idle = status === 'off' || (!!view && view.phase === 'results' && view.poll.counted + view.poll.spoiled >= view.poll.cast);
  const tick = useCallback(() => (idle ? undefined : refresh()), [idle, refresh]);
  useLoadWhenReady(tick, offered, REFRESH_MS);

  return { status, offered, view, refresh };
}
