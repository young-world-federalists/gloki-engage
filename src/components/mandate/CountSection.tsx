// "What we will count": what the winning solution counts and where it stood, the aim its authors
// set, and every count a pledger reported, as a dated list. Never one number above that list: it
// would be the word of whoever wrote last.
import React, { useMemo, useState } from 'react';
import { WhyFold } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { usePersonNames } from '../../hooks/usePersonNames';
import { dayOf, dayWords, reportedCounts, type ReportedCount } from '../../services/pathway/pledges';
import { aimOf } from '../../services/pathway/resultDates';
import ImpactAssessmentCard from '../initiative/ImpactAssessmentCard';
import { msg } from '../../services/pathway/progressMessages';
import AimSheet from './AimSheet';
import FactText from './FactText';
import { COUNT_ID } from './resultIds';
import styles from './result.module.scss';

/** Counts in view; the earlier ones wait behind one row. */
const SHOWN = 3;

interface CountSectionProps {
  issueId: string;
  communityId: string;
  data: UseMandateResult;
  pledges: UsePledges;
}

const CountSection: React.FC<CountSectionProps> = ({ issueId, communityId, data, pledges: held }) => {
  const { t, tn, locale } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const [setting, setSetting] = useState(false);
  const { mandate, properties, count, oldTarget } = data;
  const aim = useMemo(() => aimOf(properties), [properties]);
  const setter = usePersonNames(useMemo(() => (aim ? [aim.now.by] : []), [aim]), communityId);
  const reported = useMemo(() => reportedCounts(held.pledges), [held.pledges]);
  const day = (d: string) => dayWords(d, locale, held.now);

  const aimText = aim?.now.aim || oldTarget;
  const aimSet = (): string => {
    if (!aim) return t('council.r.count.aimOld', 'Who set it, and when, was not recorded.');
    const { by, setAt } = aim.now;
    const words = { name: setter(by, { midSentence: true }), date: day(dayOf(Date.parse(setAt))), was: aim.was?.aim ?? '' };
    // The record says who set it, and nobody checks that: only an author could have.
    if (held.movesIssue(by)) {
      return aim.was
        ? t('council.r.count.aimByWas', 'Set by {name} on {date}, was: {was}', words)
        : t('council.r.count.aimBy', 'Set by {name} on {date}', words);
    }
    return aim.was
      ? t('council.r.count.aimOnWas', 'Set on {date}, was: {was}', words)
      : t('council.r.count.aimOn', 'Set on {date}', words);
  };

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
        ? t('council.r.count.fromYoursLogged', 'your pledge, logged by {logger}', { logger })
        : t('council.r.count.fromYours', 'your pledge');
    }
    const name = held.nameOf(r.pledge, { midSentence: true });
    return r.logged
      ? t('council.r.count.fromLogged', 'pledge of {name}, logged by {logger}', { name, logger })
      : t('council.r.count.from', 'pledge of {name}', { name });
  };

  const named = more.join('; ');
  const line = (r: ReportedCount) => (
    <li key={r.id}>
      <FactText m={msg('council.r.count.line', '{date}: {count}', { date: day(r.day), count: r.count })} />
      <span className={styles.soft}> · {source(r)}</span>
    </li>
  );
  const latest = reported.slice(0, SHOWN);
  const earlier = reported.slice(SHOWN);

  return (
    <section className={styles.section} aria-labelledby={COUNT_ID}>
      <h2 id={COUNT_ID} tabIndex={-1} className={styles.heading}>{t('council.r.count.heading', 'What we will count')}</h2>
      <div className={styles.stack}>
        {count.count
          ? <p className={styles.text}>{count.count}</p>
          : <p className={styles.note}>{t('council.r.count.none', 'The winning solution does not say what to count.')}</p>}
        {(count.count || aimText) && (
          <ul className={styles.facts}>
            {count.count && (
              <li>
                {start
                  ? <FactText m={msg('council.r.count.start', 'At the start: {now}', { now: start })} />
                  : t('council.r.count.startUnknown', 'The starting figure was not recorded.')}
              </li>
            )}
            <li>
              {aimText
                ? <FactText m={msg('council.r.count.aim', 'Aim: {aim}', { aim: aimText })} />
                : t('council.r.count.aimNone', 'No aim set yet.')}
            </li>
          </ul>
        )}
        {aimText && <p className={styles.note}>{aimSet()}</p>}
        {held.isMover && (
          <button type="button" className={`${styles.textButton} ${styles.screenOnly}`} onClick={() => setSetting(true)}>
            {aimText ? t('council.r.count.changeAim', 'Change the aim') : t('council.r.count.setAim', 'Set the aim')}
          </button>
        )}
        {named && (
          <>
            <WhyFold
              className={styles.screenOnly}
              label={tn('council.r.count.more', more.length, { one: 'Also named: {n} more thing to count', other: 'Also named: {n} more things to count' }, { n: more.length })}
            >
              <ul className={styles.facts}>{more.map((sign) => <li key={sign}>{sign}</li>)}</ul>
            </WhyFold>
            <p className={`${styles.note} ${styles.paperOnly}`}>{t('council.r.count.moreList', 'Also named: {list}', { list: named })}</p>
          </>
        )}
      </div>

      {/* Off paper: a pledger's count would leave the group with their name on it. */}
      {held.ready && (reported.length > 0 || count.count) && (
        <div className={`${styles.stack} ${styles.screenOnly}`}>
          {reported.length === 0 ? (
            <p className={styles.note}>{t('council.r.count.reportedNone', 'No counts reported yet.')}</p>
          ) : (
            <>
              <p id="result-count-said" className={styles.note}>{t('council.r.count.reported', 'Self-reported, not checked:')}</p>
              <ul className={styles.facts} aria-labelledby="result-count-said">{latest.map(line)}</ul>
              {earlier.length > 0 && (
                <WhyFold label={tn('council.r.count.earlier', earlier.length, { one: 'Show {n} earlier count', other: 'Show {n} earlier counts' }, { n: earlier.length })}>
                  <ul className={styles.facts}>{earlier.map(line)}</ul>
                </WhyFold>
              )}
            </>
          )}
        </div>
      )}

      {mandate.assessments != null && mandate.assessments.length > 0 && (
          <div className={styles.stack}>
            <h3 className={styles.subheading}>{t('impact.mandateHeading', 'Why we expected this to work')}</h3>
            {mandate.assessments.map((a, i) => <ImpactAssessmentCard key={a.author} assessment={a} index={i + 1} />)}
          </div>
      )}

      {setting && <AimSheet issueId={issueId} current={aimText} before={aim?.now ?? null} onClose={() => setSetting(false)} onSaved={data.refresh} />}
    </section>
  );
};

export default CountSection;
