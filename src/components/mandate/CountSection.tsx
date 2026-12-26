// "What we will count": what the winning solution counts and where it stood, the aim its authors
// set, and every count a pledger reported, as a dated list. Never one number above that list: it
// would be the word of whoever wrote last.
import React, { useMemo, useState } from 'react';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { usePersonNames } from '../../hooks/usePersonNames';
import { dayOf, dayWords, reportedCounts, type ReportedCount } from '../../services/pathway/pledges';
import { aimOf } from '../../services/pathway/resultDates';
import ImpactAssessmentCard from '../initiative/ImpactAssessmentCard';
import AimSheet from './AimSheet';
import styles from './result.module.scss';

interface CountSectionProps {
  issueId: string;
  communityId: string;
  data: UseMandateResult;
  pledges: UsePledges;
}

const CountSection: React.FC<CountSectionProps> = ({ issueId, communityId, data, pledges: held }) => {
  const { t, locale } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const [setting, setSetting] = useState(false);
  const { mandate, properties, count, oldTarget } = data;
  const aim = useMemo(() => aimOf(properties), [properties]);
  const setter = usePersonNames(useMemo(() => (aim ? [aim.now.by] : []), [aim]), communityId);
  const reported = useMemo(() => reportedCounts(held.pledges), [held.pledges]);
  const day = (d: string) => dayWords(d, locale, held.now);

  // The other signs its writer or an old review named, each with the target the old panel saved for it.
  const more = mandate.indicators
    .filter((sign) => sign.label !== count.count)
    .map((sign) => (sign.target ? `${sign.label} (${sign.target})` : sign.label));
  // The old panel could save a starting figure too.
  const start = count.now || mandate.indicators.find((sign) => sign.label === count.count)?.baseline || '';

  const source = (r: ReportedCount): string => {
    const logger = held.personName(r.by, { midSentence: true });
    if (me && r.pledge.author.toLowerCase() === me.toLowerCase()) {
      return r.logged
        ? t('council.r.count.fromYoursLogged', 'From your pledge, logged by {logger}', { logger })
        : t('council.r.count.fromYours', 'From your pledge');
    }
    const name = held.nameOf(r.pledge, { midSentence: true });
    return r.logged
      ? t('council.r.count.fromLogged', 'From the pledge of {name}, logged by {logger}', { name, logger })
      : t('council.r.count.from', 'From the pledge of {name}', { name });
  };

  return (
    <section className={styles.section} aria-labelledby="result-count">
      <h2 id="result-count" className={styles.heading}>{t('council.r.count.heading', 'What we will count')}</h2>
      <div className={`${styles.section} ${styles.groups}`}>
        <div className={styles.stack}>
          <p className={styles.text}>{count.count || t('council.r.count.none', 'The winning solution does not say what to count.')}</p>
          {count.count && (
            <p className={styles.note}>
              {start
                ? t('council.r.count.start', 'At the start: {now}', { now: start })
                : t('council.r.count.startUnknown', 'The starting figure was not recorded.')}
            </p>
          )}
          {more.length > 0 && (
            <p className={styles.note}>{t('council.r.count.more', 'Also named: {list}', { list: more.join('; ') })}</p>
          )}
        </div>
        <div className={styles.stack}>
          {aim ? (
            <>
              <p className={styles.text}>{t('council.r.count.aim', 'Aim: {aim}', { aim: aim.now.aim })}</p>
              <p className={styles.note}>
                {aim.was
                  ? t('council.r.count.aimByWas', 'Set by {name} on {date}, was: {was}', {
                    name: setter(aim.now.by, { midSentence: true }), date: day(dayOf(Date.parse(aim.now.setAt))), was: aim.was.aim,
                  })
                  : t('council.r.count.aimBy', 'Set by {name} on {date}', {
                    name: setter(aim.now.by, { midSentence: true }), date: day(dayOf(Date.parse(aim.now.setAt))),
                  })}
              </p>
            </>
          ) : oldTarget ? (
            <>
              <p className={styles.text}>{t('council.r.count.aim', 'Aim: {aim}', { aim: oldTarget })}</p>
              <p className={styles.note}>{t('council.r.count.aimOld', 'Who set it, and when, was not recorded.')}</p>
            </>
          ) : (
            <p className={styles.note}>{t('council.r.count.aimNone', 'No aim set yet.')}</p>
          )}
          {held.isMover && (
            <div className={`${styles.act} ${styles.screenOnly}`}>
              <Button variant="secondary" onClick={() => setSetting(true)}>
                {aim || oldTarget ? t('council.r.count.changeAim', 'Change the aim') : t('council.r.count.setAim', 'Set the aim')}
              </Button>
            </div>
          )}
        </div>

        {/* Off paper: a pledger's count would leave the group with their name on it. */}
        {held.ready && (
          <div className={`${styles.stack} ${styles.screenOnly}`}>
            <h3 className={styles.subheading}>{t('council.r.count.reported', 'Counts reported so far (self-reported, not checked)')}</h3>
            {reported.length === 0 ? (
              <p className={styles.note}>{t('council.r.count.reportedNone', 'None yet.')}</p>
            ) : (
              <ul className={styles.reports}>
                {reported.map((r) => (
                  <li key={r.id}>
                    <p className={styles.text}>{t('council.r.count.line', '{date}: {count}', { date: day(r.day), count: r.count })}</p>
                    <p className={styles.note}>{source(r)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {mandate.assessments != null && mandate.assessments.length > 0 && (
          <div className={styles.stack}>
            <h3 className={styles.subheading}>{t('impact.mandateHeading', 'Why we expected this to work')}</h3>
            {mandate.assessments.map((a, i) => <ImpactAssessmentCard key={a.author} assessment={a} index={i + 1} />)}
          </div>
        )}
      </div>

      {setting && <AimSheet issueId={issueId} current={aim?.now.aim ?? oldTarget} before={aim?.now ?? null} onClose={() => setSetting(false)} onSaved={data.refresh} />}
    </section>
  );
};

export default CountSection;
