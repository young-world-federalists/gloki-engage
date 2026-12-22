import React, { useId, useState } from 'react';
import clsx from 'clsx';
import { Minus, Plus } from 'lucide-react';
import { Card, InfoDisclosure } from '../../shared';
import { useT } from '../../../i18n';
import { rules, type Draft } from '../../../services/pilot';
import DraftWords from './DraftWords';
import { creditsText, votesText } from './words';
import styles from './vote.module.scss';

interface QuadraticBallotProps {
  drafts: Draft[];
  credits: number;
  votes: Record<number, number>;
  onChange: (votes: Record<number, number>) => void;
  onExplain: () => void;
}

/** Up to here one square on the picture is one credit at a fixed size; beyond, the squares shrink. */
const PICTURE_VOTES = 10;

/** The cost, drawn: n votes make a square n wide and n high, one small square per credit. */
const CostSquare: React.FC<{ votes: number }> = ({ votes }) => {
  const span = Math.max(votes, PICTURE_VOTES);
  const start = (span - votes) / 2;
  const cells = Array.from({ length: votes * votes }, (_, i) => i);
  return (
    <svg className={styles.costSquare} viewBox={`0 0 ${span} ${span}`} aria-hidden>
      {cells.map((i) => (
        <rect key={i} x={start + (i % votes) + 0.1} y={start + Math.floor(i / votes) + 0.1} width={0.8} height={0.8} />
      ))}
    </svg>
  );
};

const QuadraticBallot: React.FC<QuadraticBallotProps> = ({ drafts, credits, votes, onChange, onExplain }) => {
  const t = useT();
  const id = useId();
  const left = credits - rules.quadraticCost(votes);
  // Said when "One vote more" is pressed and there are too few credits. `turn` makes the same words new again.
  const [stopped, setStopped] = useState<{ words: string; turn: number } | null>(null);

  const set = (draft: number, n: number) => {
    const next = { ...votes, [draft]: n };
    if (n === 0) delete next[draft];
    setStopped(null);
    if (rules.quadraticProblem(next, credits, drafts.map((d) => d.id)) === null) onChange(next);
  };

  return (
    <>
      <p className={styles.lead}>
        {t('pilot.vote.quadratic.lead', 'You have {credits} credits. One vote for a draft costs 1, two cost 4, three cost 9. Caring a lot is expensive.', { credits })}
      </p>
      <div
        className={styles.explain}
        // The (i) opens itself; the research part only counts that it was opened.
        onClickCapture={(e) => { if ((e.target as Element).closest('[aria-haspopup="dialog"]')) onExplain(); }}
      >
        <span aria-hidden>{t('pilot.vote.quadratic.why', 'Why it works this way')}</span>
        <InfoDisclosure label={t('pilot.vote.quadratic.why', 'Why it works this way')}>
          <ul className={styles.why}>
            <li>{t('pilot.vote.quadratic.why1', 'A plain ballot shows what you like. This one also shows how much you care.')}</li>
            <li>{t('pilot.vote.quadratic.why2', 'Each extra vote for the same draft costs more than the one before: 1, then 3, then 5.')}</li>
            <li>{t('pilot.vote.quadratic.why3', 'So a few people who feel strongly can be heard, and nobody can take over the result cheaply.')}</li>
            <li>{t('pilot.vote.quadratic.why4', 'You can spread your credits over many drafts or put most of them on one. Both are fine.')}</li>
          </ul>
        </InfoDisclosure>
      </div>

      <div className={styles.counter}>
        <span className={styles.counterWords} role="status">
          {t('pilot.vote.quadratic.left', '{left} of {credits} credits left', { left, credits })}
        </span>
        <span className={styles.counterTrack} aria-hidden>
          <span className={styles.counterFill} style={{ width: `${(left / credits) * 100}%` }} />
        </span>
      </div>

      <p className={styles.srOnly} role="status">{stopped && <span key={stopped.turn}>{stopped.words}</span>}</p>

      <ul className={styles.drafts}>
        {drafts.map((draft) => {
          const n = votes[draft.id] ?? 0;
          const next = 2 * n + 1; // what one more vote adds to n squared
          const tooDear = next > left;
          const title = `${id}-${draft.id}`;
          const nextWords = tooDear
            ? t('pilot.vote.quadratic.tooDear', 'One more vote here costs {cost}. You have {left} left.', { cost: creditsText(t, next), left: creditsText(t, left) })
            : t('pilot.vote.quadratic.next', 'One more vote here costs {cost}.', { cost: creditsText(t, next) });
          return (
            <Card as="li" key={draft.id} className={clsx(styles.draft, n > 0 && styles.chosen)}>
              <DraftWords draft={draft} titleId={title} />
              <div className={styles.votes} role="group" aria-labelledby={title}>
                <button
                  type="button"
                  id={`${title}-less`}
                  className={styles.step48}
                  aria-label={t('pilot.vote.quadratic.minus', 'One vote less')}
                  aria-labelledby={`${title}-less ${title}`}
                  aria-disabled={n === 0}
                  onClick={() => { if (n > 0) set(draft.id, n - 1); }}
                >
                  <Minus size={22} aria-hidden />
                </button>
                <span className={styles.count} aria-live="polite">
                  <span className={styles.countVotes}>{votesText(t, n)}</span>
                  <span className={styles.countCost}>{n === 0 ? t('pilot.vote.quadratic.free', 'no cost') : creditsText(t, n * n)}</span>
                </span>
                <button
                  type="button"
                  id={`${title}-more`}
                  className={styles.step48}
                  aria-label={t('pilot.vote.quadratic.plus', 'One vote more')}
                  aria-labelledby={`${title}-more ${title}`}
                  aria-describedby={`${title}-next`}
                  aria-disabled={tooDear}
                  onClick={() => (tooDear ? setStopped({ words: nextWords, turn: (stopped?.turn ?? 0) + 1 }) : set(draft.id, n + 1))}
                >
                  <Plus size={22} aria-hidden />
                </button>
                <CostSquare votes={n} />
              </div>
              <p id={`${title}-next`} className={clsx(styles.next, tooDear && styles.nextStop)}>
                {nextWords}
              </p>
            </Card>
          );
        })}
      </ul>
    </>
  );
};

export default QuadraticBallot;
