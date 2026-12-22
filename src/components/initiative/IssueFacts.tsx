import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { SourceLinks } from '../shared';
import { useI18n } from '../../i18n';
import { useIssueDetails } from '../../hooks/useIssueDetails';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { TEXT_EDITED_PROPERTY, issueTextVersion, onIssueTextSaved } from '../../services/contracts/issueText';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import { getCountryByCode, getCountryName } from '../../utils/countries';
import styles from './IssueFacts.module.scss';

export interface IssueFactsProps {
  issueId: string;
  /** "Started {date}". Default true; off where the byline already says when. */
  showStarted?: boolean;
}

const SHOWN_COUNTRIES = 3;

/** A link's host, for a source with no title of its own. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * The facts slot of the issue page (PLAN.md 5.2 W1-F, O3 3.4): when it
 * started, "Edited {date}" once an author edited it, the countries affected
 * (three, then "and {n} more", which shows them all) and the sources, folded,
 * each by its title or its site. Nothing for a fact the issue does not have,
 * and nothing at all until the issue is read.
 */
const IssueFacts: React.FC<IssueFactsProps> = ({ issueId, showStarted = true }) => {
  // An edit made in this tab reads the issue's words again (the demo layer sends no events).
  const version = useSyncExternalStore(
    (listener) => onIssueTextSaved(issueId, listener),
    () => issueTextVersion(issueId),
  );
  return <Facts key={`${issueId} ${version}`} issueId={issueId} showStarted={showStarted} />;
};

const Facts: React.FC<Required<IssueFactsProps>> = ({ issueId, showStarted }) => {
  const { t, tn, locale } = useI18n();
  const details = useIssueDetails(issueId);
  const { properties } = useIssueSnapshot(issueId);
  const fmt = useMemo(() => pathwayFormat(locale), [locale]);
  const [allCountries, setAllCountries] = useState(false);
  // "and {n} more" goes once pressed: the focus goes to the whole list it opened.
  const countriesRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (allCountries) countriesRef.current?.focus();
  }, [allCountries]);

  if (!details) return null;
  const editedAt = properties[TEXT_EDITED_PROPERTY];
  const edited = editedAt && !Number.isNaN(Date.parse(editedAt)) ? editedAt : null;
  const countries = [...new Set(details.countries)];
  const shown = allCountries ? countries : countries.slice(0, SHOWN_COUNTRIES);
  const more = countries.length - shown.length;
  const sources = details.sources.map((s) => ({ url: s.url, label: s.title || hostOf(s.url) }));

  const parts: React.ReactNode[] = [];
  if (showStarted && details.createdAt) {
    parts.push(<span key="started">{t('pathway.problem.started', 'Started {date}', { date: fmt.day(details.createdAt) })}</span>);
  }
  if (edited) {
    parts.push(<span key="edited">{t('pathway.problem.editedOn', 'Edited {date}', { date: fmt.day(edited) })}</span>);
  }
  if (countries.length > 0) {
    parts.push(
      <span key="countries" ref={countriesRef} tabIndex={allCountries ? -1 : undefined} className={styles.countries}>
        <span className={styles.spoken}>{t('pathway.problem.countriesFact', 'Countries affected:')} </span>
        {shown.map((code, i) => (
          <React.Fragment key={code}>
            {i > 0 && ', '}
            <span className={styles.country}>
              <span aria-hidden>{getCountryByCode(code).flag}</span> {getCountryName(code, locale)}
            </span>
          </React.Fragment>
        ))}
        {more > 0 && (
          <>
            {' '}
            <button type="button" className={styles.more} onClick={() => setAllCountries(true)}>
              {tn('pathway.problem.moreCountries', more, { one: 'and 1 more', other: 'and {n} more' })}
            </button>
          </>
        )}
      </span>,
    );
  }

  if (parts.length === 0 && sources.length === 0) return null;
  return (
    <div className={styles.facts}>
      {parts.length > 0 && (
        <p className={styles.line}>
          {parts.map((part, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className={styles.dot} aria-hidden> · </span>}
              {part}
            </React.Fragment>
          ))}
        </p>
      )}
      {sources.length > 0 && (
        <details className={styles.sources}>
          <summary className={styles.summary}>
            {tn('pathway.problem.sourcesCount', sources.length, { one: 'Source (1)', other: 'Sources ({n})' })}
          </summary>
          <SourceLinks sources={sources} className={styles.sourceList} />
        </details>
      )}
    </div>
  );
};

export default IssueFacts;
