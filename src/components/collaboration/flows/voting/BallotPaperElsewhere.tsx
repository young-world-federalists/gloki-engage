import React, { useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAppSelector } from '../../../../store/hooks';
import { useT } from '../../../../i18n';
import { Banner, Button, WhyFold } from '../../../shared';
import { importBallotKey, NO_MORE_PAPERS, takeBallotPaper, type CommunityPapers, type PaperPlace } from '../../../../services/contracts/secretBallot';
import { secretVoteOpenIn } from '../../../../services/openSecretVotes';
import styles from './SecretVote.module.scss';

interface BallotPaperElsewhereProps {
  /** The community's ballot papers as last read. */
  papers: CommunityPapers;
  /** Where the member's own paper (their last one) is. */
  place: PaperPlace;
  /** Whether this stands in a vote that goes by the paper in the other browser. */
  inVote?: boolean;
  /** That vote's voter list, as the ballot holds it: the key asked for is the one of a paper on it. */
  roll?: readonly bigint[];
  /** Called after this device took a key or a new paper. */
  onChanged: () => Promise<void> | void;
}

/**
 * For a member whose ballot paper is kept in another browser: bring its key
 * here, or take a new paper in this browser when the other one is gone. Not
 * while a secret vote of the community is open: its voter list is fixed, and a
 * replaced paper leaves the others fewer to stand among (secretVoteOpenIn).
 */
const BallotPaperElsewhere: React.FC<BallotPaperElsewhereProps> = ({ papers, place, inVote = false, roll, onChanged }) => {
  const t = useT();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [keyText, setKeyText] = useState('');
  const [keyRefused, setKeyRefused] = useState<'' | 'not-a-key' | 'wrong' | 'other'>('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<false | 'failed' | 'no-more' | 'vote-open'>(false);

  const takeKey = async () => {
    if (!publicKey) return;
    // A key is only of use here, and only kept, when it is the one behind a ballot paper of this member's in this community.
    const taken = await importBallotKey(papers, publicKey, keyText, roll).catch((err: unknown) => {
      console.error('Failed to take the ballot key:', err);
      return 'not-a-key' as const;
    });
    if (taken === 'not-a-key' || taken === 'wrong') {
      setKeyRefused(taken);
      return;
    }
    // Kept, and of no use for this: said, or the box empties and nothing seems to have happened.
    setKeyRefused(taken === 'other' ? 'other' : '');
    setKeyText('');
    await onChanged();
  };

  // Asked when the fold is opened, so that the button does not wait for it: the node's approval window
  // has to follow the press closely, or a phone's browser blocks it.
  const voteRuns = useRef<Promise<boolean> | null>(null);
  const lookForVote = () => {
    setFailed(false);
    const asked = secretVoteOpenIn(papers.communityId).catch((err: unknown) => {
      console.warn('Could not read the community\'s issues:', err);
      return false;
    });
    voteRuns.current = asked;
    void asked.then((runs) => { if (runs && voteRuns.current === asked) setFailed('vote-open'); });
  };

  const takeNew = async () => {
    setBusy(true);
    setFailed(false);
    try {
      if (await voteRuns.current) {
        setFailed('vote-open');
        return;
      }
      await takeBallotPaper(papers.communityId, true);
      await onChanged();
    } catch (err) {
      console.error('Failed to take a new ballot paper:', err);
      setFailed(err instanceof Error && err.name === NO_MORE_PAPERS ? 'no-more' : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const voteOpen = t('mechanisms.secret.newPaperVoteOpen', 'A secret vote is open in this community, and its voter list is fixed. If you replaced your ballot paper now, the ballots of the others would be less well hidden. You can take a new one once that vote has closed.');

  return (
    <div className={styles.stack}>
      {/* Outside a secret vote this is a note for later, never a warning: an open vote works from any browser, and saying
          "vote from that browser" above an open ballot left a tester unsure where their vote went (25 Dec 2026). Its title
          says first that there is nothing to do yet: a tester asked whether to press "Bring my ballot key here" (26 Dec 2026). */}
      <Banner
        tone={inVote ? 'warning' : 'info'}
        title={inVote
          ? t('mechanisms.secret.elsewhereTitle', 'Your ballot paper is in another browser')
          : t('mechanisms.secret.elsewhereLaterTitle', 'Nothing to do here until a secret vote opens')}
      >
        {/* What to do first; why behind "Why?" (26 Dec 2026, "walls of text"). */}
        {inVote
          ? t('pathway.vote.elsewhereShort', 'Send your vote from the browser that holds your ballot paper, or bring its ballot key here. That browser shows the key on this page, under “Vote from another device”.')
          : t('pathway.vote.elsewhereLaterShort', 'Open votes work from any browser, this one too. For a secret vote, use the browser you joined from, or bring its ballot key here.')}
        <WhyFold>
          <p>
            {inVote
              ? t('pathway.vote.elsewhereWhy', 'A secret ballot can only be sent with your ballot paper, and yours is kept in another browser. You can choose your hearts here, but the vote goes out only from there, or from here with its key.')
              : t('pathway.vote.elsewhereLaterWhy', 'Your ballot paper for this community\'s secret votes is kept in another browser, usually the one you joined from. When a secret vote opens, that browser shows the key on the vote\'s page, under “Vote from another device”.')}
          </p>
        </WhyFold>
        {inVote && place === 'here' && (
          <p className={styles.small}>
            {t('mechanisms.secret.newPaperLater', 'The new ballot paper you took in this browser counts from the next vote on. This vote was set up before it.')}
          </p>
        )}
      </Banner>
      <details className={styles.fold}>
        <summary className={styles.foldSummary}>
          <span>{t('mechanisms.secret.keyToggle', 'Bring my ballot key here')}</span>
          <ChevronDown size={16} className={styles.chev} aria-hidden />
        </summary>
        <div className={styles.foldBody}>
          {/* The other browser shows the key only on an open secret vote's page (SecretVoteNotice, keyOut). */}
          {!inVote && (
            <p className={styles.small}>
              {t('mechanisms.secret.keyWhereLater', 'You copy the key in the other browser, on the page of an open secret vote, under "Vote from another device". Until a secret vote opens there is no key to copy.')}
            </p>
          )}
          <textarea
            className={styles.code}
            rows={3}
            value={keyText}
            onChange={(e) => setKeyText(e.target.value)}
            aria-label={t('mechanisms.secret.keyLabel', 'Ballot key from your other device')}
            placeholder="gloki-ballot-key-1."
          />
          {keyRefused === 'not-a-key' && <p className={styles.refused}>{t('mechanisms.secret.keyRefused', 'That is not a ballot key.')}</p>}
          {keyRefused === 'wrong' && <p className={styles.refused}>{t('mechanisms.secret.keyWrong', 'That key does not belong to your ballot paper in this community.')}</p>}
          {keyRefused === 'other' && <p className={styles.refused}>{t('mechanisms.secret.keyOther', 'That key is yours, but it goes with another of your ballot papers, not the one needed here. Look for the key in your other browsers.')}</p>}
          <Button variant="secondary" size="sm" disabled={!keyText.trim()} onClick={() => void takeKey()}>
            {t('mechanisms.secret.keyUse', 'Use this key')}
          </Button>
        </div>
      </details>
      {place === 'elsewhere' && (
        <details className={styles.fold} onToggle={(e) => { if (e.currentTarget.open && !inVote) lookForVote(); }}>
          <summary className={styles.foldSummary}>
            <span>{t('mechanisms.secret.newPaperToggle', 'I cannot get to that browser')}</span>
            <ChevronDown size={16} className={styles.chev} aria-hidden />
          </summary>
          {inVote ? <div className={styles.foldBody}><p className={styles.small}>{voteOpen}</p></div> : <div className={styles.foldBody}>
            <p className={styles.small}>
              {t('mechanisms.secret.newPaperBody', 'Use this only if that browser is gone. Take a new ballot paper in this browser before the next secret vote is set up: a new paper counts only for votes set up after it. Your node asks you to confirm.')}
            </p>
            {failed === 'failed' && <p className={styles.refused}>{t('mechanisms.secret.newPaperFailed', 'The new ballot paper could not be taken. Try again.')}</p>}
            {failed === 'no-more' && <p className={styles.refused}>{t('mechanisms.secret.newPaperNoMore', 'You have taken a new ballot paper as often as a community allows. Bring the key of your last one here instead.')}</p>}
            {failed === 'vote-open' && <p className={styles.refused} role="alert">{voteOpen}</p>}
            <Button variant="secondary" size="sm" loading={busy} disabled={failed === 'vote-open'} onClick={() => void takeNew()}>
              {t('mechanisms.secret.newPaper', 'Take a new ballot paper here')}
            </Button>
          </div>}
        </details>
      )}
    </div>
  );
};

export default BallotPaperElsewhere;
