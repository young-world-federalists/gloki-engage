import React, { useEffect, useMemo, useState } from 'react';
import { useAppSelector } from '../../store/hooks';
import { useT, useTn } from '../../i18n';
import { Button } from '../shared';
import { useVoters } from '../../hooks/useVoters';
import { VOTERS, msgText } from '../../services/pathway/progressMessages';
import { secretVoteOffered } from '../../services/secretVote';
import { MIN_VOTERS, papersFor, readPapers } from '../../services/contracts/secretBallot';
import { NO_BALLOT_PAPERS } from '../../services/contracts/glokiEngageCommunity';
import styles from './SecretVoteChoice.module.scss';

/**
 * Whether a secret vote can start now, as far as the start sheet needs to know:
 * - `checking`: the members, their trust or the ballot papers are still being read;
 * - `ready`: at least MIN_VOTERS members who may vote have a ballot paper (`roll` of them);
 * - `tooFew`: fewer than that; `noPapers`: a community from before ballot papers;
 * - `failed`: the papers could not be read (the card offers "Try again");
 * - `unavailable`: this build or page offers no secret vote.
 */
export interface SecretChoiceState {
  status: 'checking' | 'ready' | 'tooFew' | 'noPapers' | 'failed' | 'unavailable';
  /** How many members would be on the voter list if the vote started now; null until known. */
  roll: number | null;
}

interface SecretVoteChoiceProps {
  issueId: string;
  communityId: string;
  /** Told whenever the state changes, so the sheet can offer "Secret" or say why not. */
  onChange?: (state: SecretChoiceState) => void;
}

/**
 * What the start sheet shows for a secret vote (its `secretChoice` slot, W1-B; wired by W2-1):
 * who would be on the voter list, counted now from the author's own copy of the community (counts
 * only, never names: the verified list is not public), and the three lines about what a secret
 * vote is and is not. The list itself is made at an author's set-up (SecretVoteOrganizer). Reads
 * the same as the old set-up card did, and writes nothing.
 */
const SecretVoteChoice: React.FC<SecretVoteChoiceProps> = ({ issueId, communityId, onChange }) => {
  const t = useT();
  const tn = useTn();
  const offered = secretVoteOffered();
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const communityName = useAppSelector((s) => String(s.communities.communityProperties[communityId]?.name ?? ''));
  const { ids, who } = useVoters(offered ? issueId : undefined, offered ? communityId : undefined);
  const [withPaper, setWithPaper] = useState<number | null>(null);
  const [noPapers, setNoPapers] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);

  // Who may vote if the vote started now (hooks/useVoters.ts), once every answer is in (a count from
  // half the answers would leave people out).
  const settled = ids !== null;
  const voters = useMemo(() => ids ?? [], [ids]);
  const membersVote = who === 'members';

  useEffect(() => {
    if (!offered || !settled) return undefined;
    let cancelled = false;
    readPapers(communityId, true).then(
      (papers) => {
        if (cancelled) return;
        setFailed(false);
        setWithPaper(papersFor(papers, voters).length);
      },
      (err: unknown) => {
        console.error('Failed to read the ballot papers:', err);
        if (cancelled) return;
        if (err instanceof Error && err.name === NO_BALLOT_PAPERS) setNoPapers(true);
        else setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [offered, settled, communityId, voters, asked]);

  const state: SecretChoiceState = !offered
    ? { status: 'unavailable', roll: null }
    : noPapers
      ? { status: 'noPapers', roll: null }
      : failed
        ? { status: 'failed', roll: null }
        : withPaper === null
          ? { status: 'checking', roll: null }
          : { status: withPaper >= MIN_VOTERS ? 'ready' : 'tooFew', roll: withPaper };
  useEffect(() => {
    onChange?.(state);
    // One call per change of what the sheet needs to know.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.roll]);

  if (!offered) return null;

  const memberCount = Array.isArray(members) ? members.length : 0;
  const unverified = memberCount - voters.length;
  const without = withPaper === null ? 0 : voters.length - withPaper;

  return (
    <div className={styles.choice}>
      {withPaper === null && !noPapers && !failed && (
        <p className={styles.line} role="status">{t('pathway.voteSetup.counting', 'Counting who would be on the voter list…')}</p>
      )}
      {withPaper !== null && (
        <>
          <p className={styles.line}>
            {tn('pathway.voteSetup.roll', withPaper, {
              one: '1 of the {m} members will be on the voter list.',
              other: '{r} of the {m} members will be on the voter list.',
            }, { r: withPaper, m: memberCount })}
          </p>
          {!membersVote && unverified > 0 && (
            <p className={styles.line}>
              {tn('pathway.voteSetup.unverified', unverified, {
                one: '1 member is not verified yet, so cannot be on it.',
                other: '{u} members are not verified yet, so cannot be on it.',
              }, { u: unverified })}
            </p>
          )}
          {without > 0 && membersVote && (
            <p className={styles.line}>
              {msgText(t, tn, VOTERS.noPaper(without, voters.length, communityName || t('pathway.mandate.theCommunity', 'the community')))}
            </p>
          )}
          {without > 0 && !membersVote && (
            <p className={styles.line}>
              {tn('pathway.voteSetup.noPaper', without, {
                one: '1 other member cannot be on it: they have not opened the community since secret votes began.',
                other: '{p} other members cannot be on it: they have not opened the community since secret votes began.',
              }, { p: without })}
            </p>
          )}
          {withPaper < MIN_VOTERS && (
            <p className={styles.refused}>
              {t('mechanisms.secret.tooFew', 'A secret vote needs at least {n} members who can vote and have a ballot paper.', { n: MIN_VOTERS })}
            </p>
          )}
        </>
      )}
      {noPapers && (
        <p className={styles.refused}>
          {t('mechanisms.secret.noPapers', 'This community has no ballot papers: it was created before secret votes. A secret vote needs a community created since.')}
        </p>
      )}
      {failed && (
        <div className={styles.retry}>
          <p className={styles.refused}>{t('mechanisms.secret.papersFailed', 'The ballot papers of this community could not be read.')}</p>
          <Button size="sm" variant="secondary" onClick={() => { setFailed(false); setAsked((n) => n + 1); }}>
            {t('common.retry', 'Try again')}
          </Button>
        </div>
      )}
      <p className={styles.line}>
        {t('pathway.voteSetup.line1', 'No name is attached to a ballot. But if there are few voters, or they all make the same choice, the result can still show how people voted.')}
      </p>
      <p className={styles.line}>
        {t('pathway.voteSetup.line2Start', 'The voter list is made when an author sets up the secret vote, from the members who can be on it then.')}
      </p>
      <p className={styles.line}>
        {t('pathway.voteSetup.line3', 'Results show after the closing time. You cannot end the vote early, change the closing time or undo this.')}
      </p>
    </div>
  );
};

export default SecretVoteChoice;
