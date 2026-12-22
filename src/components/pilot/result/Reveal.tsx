import React from 'react';
import clsx from 'clsx';
import { Badge, Banner } from '../../shared';
import { useT } from '../../../i18n';
import type { MethodResult, RoundResult } from '../../../services/pilot';
import { Section } from '../shared';
import DraftText from './DraftText';
import { decidedText, methodName, orderText, otherWinnerText, tieText, totalText, turnoutText, uncountedText } from './facts';
import styles from './Result.module.scss';

export interface RevealDraft {
  id: number;
  title: string;
  body: string;
}

interface RevealProps {
  result: RoundResult;
  drafts: readonly RevealDraft[];
  /** The words over the winning draft, translated. */
  heading: string;
  /** Why the other method has no column, translated; used only when it has none. */
  missing: string;
  /** Per draft id, whether its text is the one the ballot was made for. */
  textMatches?: Record<number, boolean>;
  /** Under the winning draft: the member page's recount line. */
  children?: React.ReactNode;
}

/** The result, for members and for anyone: the chosen draft, then both methods side by side. */
const Reveal: React.FC<RevealProps> = ({ result, drafts, heading, missing, textMatches, children }) => {
  const t = useT();
  const { deciding, comparison, winner, eligible } = result;
  const draftOf = (id: number) => drafts.find((d) => d.id === id);
  const titleOf = (id: number) => draftOf(id)?.title || t('pilot.result.untitled', 'Draft {n}', { n: id });
  const methods = comparison ? [deciding, comparison] : [deciding];
  const chosen = winner === null ? undefined : draftOf(winner);
  const tie = tieText(t, result);
  const uncounted = methods.map((m) => uncountedText(t, m)).filter(Boolean);

  return (
    <>
      <Section title={heading}>
        {winner === null ? (
          <Banner tone="info">{t('pilot.result.noWinner', 'No ballot was counted, so no draft was chosen.')}</Banner>
        ) : (
          <div className={styles.winner}>
            <p className={styles.winnerTitle} dir="auto">{titleOf(winner)}</p>
            <p className={styles.line}>{decidedText(t, result)}</p>
            {tie && <p className={styles.line}>{tie}</p>}
            <DraftText label={t('pilot.result.readText', 'Read the full text')} body={chosen?.body ?? ''} matches={textMatches?.[winner]} />
          </div>
        )}
        {children}
      </Section>

      <Section title={comparison ? t('pilot.result.compare.title', 'Two ways of counting') : t('pilot.result.compare.alone', 'How the drafts did')}>
        {comparison ? (
          <p className={styles.line}>{[otherWinnerText(t, result, titleOf), orderText(t, result)].filter(Boolean).join(' ')}</p>
        ) : (
          <p className={styles.line}>{missing}</p>
        )}
        <div className={clsx(styles.columns, styles.methods)}>
          {methods.map((m) => (
            <div key={m.kind} className={styles.method}>
              <span className={styles.methodName}>{methodName(t, m.kind)}</span>
              {m === deciding && <Badge size="sm">{t('pilot.result.decides', 'Decides')}</Badge>}
              <span className={styles.turnout}>{turnoutText(t, m, eligible)}</span>
            </div>
          ))}
        </div>
        <ol className={styles.drafts}>
          {deciding.order.map((id) => (
            <li key={id} className={styles.row}>
              <p className={clsx(styles.rowTitle, id === winner && styles.rowWinner)} dir="auto">
                {titleOf(id)}
                {id === winner && <> <Badge size="sm" tone="success">{t('pilot.result.chosen', 'Chosen')}</Badge></>}
              </p>
              <div className={styles.columns}>
                {methods.map((m) => <Bar key={m.kind} method={m} id={id} deciding={m === deciding} />)}
              </div>
            </li>
          ))}
        </ol>
        {methods.some((m) => m.kind === 'quadratic') && (
          <p className={styles.note}>{t('pilot.result.votesNotPeople', 'Quadratic votes are not people: each person had credits to spend and could give one draft several votes.')}</p>
        )}
        {uncounted.map((line) => <p key={line} className={styles.line}>{line}</p>)}
        {comparison && (
          <p className={styles.note}>{t('pilot.result.compare.limits', 'This is one small vote. It does not show how the two methods compare in general.')}</p>
        )}
      </Section>
    </>
  );
};

/** One draft under one method: its bar, its total with the unit, its place. */
const Bar: React.FC<{ method: MethodResult; id: number; deciding: boolean }> = ({ method, id, deciding }) => {
  const t = useT();
  const total = method.totals[id] ?? 0;
  const top = Math.max(...Object.values(method.totals), 1);
  const place = method.rank[id];
  const shared = Object.values(method.rank).filter((r) => r === place).length > 1;
  return (
    <div className={styles.cell}>
      <span className={styles.srOnly}>{methodName(t, method.kind)}: </span>
      <span className={styles.track} aria-hidden>
        <span className={clsx(styles.bar, deciding && styles.barDeciding)} style={{ width: `${(100 * total) / top}%` }} />
      </span>
      <span className={styles.total}>{totalText(t, method.kind, total)}</span>{' '}
      <span className={styles.place}>
        {shared ? t('pilot.result.placeShared', 'Place {n}, shared', { n: place }) : t('pilot.result.place', 'Place {n}', { n: place })}
      </span>
    </div>
  );
};

export default Reveal;
