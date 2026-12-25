import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { Code2, Copy, Check } from 'lucide-react';
import { InfoDisclosure } from '../shared';
import { useI18n } from '../../i18n';
import { formatDateTime } from '../../utils/formatDateTime';
import { getCountryName } from '../../utils/countries';
import { useMandateWords, type UseMandateResult } from '../../hooks/useMandate';
import {
  SECRET_PEOPLE,
  auditLines,
  dateLines,
  endingLines,
  methodLine,
  noWinnerLine,
  optionLines,
  optionText,
  quoteLine,
  votedLines,
  type MandateRecord,
} from '../../services/pathway/mandateRecord';
import { msgText } from '../../services/pathway/progressMessages';
import type { PublishedMandate } from '../../services/demo/fixtures/mandate';
import ImpactAssessmentCard from '../initiative/ImpactAssessmentCard';
import ResultReach from './ResultReach';
import styles from './MandateDocument.module.scss';

type MandateView = 'plain' | 'spec';

/** "2026-04-18" → a long date in the active locale (raw value on a bad date). */
function formatRatifiedDate(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Static, honest platform-level statement on verification (English in the data view;
 *  the on-screen copy is i18n'd, see mandate.verification.* keys). */
const VERIFICATION_STATEMENT =
  'The aim is one person, one vote. A person is verified when people who know them vouch that they are real. Gloki asks for no ID papers and no face scan. Every voter gets the same number of voting points, and nobody can buy more. Where a community lets only verified people vote, the app checks this before it shows the ballot. The vote record itself does not check it yet.';

/** The structured, machine-readable projection of the mandate: only what the record holds. */
function buildSpec(mandate: PublishedMandate, record: MandateRecord) {
  return {
    id: mandate.id,
    title: mandate.title,
    version: mandate.specVersion,
    status: mandate.status,
    ...(mandate.ratifiedOn ? { ratified_on: mandate.ratifiedOn } : {}),
    jurisdictions: mandate.countries,
    chosen: mandate.provenance.voteWinner,
    articles: mandate.articles.map((a) => ({ id: a.id, title: a.title, commitment: a.body })),
    indicators: mandate.indicators.map((i) => ({
      metric: i.label,
      target: i.target,
      baseline: i.baseline ?? '',
      cadence: i.cadence ?? '',
    })),
    vote: {
      outcome: record.outcome,
      voters: record.voters,
      // Null when the app that ended the vote did not record it: never today's count in its place.
      could_vote: record.eligible,
      // 'verified': verified members; 'members': every member on the list when the vote started.
      who_could_vote: record.who,
      ...(record.who === 'members' ? {
        members_at_start: record.listed,
        joined_in_the_7_days_before: record.recent,
        not_on_list_ballots: record.notOnListBallots,
      } : {}),
      not_verified_ballots: record.nonVerifiedBallots,
      off_ballot_ballots: record.offBallotBallots,
      secret: record.secret,
      ended: record.ending?.ended ?? null,
      closes_at: record.closesAt,
      options: record.options.map((o) => ({ text: o.text, hearts: o.hearts, people: o.people })),
      // As recorded by the app of the person who moved the issue on.
      moved: record.moves.map((e) => ({ stage: e.stage, at: e.at })),
      audited: false,
      binding: false,
      ...(record.who === 'members' ? {} : { verification: VERIFICATION_STATEMENT }),
    },
  };
}

interface MandateDocumentProps {
  /** `useMandate(issueId, communityId)`, read by the page. Its `record` must be set. */
  data: UseMandateResult;
  issueId: string;
  communityId: string;
  /** On screen only, after the first lines: backing, sharing and printing. Never printed. */
  actions?: React.ReactNode;
  /** The reader moves this issue on: a vote with no winner offers them a new issue from it. */
  canStartFrom?: boolean;
}

/**
 * The record of a mandate, in its document and print order (PLAN.md 5.2 W1-G):
 * 1 the title, under it "Mandate of {community}"; 2 who voted, of how many, and how far the
 * result reaches (ResultReach); 3 the problem; 4 what the voters chose, with its writer and the
 * cause it answers; 5 who does what; 6 how we will know it worked; 7 how the vote went (method, every
 * option's hearts and people, dates, how voting ended, the closing time, the audit); 8 the line
 * to quote it by, and on paper where and when the copy was made.
 *
 * It names the issue's movers and the winning solution's writer, nobody else, and never a
 * voter. A vote with no winner prints the line that says so and how the vote went, and no mandate.
 */
const MandateDocument: React.FC<MandateDocumentProps> = ({ data, issueId, communityId, actions, canStartFrom = false }) => {
  const { t, tn, locale } = useI18n();
  const words = useMandateWords(data, issueId, communityId);
  const { mandate, record, winner, winnerCause, credits } = data;
  const [view, setView] = useState<MandateView>('plain');
  const [copied, setCopied] = useState(false);
  // The moment named on the printed sheet: set as the print starts.
  const [printedAt, setPrintedAt] = useState(() => Date.now());
  useEffect(() => {
    const stamp = () => flushSync(() => setPrintedAt(Date.now()));
    window.addEventListener('beforeprint', stamp);
    return () => window.removeEventListener('beforeprint', stamp);
  }, []);

  const specJson = useMemo(() => (record ? JSON.stringify(buildSpec(mandate, record), null, 2) : ''), [mandate, record]);

  if (!record) return null;
  const say = (m: Parameters<typeof msgText>[2]) => msgText(t, tn, m);
  const won = record.outcome === 'winner';
  const title = words.title;
  const noWinner = noWinnerLine(record, words.fmt);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(specJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked (insecure context): the data stays on screen to copy by hand */
    }
  };

  const howVoted = (
    <section className={styles.decided} aria-labelledby="mandate-how-decided">
      <h2 id="mandate-how-decided" className={styles.sectionTitle}>{t('council.a.howHeading', 'How the vote went')}</h2>
      <p className={styles.decidedNote}>{say(methodLine(credits))}</p>
      {record.options.length > 0 && (
        <ul className={styles.options}>
          {optionLines(record).map((line) => (
            <li key={line.id} className={styles.option}>{optionText(t, tn, line, words.fmt)}</li>
          ))}
        </ul>
      )}
      {record.secret && <p className={styles.decidedNote}>{say(SECRET_PEOPLE())}</p>}
      <ul className={styles.dates}>
        {dateLines(record, words).map((m, i) => <li key={i}>{say(m)}</li>)}
      </ul>
      {endingLines(record, words).map((m, i) => <p key={`e${i}`} className={styles.decidedNote}>{say(m)}</p>)}
      {auditLines(record, words).map((m, i) => <p key={`a${i}`} className={styles.decidedNote}>{say(m)}</p>)}
      <div className={styles.verifyRow}>
        {/* A members vote does not ask whether anyone is verified. */}
        {record.who !== 'members' && (
          <InfoDisclosure label={t('mandate.verification.title', 'How people are verified')} className={styles.verifyInfo}>
            <p>{t('mandate.verification.body', VERIFICATION_STATEMENT)}</p>
          </InfoDisclosure>
        )}
        <p className={styles.decidedNote}>
          {t('council.a.earlyNote', 'Gloki is the app. The Global Democracy Initiative is the volunteer team that makes it, a project of Young World Federalists. This is an early version. The software has not been audited.')}{' '}
          <a href="https://globaldemocracyinitiative.org" target="_blank" rel="noopener noreferrer">globaldemocracyinitiative.org</a>
        </p>
      </div>
    </section>
  );

  const printedLine = (
    <p className={styles.printOnly}>
      {t('mandate.printedLine', 'Printed on {date} from {url}. Numbers can change after this date.', {
        date: formatDateTime(printedAt, locale),
        url: words.link,
      })}
    </p>
  );

  // A vote with no winner: the decision row, who voted, and how it was decided. No mandate.
  if (!won) {
    return (
      <article className={styles.document} aria-labelledby="mandate-title">
        <header className={styles.masthead}>
          <h1 id="mandate-title" className={styles.title}>{title}</h1>
          <p className={styles.caption}>{t('pathway.mandate.noWinnerTitle', 'The vote ended with no winner')}</p>
        </header>
        <div className={styles.lead}>
          {noWinner && <p className={styles.decision}>{say(noWinner)}</p>}
          {votedLines(record, words).map((m, i) => <p key={i} className={styles.leadNote}>{say(m)}</p>)}
          {canStartFrom && (
            <Link className={styles.newIssue} to={`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`}>
              {t('pathway.mandate.newIssueFrom', 'Start a new issue from this one')}
            </Link>
          )}
        </div>
        <ResultReach record={record} community={words.community} />
        {howVoted}
        {printedLine}
      </article>
    );
  }

  const signsKnown = mandate.indicators.length > 0;
  const ratified = mandate.status === 'ratified' && mandate.ratifiedOn ? formatRatifiedDate(mandate.ratifiedOn, locale) : '';

  return (
    <article className={styles.document} aria-labelledby="mandate-title">
      {/* 1. The title, then whose mandate it is: a line under the title, never a label above it. */}
      <header className={styles.masthead}>
        <h1 id="mandate-title" className={styles.title}>{title}</h1>
        <p className={styles.caption}>
          {data.communityName
            ? t('mandate.card.of', 'Mandate of {community}', { community: data.communityName })
            : t('mandate.card.brand', 'Mandate')}
        </p>
      </header>

      {/* 2. Who voted, of how many, then how far that reaches. */}
      <div className={styles.lead}>
        {votedLines(record, words).map((m, i) => <p key={i} className={i === 0 ? styles.leadFirst : styles.leadNote}>{say(m)}</p>)}
      </div>

      <ResultReach record={record} community={words.community} />

      {actions && <div className={styles.actions}>{actions}</div>}

      {view === 'plain' ? (
        <>
          {/* 3. The problem. */}
          <section className={styles.section} aria-labelledby="mandate-problem">
            <h2 id="mandate-problem" className={styles.sectionTitle}>{t('pathway.mandate.problemHeading', 'The problem')}</h2>
            {mandate.problem && <p className={styles.bodyText}>{mandate.problem}</p>}
            {mandate.countries.length > 0 && (
              <p className={styles.sectionNote}>
                {t('pathway.mandate.countries', 'Countries concerned: {countries}', {
                  countries: words.fmt.list(mandate.countries.map((c) => getCountryName(c, locale))),
                })}
              </p>
            )}
          </section>

          {/* 4. What the voters chose: the winning solution in full, its writer, the cause it answers. */}
          <section className={styles.section} aria-labelledby="mandate-chosen">
            <h2 id="mandate-chosen" className={styles.sectionTitle}>{t('council.a.chosenHeading', 'What the voters chose')}</h2>
            <p className={styles.chosen}>{winner?.text}</p>
            {winner?.author && (
              <p className={styles.sectionNote}>{t('pathway.mandate.writtenBy', 'Written by {name}', { name: words.name(winner.author) })}</p>
            )}
            {winnerCause?.kind === 'text' && (
              <p className={styles.sectionNote}>{t('pathway.mandate.answers', 'Answers: {cause}', { cause: words.fmt.quote(winnerCause.text) })}</p>
            )}
            {winnerCause?.kind === 'deleted' && (
              <p className={styles.sectionNote}>{t('pathway.mandate.answersDeleted', 'Answers a cause its writer deleted.')}</p>
            )}
          </section>

          {/* 5. Who does what. */}
          <section className={styles.section} aria-labelledby="mandate-steps">
            <h2 id="mandate-steps" className={styles.sectionTitle}>{t('pathway.mandate.stepsHeading', 'Who does what')}</h2>
            {mandate.articles.length > 0 ? (
              <ol className={styles.articles}>
                {mandate.articles.map((a) => (
                  <li key={a.id} className={styles.article}>
                    {a.title && <h3 className={styles.articleTitle}>{a.title}</h3>}
                    <p className={styles.articleBody}>{a.body}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.sectionNote}>{t('pathway.mandate.stepsNone', 'Its writer listed no steps.')}</p>
            )}
          </section>

          {/* 6. How we will know it worked: the writer's own signs and any review's, with their targets. */}
          <section className={styles.section} aria-labelledby="mandate-signs">
            <h2 id="mandate-signs" className={styles.sectionTitle}>{t('pathway.mandate.signsHeading', 'How we will know it worked')}</h2>
            {ratified && <p className={styles.sectionNote}>{t('mandate.ratifiedOn', 'Targets set on {date}', { date: ratified })}</p>}
            {!signsKnown && <p className={styles.sectionNote}>{t('pathway.mandate.signsNone', 'Its writer named no signs, and no review added any.')}</p>}
            {signsKnown && !mandate.indicators.some((ind) => ind.target) && (
              <p className={styles.sectionNote}>
                {t('mandate.indicatorsNoTargets', 'Measures named: {n}. No targets set yet.', { n: mandate.indicators.length })}
              </p>
            )}
            {signsKnown && (
              <dl className={styles.indicators}>
                {mandate.indicators.map((ind) => (
                  <div key={ind.label} className={styles.indicator}>
                    <dt className={styles.indicatorLabel}>{ind.label}</dt>
                    {/* Every <dt> has its <dd>: a pending line when there is no target. */}
                    <dd className={styles.indicatorTarget}>
                      {ind.target || t('mandate.indicatorPending', 'Target not yet set')}
                      {(ind.baseline || ind.cadence) && (
                        <span className={styles.indicatorMeta}>
                          {ind.baseline && (
                            <span className={styles.indicatorMetaItem}>
                              {t('mandate.indicatorBaseline', 'From {baseline}', { baseline: ind.baseline })}
                            </span>
                          )}
                          {ind.cadence && (
                            <span className={styles.indicatorMetaItem}>
                              {t('mandate.indicatorCadence', 'Measured {cadence}', { cadence: ind.cadence })}
                            </span>
                          )}
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {mandate.assessments != null && mandate.assessments.length > 0 && (
              <div className={styles.assessments}>
                <h3 className={styles.subTitle}>{t('impact.mandateHeading', 'Why we expected this to work')}</h3>
                {mandate.assessments.map((a, i) => (
                  <ImpactAssessmentCard key={a.author} assessment={a} index={i + 1} />
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <div className={styles.spec}>
          <div className={styles.specBar}>
            <span className={styles.specName}>
              <Code2 size={14} aria-hidden /> mandate.spec.json · v{mandate.specVersion}
            </span>
            <button type="button" className={styles.copyBtn} onClick={handleCopy}>
              {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
              {copied ? t('mandate.copied', 'Copied') : t('mandate.copyJson', 'Copy JSON')}
            </button>
          </div>
          <pre className={styles.specCode} tabIndex={0} aria-label={t('mandate.specCodeLabel', 'Machine-readable mandate specification')}>
            {specJson}
          </pre>
          <p className={styles.specNote}>
            {t('mandate.specNote', 'A structured version institutions can ingest, validate, and track against.')}
          </p>
          <span className={styles.srStatus} role="status" aria-live="polite">
            {copied ? t('mandate.copied', 'Copied') : ''}
          </span>
        </div>
      )}

      {/* 7. How the vote went. */}
      {howVoted}

      {/* 8. The line to quote it by, then (on paper) where and when this copy was made. */}
      <p className={styles.quote}>{say(quoteLine(record, words))}</p>

      <button type="button" className={styles.dataLink} onClick={() => setView(view === 'plain' ? 'spec' : 'plain')}>
        {view === 'plain' ? t('mandate.showData', 'Show as data (JSON)') : t('mandate.showText', 'Show as text')}
      </button>

      {printedLine}
    </article>
  );
};

export default MandateDocument;
