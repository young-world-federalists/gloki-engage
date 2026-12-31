import React, { useId, useLayoutEffect, useRef } from 'react';
import { Button, WhyFold } from '../shared';
import { useI18n } from '../../i18n';
import { dayOf, dayWords, isStanding, type Pledge, type PledgeEvery, type PledgeUpdate, type UpdateStatus } from '../../services/pathway/pledges';
import type { PersonName } from '../../hooks/usePersonNames';
import { pledgeRowId } from './resultIds';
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
  /** The name's heading level: under a section (3), or under a group with a heading of its own (4). */
  level: 3 | 4;
  now: number;
  ref?: React.Ref<HTMLLIElement>;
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
 * One pledge, as a row under its step: who, what, by when and how it stands, each said once. A late
 * update and a day gone by are said in the same soft words as everything else, with no colour, chip or
 * icon. An update's count is in "What we will count", with the pledger as they chose to be shown.
 */
const PledgeCard: React.FC<PledgeCardProps> = ({ pledge, nameOf, personName, mine, isMover, level, now, ref, onUpdate, onChange }) => {
  const { t, tn, locale } = useI18n();
  const id = useId();
  const nameId = `${id}-name`;
  const textId = `${id}-text`;
  const day = (d: string) => dayWords(d, locale, now);
  const name = nameOf(pledge);
  const standing = isStanding(pledge);
  const was = pledge.moves[pledge.moves.length - 1]?.from;
  const [latest, ...earlier] = pledge.updates;
  const Name = level === 3 ? 'h3' : 'h4';

  const every: Record<PledgeEvery, string> = {
    '1m': t('council.r.pledge.every.1m', 'updates every month'),
    '3m': t('council.r.pledge.every.3m', 'updates every 3 months'),
    '6m': t('council.r.pledge.every.6m', 'updates every 6 months'),
    once: t('council.r.pledge.every.once', 'one update, when done'),
  };

  const today = dayOf(now);
  const dates = { date: day(pledge.by), was: was ? day(was) : '' };
  const by = pledge.by < today
    ? was
      ? t('council.r.pledge.byPastWas', 'Was due {date}, was: {was}', dates)
      : t('council.r.pledge.byPast', 'Was due {date}', dates)
    : was
      ? t('council.r.pledge.byWas', 'By {date}, was: {was}', dates)
      : t('council.r.pledge.by', 'By {date}', dates);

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
      // The line above has just said that day.
      : pledge.quiet.day === pledge.by
        ? t('council.r.pledge.quietNone', 'No update yet')
        : t('council.r.pledge.quietNever', 'No update yet, due {date}', { date: day(pledge.quiet.day) });
  } else if (pledge.nextDue && pledge.nextDue !== pledge.by) {
    state = t('council.r.pledge.nextUpdate', 'Next update: {date}', { date: day(pledge.nextDue) });
  }

  // Which buttons there are: when that changes, the pressed one is gone.
  const acts = mine ? (standing ? 'keep' : pledge.state === 'done' ? 'correct' : null) : standing && isMover ? 'log' : null;
  /** Several rows hold the same button: a screen reader hears whose each is, and which pledge. */
  const labelled = (key: string) => ({ id: `${id}-${key}`, 'aria-labelledby': `${id}-${key} ${nameId}`, 'aria-describedby': textId });

  return (
    <li ref={ref} id={pledgeRowId(pledge.id)} className={styles.item} tabIndex={-1}>
      <Name id={nameId} className={styles.name}>{mine ? t('council.r.pledge.nameYou', '{name} (you)', { name }) : name}</Name>
      <p id={textId} className={styles.words}>{pledge.text}</p>
      {pledge.scope && <p className={styles.note}>{t('council.r.pledge.scope', 'How much: {scope}', { scope: pledge.scope })}</p>}
      {pledge.cond && <p className={styles.note}>{t('council.r.pledge.cond', 'Only if: {cond}', { cond: pledge.cond })}</p>}
      <p className={styles.note}>{standing ? `${by} · ${every[pledge.every]}` : by}</p>
      {latest && <Update update={latest} pledger={nameOf(pledge, { midSentence: true })} personName={personName} day={day} />}
      {earlier.length > 0 && (
        <WhyFold label={tn('council.r.update.earlier', earlier.length, { one: 'Show {n} earlier update', other: 'Show {n} earlier updates' })}>
          {earlier.map((u) => (
            <Update key={u.id} update={u} pledger={nameOf(pledge, { midSentence: true })} personName={personName} day={day} />
          ))}
        </WhyFold>
      )}
      {(state || acts) && (
        <div className={styles.row}>
          {state && <p className={styles.note}>{state}</p>}
          {acts && (
            <Acts key={acts}>
              {acts === 'keep' && (
                <>
                  <Button {...labelled('update')} onClick={onUpdate}>{t('council.r.pledge.giveUpdate', 'Give an update')}</Button>
                  <button type="button" className={styles.textButton} {...labelled('change')} onClick={onChange}>{t('council.r.pledge.change', 'Change or end')}</button>
                </>
              )}
              {acts === 'correct' && (
                <button type="button" className={styles.textButton} {...labelled('correct')} onClick={onUpdate}>{t('council.r.pledge.correct', 'Correct this update')}</button>
              )}
              {acts === 'log' && (
                <button type="button" className={styles.textButton} {...labelled('log')} onClick={onUpdate}>{t('council.r.pledge.log', 'Log an update for them')}</button>
              )}
            </Acts>
          )}
        </div>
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
  return <div ref={ref} className={styles.buttons}>{children}</div>;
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
  const logger = personName(update.by, { midSentence: true });
  // Someone else's "done" is a report: the pledge stays open until the pledger says so.
  const reported = update.logged && update.status === 'done';
  const said = reported ? t('council.r.update.reportedDone', 'Reported done by {logger}', { logger }) : status[update.status];
  return (
    <p className={styles.words}>
      <strong className={styles.fact}>{t('council.r.update.line', '{date}: {status}.', { date: day(update.day), status: said })}</strong>{' '}
      {update.text}
      {update.link && (
        <>
          {' '}
          <a className={styles.link} href={update.link} target="_blank" rel="noopener noreferrer">
            {t('council.r.update.link', 'Link: {site}', { site: siteOf(update.link) })}
          </a>
        </>
      )}
      {update.logged && !reported && (
        <span className={styles.soft}>
          {' '}
          {t('council.r.update.loggedFor', 'Logged by {logger} for {name}', { logger, name: pledger })}
        </span>
      )}
    </p>
  );
};

export default PledgeCard;
