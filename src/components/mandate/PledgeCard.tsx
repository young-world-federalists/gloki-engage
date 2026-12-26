import React, { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import { dayWords, isStanding, type Pledge, type PledgeEvery, type PledgeUpdate, type UpdateStatus } from '../../services/pathway/pledges';
import type { PersonName } from '../../hooks/usePersonNames';
import styles from './pledges.module.scss';

export interface PledgeCardProps {
  pledge: Pledge;
  /** The pledger, as they chose to be shown (`usePledges().nameOf`). */
  nameOf: (p: Pledge, o?: { midSentence?: boolean }) => string;
  personName: PersonName;
  /** The reader's own. */
  mine: boolean;
  /** The reader is the starter or a co-author. */
  isMover: boolean;
  steps: readonly string[];
  now: number;
  onUpdate: () => void;
  onChange: () => void;
}

/** The site's name, which is what a reader needs before they follow a link. */
function siteOf(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return link;
  }
}

/**
 * One pledge, as a row of the list: who, what, and how it stands. A late update is said in the
 * same soft words as everything else, with no colour, chip or icon.
 */
const PledgeCard: React.FC<PledgeCardProps> = ({ pledge, nameOf, personName, mine, isMover, steps, now, onUpdate, onChange }) => {
  const { t, tn, locale } = useI18n();
  const id = useId();
  const nameId = `${id}-name`;
  const textId = `${id}-text`;
  const day = (d: string) => dayWords(d, locale, now);
  const name = nameOf(pledge);
  const standing = isStanding(pledge);
  const was = pledge.moves[pledge.moves.length - 1]?.from;
  const [latest, ...earlier] = pledge.updates;
  const step = steps[pledge.part];

  const every: Record<PledgeEvery, string> = {
    '1m': t('council.r.pledge.every.1m', 'Updates every month'),
    '3m': t('council.r.pledge.every.3m', 'Updates every 3 months'),
    '6m': t('council.r.pledge.every.6m', 'Updates every 6 months'),
    once: t('council.r.pledge.every.once', 'One update, when done'),
  };

  let state: string | null = null;
  if (pledge.ended) {
    const date = day(pledge.ended.day);
    state = pledge.ended.why
      ? t('council.r.pledge.endedWhy', 'Ended on {date}: {why}', { date, why: pledge.ended.why })
      : t('council.r.pledge.ended', 'Ended on {date}', { date });
  } else if (pledge.pausedUntil) {
    state = t('council.r.pledge.pausedUntil', 'Paused until {date}', { date: day(pledge.pausedUntil) });
  } else if (pledge.quiet) {
    state = pledge.quiet.kind === 'since'
      ? t('council.r.pledge.quietSince', 'No update since {date}', { date: day(pledge.quiet.day) })
      : t('council.r.pledge.quietNever', 'No update yet, due {date}', { date: day(pledge.quiet.day) });
  } else if (!mine && !latest && pledge.nextDue) {
    state = t('council.r.pledge.firstDue', 'First update due {date}', { date: day(pledge.nextDue) });
  }

  // Which buttons there are: when that changes, the pressed one is gone.
  const acts = mine ? (standing ? 'keep' : pledge.state === 'done' ? 'correct' : null) : standing && isMover ? 'log' : null;
  /** Several rows hold the same button: a screen reader hears whose each is, and which pledge. */
  const labelled = (key: string) => ({ id: `${id}-${key}`, 'aria-labelledby': `${id}-${key} ${nameId}`, 'aria-describedby': textId });

  return (
    <li className={styles.item} tabIndex={-1}>
      <h3 id={nameId} className={styles.name}>{mine ? t('council.r.pledge.nameYou', '{name} (you)', { name }) : name}</h3>
      <p id={textId} className={styles.words}>{pledge.text}</p>
      <div className={styles.facts}>
        {step && <p className={styles.note}>{t('council.r.pledge.part', 'Part: {step}', { step })}</p>}
        {pledge.scope && <p className={styles.note}>{t('council.r.pledge.scope', 'How much: {scope}', { scope: pledge.scope })}</p>}
        {pledge.cond && <p className={styles.note}>{t('council.r.pledge.cond', 'Only if: {cond}', { cond: pledge.cond })}</p>}
        <p className={styles.note}>
          {was
            ? t('council.r.pledge.byWas', 'By {date}, was: {was}', { date: day(pledge.by), was: day(was) })
            : t('council.r.pledge.by', 'By {date}', { date: day(pledge.by) })}
        </p>
        <p className={styles.note}>{every[pledge.every]}</p>
        {state && <p className={styles.note}>{state}</p>}
      </div>

      {latest && <Update update={latest} pledger={nameOf(pledge, { midSentence: true })} personName={personName} day={day} />}
      {earlier.length > 0 && (
        <details className={styles.earlier}>
          <summary className={styles.fold} aria-describedby={nameId}>
            {tn('council.r.update.earlier', earlier.length, { one: 'Show {n} earlier update', other: 'Show {n} earlier updates' })}
          </summary>
          <div className={styles.updates}>
            {earlier.map((u) => (
              <Update key={u.id} update={u} pledger={nameOf(pledge, { midSentence: true })} personName={personName} day={day} />
            ))}
          </div>
        </details>
      )}

      {acts && (
        <Acts key={acts}>
          {/* A late one says so above; a day gone by is not "next". */}
          {acts === 'keep' && pledge.nextDue && !pledge.quiet && (
            <p className={styles.note}>{t('council.r.pledge.nextUpdate', 'Next update: {date}', { date: day(pledge.nextDue) })}</p>
          )}
          <div className={styles.buttons}>
            {acts === 'keep' && (
              <>
                <Button {...labelled('update')} onClick={onUpdate}>{t('council.r.pledge.giveUpdate', 'Give an update')}</Button>
                <Button {...labelled('change')} variant="secondary" onClick={onChange}>{t('council.r.pledge.change', 'Change date, pause or end')}</Button>
              </>
            )}
            {acts === 'correct' && (
              <Button {...labelled('correct')} variant="secondary" onClick={onUpdate}>{t('council.r.pledge.correct', 'Correct this update')}</Button>
            )}
            {acts === 'log' && (
              <Button {...labelled('log')} variant="secondary" onClick={onUpdate}>{t('council.r.pledge.log', 'Log an update given at a meeting')}</Button>
            )}
          </div>
        </Acts>
      )}
    </li>
  );
};

/** The row's buttons. When they go while one has the focus (the pledge was ended), the row takes it. */
const Acts: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const own = ref.current;
    return () => {
      if (own?.contains(document.activeElement)) own.closest('li')?.focus({ preventScroll: true });
    };
  }, []);
  return <div ref={ref} className={styles.acts}>{children}</div>;
};

interface UpdateProps {
  update: PledgeUpdate;
  /** For inside a sentence. */
  pledger: string;
  personName: PersonName;
  day: (d: string) => string;
}

const Update: React.FC<UpdateProps> = ({ update, pledger, personName, day }) => {
  const { t } = useI18n();
  const status: Record<UpdateStatus, string> = {
    done: t('council.r.update.status.done', 'Done'),
    underway: t('council.r.update.status.underway', 'Under way'),
    stuck: t('council.r.update.status.stuck', 'Stuck'),
    notstarted: t('council.r.update.status.notstarted', 'Not started'),
  };
  return (
    <div className={styles.update}>
      <p className={styles.status}>{t('council.r.update.line', '{date}: {status}', { date: day(update.day), status: status[update.status] })}</p>
      <p className={styles.words}>{update.text}</p>
      {update.count && <p className={styles.note}>{t('council.r.update.count', 'Count: {count}', { count: update.count })}</p>}
      {update.link && (
        <a className={styles.link} href={update.link} target="_blank" rel="noopener noreferrer">
          {t('council.r.update.link', 'Link: {site}', { site: siteOf(update.link) })}
        </a>
      )}
      {update.logged && (
        <p className={styles.note}>
          {t('council.r.update.loggedFor', 'Logged by {logger} for {name}, given at a meeting', { logger: personName(update.by, { midSentence: true }), name: pledger })}
        </p>
      )}
    </div>
  );
};

export default PledgeCard;
