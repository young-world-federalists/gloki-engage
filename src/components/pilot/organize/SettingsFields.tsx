import React from 'react';
import { useI18n } from '../../../i18n';
import { Banner, SegmentedControl } from '../../shared';
import { Field, Section } from '../shared';
import { closeAdvice, LIVE_MOMENTS, toIso, type FormProblem, type FormProblems, type LiveMoment, type NumberRule, type SettingsForm } from './settingsForm';
import { whenBoth } from './whenBoth';
import { methodName, momentHint, momentName, problemText, ruleHint, ruleName } from './words';
import styles from './organize.module.scss';

export interface SettingsFieldsProps {
  form: SettingsForm;
  onChange: (form: SettingsForm) => void;
  /** What to say beside the fields; empty until the organizer has tried to save. */
  problems: FormProblems;
  disabled?: boolean;
  /** The heading level of the parts: 2 on a page of their own, 3 inside a section. */
  level?: 2 | 3;
}

/** One date and time, said back in words. */
const TimeField: React.FC<{
  label: string; hint?: string; value: string; onChange: (value: string) => void; problem?: FormProblem; disabled?: boolean; required?: boolean;
}> = ({ label, hint, value, onChange, problem, disabled, required }) => {
  const { t, locale } = useI18n();
  const iso = toIso(value);
  return (
    <div>
      <Field type="datetime-local" label={label} hint={hint} value={value} onChange={onChange} error={problemText(t, problem)} disabled={disabled} required={required} />
      {iso && <p className={styles.echo}>{whenBoth(t, iso, locale)}</p>}
    </div>
  );
};

/** Every field of a round's rules: the dates, the method that decides, the live moments, the numbers. */
const SettingsFields: React.FC<SettingsFieldsProps> = ({ form, onChange, problems, disabled, level = 2 }) => {
  const { t } = useI18n();
  const advice = closeAdvice(form);
  const setMoment = (key: LiveMoment, part: Partial<SettingsForm['moments'][LiveMoment]>) =>
    onChange({ ...form, moments: { ...form.moments, [key]: { ...form.moments[key], ...part } } });

  const numberField = (rule: NumberRule) => (
    <Field
      key={rule}
      type="number"
      inputMode="numeric"
      label={ruleName(t, rule)}
      hint={ruleHint(t, rule)}
      value={form.numbers[rule]}
      onChange={(value) => onChange({ ...form, numbers: { ...form.numbers, [rule]: value } })}
      error={problemText(t, problems[rule])}
      disabled={disabled}
    />
  );

  return (
    <>
      <Section level={level} title={t('pilot.organize.dates.title', 'Dates')}>
        <div className={styles.fields}>
          <TimeField
            label={t('pilot.organize.dates.joinBy', 'Joining and writing end')}
            hint={t('pilot.organize.dates.joinByHint', 'After this nobody can write, revise or co-sign.')}
            value={form.joinBy}
            onChange={(joinBy) => onChange({ ...form, joinBy })}
            problem={problems.joinBy}
            disabled={disabled}
            required
          />
          <TimeField
            label={t('pilot.organize.dates.voteCloses', 'Voting closes')}
            hint={t('pilot.organize.dates.voteClosesHint', 'Leave several days for voting, and end on a weekday afternoon. Once voting opens, this time cannot be moved by anyone.')}
            value={form.voteCloses}
            onChange={(voteCloses) => onChange({ ...form, voteCloses })}
            problem={problems.voteCloses}
            disabled={disabled}
            required
          />
          {advice.length > 0 && (
            <Banner tone="warning">
              {advice.includes('short') && <p className={styles.plain}>{t('pilot.organize.dates.short', 'This leaves less than two days to vote. If the server is down for a day, people lose their chance.')}</p>}
              {advice.includes('weekend') && <p className={styles.plain}>{t('pilot.organize.dates.weekend', 'This is a weekend. The people who look after the ballot boxes have to be reachable at the close.')}</p>}
            </Banner>
          )}
        </div>
      </Section>

      <Section level={level} title={t('pilot.organize.method.title', 'Which ballot decides')}>
        <SegmentedControl
          fullWidth
          ariaLabel={t('pilot.organize.method.title', 'Which ballot decides')}
          value={form.decides}
          onChange={(decides) => { if (!disabled) onChange({ ...form, decides }); }}
          options={[
            { value: 'approval', label: methodName(t, 'approval') },
            { value: 'quadratic', label: methodName(t, 'quadratic') },
          ]}
        />
        <p className={styles.note}>
          {form.decides === 'approval'
            ? t('pilot.organize.method.approvalWhat', 'Each person ticks every draft they can support. The draft with the most ticks wins.')
            : t('pilot.organize.method.quadraticWhat', 'Each person spreads credits over the drafts. Each further vote for the same draft costs more. The draft with the most votes wins.')}
        </p>
        <p className={styles.note}>
          {t('pilot.organize.method.other', 'People fill in both ballots. The other one is recorded for comparison and breaks a tie. This choice is fixed once voting opens.')}
        </p>
      </Section>

      <Section level={level} title={t('pilot.organize.moments.title', 'Live moments')}>
        <p className={styles.note}>{t('pilot.organize.moments.what', 'All optional. Leave a date empty if there is no such call.')}</p>
        <div className={styles.fields}>
          {LIVE_MOMENTS.map((key) => (
            <div key={key} className={styles.stack} role="group" aria-label={momentName(t, key)}>
              <TimeField
                label={momentName(t, key)}
                hint={momentHint(t, key)}
                value={form.moments[key].at}
                onChange={(at) => setMoment(key, { at })}
                problem={problems[`${key}.at`]}
                disabled={disabled}
              />
              <Field
                type="url"
                inputMode="url"
                label={t('pilot.organize.moments.link', 'Link to the call (optional)')}
                placeholder="https://"
                value={form.moments[key].link}
                onChange={(link) => setMoment(key, { link })}
                error={problemText(t, problems[`${key}.link`])}
                disabled={disabled}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section level={level} title={t('pilot.organize.rules.title', 'Rules of this round')}>
        <p className={styles.note}>{t('pilot.organize.rules.what', 'These defaults suit a group of 15 to 25. Everyone in the round can see them.')}</p>
        <div className={styles.fields}>
          {numberField('minCosigners')}
          {numberField('maxDraftsPerPerson')}
          {numberField('textLimit')}
          {numberField('credits')}
        </div>
      </Section>
    </>
  );
};

export default SettingsFields;
