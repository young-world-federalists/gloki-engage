import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import type { TimetableKind } from '../../services/pathway/shortPath';
import { farCloseDays } from '../../services/pathway/farClose';
import FarCloseCheck from './FarCloseCheck';
import { localText, pickedMoment } from './nowNext/dates';
import { TIMETABLE_DATES, refusedDate, timetableFrom, type TimetableDate, type TimetableFormValue, type TimetableRefusal } from './timetableForm';
import styles from './TimetableFields.module.scss';

interface TimetableFieldsProps {
  value: TimetableFormValue;
  onChange: (next: TimetableFormValue) => void;
  /** Why the picked dates cannot be a timetable, from the last press on; null when they can. */
  refusal: TimetableRefusal | null;
  /** The presses so far: each new one with a refusal moves the focus to its date, if `takeFocus`. */
  attempt: number;
  /** False while a field above is wrong too: the first wrong field of the form takes the focus. */
  takeFocus: boolean;
  disabled?: boolean;
}

/** The preview's times say minutes, so it is worked out again each minute. */
const TICK_MS = 60_000;

/**
 * "How long should it take?" on the start form (docs/SHORT_PATHWAY.md): two fixed
 * lengths, each with the dates it would give, or three dates of the group's own.
 * Only for a new issue: an issue that exists never gets a timetable from a form.
 */
const TimetableFields: React.FC<TimetableFieldsProps> = ({ value, onChange, refusal, attempt, takeFocus, disabled }) => {
  const { t, locale } = useI18n();
  const id = useId();
  const refs = useRef<Partial<Record<TimetableDate, HTMLInputElement | null>>>({});
  const format = useMemo(() => pathwayFormat(locale), [locale]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  const wrong = refusal && value.kind === 'meetings' ? refusedDate(value, refusal) : null;
  useEffect(() => {
    if (attempt > 0 && takeFocus && wrong) refs.current[wrong]?.focus();
    // Only a new press moves the focus, never typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const kinds: { kind: TimetableKind; label: string; note: string }[] = [
    {
      kind: 'two',
      label: t('council.p.create.two', 'About two weeks'),
      note: t('council.p.create.twoNote', '3 days to agree and name causes, 7 days for solutions, 5 days to vote.'),
    },
    {
      kind: 'four',
      label: t('council.p.create.four', 'About four weeks'),
      note: t('council.p.create.fourNote', '10 days to agree and name causes, 10 days for solutions, 7 days to vote.'),
    },
    {
      kind: 'meetings',
      label: t('council.p.create.meetings', 'Around our meetings'),
      note: t('council.p.create.meetingsNote', 'You pick the dates.'),
    },
  ];
  const dateLabels: Record<TimetableDate, string> = {
    agreeBy: t('council.p.create.agreeBy', 'Agree and name causes until'),
    solutionsUntil: t('council.p.create.solutionsUntil', 'Add solutions until'),
    voteUntil: t('council.p.create.voteUntil', 'Vote until'),
  };
  const refusals: Record<TimetableRefusal, string> = {
    missing: t('council.p.create.missing', 'Pick all three dates.'),
    past: t('council.p.create.past', 'The first date must be later than now.'),
    order: t('council.p.create.order', 'Pick a date for solutions that comes after the first one.'),
    shortVote: t('council.p.create.shortVote', 'Give people at least 24 hours to vote.'),
    far: t('pathway.voteSetup.farCloseTick', 'This date is months away. Check the year, or say below that you mean it.'),
  };

  const voteUntil = pickedMoment({ kind: 'pick', text: value.voteUntil }, [], true);
  const farDays = value.kind === 'meetings' ? farCloseDays(voteUntil, now) : null;
  const planned = value.kind === 'meetings' ? null : timetableFrom(value, now);

  return (
    <fieldset className={styles.fields} disabled={disabled}>
      <legend className={styles.legend}>{t('council.p.create.legend', 'How long should it take?')}</legend>
      <div className={styles.kinds}>
        {kinds.map((k) => (
          <label key={k.kind} className={styles.kind}>
            <input
              type="radio"
              name={`${id}-kind`}
              checked={value.kind === k.kind}
              onChange={() => onChange({ ...value, kind: k.kind })}
              aria-labelledby={`${id}-${k.kind}`}
              aria-describedby={`${id}-${k.kind}-note`}
            />
            <span className={styles.kindWords}>
              <span id={`${id}-${k.kind}`} className={styles.kindName}>{k.label}</span>
              <span id={`${id}-${k.kind}-note`} className={styles.note}>{k.note}</span>
            </span>
          </label>
        ))}
      </div>

      {planned?.ok && (
        <p className={styles.preview}>
          {t('council.p.create.preview', 'Solutions from {a}. Vote from {b}. Vote closes {c}.', {
            a: format.time(planned.timetable.agreeBy),
            b: format.time(planned.timetable.solutionsUntil),
            c: format.time(planned.timetable.voteUntil),
          })}
        </p>
      )}

      {value.kind === 'meetings' && (
        <div className={styles.dates}>
          {TIMETABLE_DATES.map((d) => (
            <div key={d} className={styles.date}>
              <label htmlFor={`${id}-${d}`} className={styles.label}>{dateLabels[d]}</label>
              <input
                ref={(el) => { refs.current[d] = el; }}
                id={`${id}-${d}`}
                type="datetime-local"
                className={styles.input}
                value={value[d]}
                min={localText(new Date(now).toISOString(), true)}
                onChange={(e) => onChange({ ...value, [d]: e.target.value })}
                aria-invalid={wrong === d || undefined}
                aria-describedby={wrong === d ? `${id}-${d}-error` : undefined}
              />
              {wrong === d && refusal && (
                <p id={`${id}-${d}-error`} className={styles.error}>{refusals[refusal]}</p>
              )}
            </div>
          ))}
          {farDays !== null && voteUntil && (
            <FarCloseCheck
              days={farDays}
              date={format.time(voteUntil)}
              checked={value.farFor === value.voteUntil}
              onChange={(on) => onChange({ ...value, farFor: on ? value.voteUntil : undefined })}
              disabled={disabled}
            />
          )}
        </div>
      )}

      <p className={styles.help}>
        {t('council.p.create.help', "The dates show on the issue from the first day, in each reader's own time zone. You or a co-author can move a date later, never earlier.")}
      </p>
      <p className={styles.help}>
        {t('council.v.createByHand', 'You or a co-author opens solutions and starts the vote. When voting closes, the result shows by itself.')}
      </p>
    </fieldset>
  );
};

export default TimetableFields;
