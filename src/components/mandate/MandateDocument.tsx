import React, { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { Code2, Copy, Check, CalendarCheck, ChevronDown } from 'lucide-react';
import { InfoDisclosure } from '../shared';
import { useI18n } from '../../i18n';
import { formatDateTime } from '../../utils/formatDateTime';
import type { PublishedMandate } from '../../services/demo/fixtures/mandate';
import styles from './MandateDocument.module.scss';

type MandateView = 'plain' | 'spec';

/** "2026-04-18" → a long date in the active locale (raw value on a bad date). */
function formatRatifiedDate(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Static, honest platform-level Sybil-resistance statement (English in the spec;
 *  the on-screen copy is i18n'd — see mandate.verification.* keys). Mirrors the
 *  web-of-trust / one-person-one-vote copy in IdentityTrust + VoteExplainer. */
const VERIFICATION_STATEMENT =
  'The aim is one person, one vote. A person is verified when people who know them vouch that they are real. Gloki asks for no ID papers and no face scan. Every voter gets the same number of voting points, and nobody can buy more. Where a community lets only verified people vote, the app checks this before it shows the ballot. The vote record itself does not check it yet.';

function turnoutPct(voters: number, eligible: number): number {
  return eligible > 0 ? Math.round((voters / eligible) * 100) : 0;
}

/** The structured, machine-readable projection of the mandate. */
function buildSpec(mandate: PublishedMandate) {
  return {
    id: mandate.id,
    title: mandate.title,
    version: mandate.specVersion,
    status: mandate.status,
    // Only what is known: an empty date or a zero is left out, never printed.
    ...(mandate.ratifiedOn ? { ratified_on: mandate.ratifiedOn } : {}),
    jurisdictions: mandate.countries,
    articles: mandate.articles.map((a) => ({ id: a.id, title: a.title, commitment: a.body })),
    indicators: mandate.indicators.map((i) => ({
      metric: i.label,
      target: i.target,
      baseline: i.baseline ?? '',
      cadence: i.cadence ?? '',
    })),
    provenance: {
      ...(mandate.provenance.participants > 0 ? { participants: mandate.provenance.participants } : {}),
      ...(mandate.provenance.countries > 0 ? { countries: mandate.provenance.countries } : {}),
      ...(mandate.provenance.deliberationMonths > 0 ? { deliberation_months: mandate.provenance.deliberationMonths } : {}),
      vote_winner: mandate.provenance.voteWinner,
      ...(mandate.provenance.convictionBackers > 0 ? { conviction_backers: mandate.provenance.convictionBackers } : {}),
      ...(mandate.provenance.eligible > 0
        ? {
            turnout: {
              voters: mandate.provenance.voters,
              eligible: mandate.provenance.eligible,
              percent: turnoutPct(mandate.provenance.voters, mandate.provenance.eligible),
            },
          }
        : {}),
      verification: VERIFICATION_STATEMENT,
    },
    adoption: {
      endorsements: mandate.adopters.filter((a) => a.level === 'endorsed').length,
      subscriptions: mandate.adopters.filter((a) => a.level === 'subscribed').length,
      claimed: mandate.adopters.filter((a) => !a.verified).length,
      verified: mandate.adopters.filter((a) => a.verified).length,
    },
  };
}

interface MandateDocumentProps {
  mandate: PublishedMandate;
}

/**
 * E1 — the published Mandate artifact. A credible, institution-grade document
 * with a plain-language reading and a machine-readable spec projection, framed
 * by a provenance strip that shows the mandate was *earned* through
 * deliberation, the vote, and sustained conviction — not merely asserted.
 */
const MandateDocument: React.FC<MandateDocumentProps> = ({ mandate }) => {
  const { t, locale } = useI18n();
  const [view, setView] = useState<MandateView>('plain');
  const [copied, setCopied] = useState(false);
  // Open on load: the measures are part of the text, and print needs them in the page.
  const [showIndicators, setShowIndicators] = useState(true);
  // The moment named on the printed sheet: set as the print starts (and in the
  // page before the browser takes its picture of it).
  const [printedAt, setPrintedAt] = useState(() => Date.now());
  useEffect(() => {
    const stamp = () => flushSync(() => setPrintedAt(Date.now()));
    window.addEventListener('beforeprint', stamp);
    return () => window.removeEventListener('beforeprint', stamp);
  }, []);

  const specJson = useMemo(() => JSON.stringify(buildSpec(mandate), null, 2), [mandate]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(specJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked (insecure context) — leave the spec on screen to copy by hand */
    }
  };

  const ratified = formatRatifiedDate(mandate.ratifiedOn, locale);

  return (
    <article className={styles.document} aria-label={t('mandate.docLabel', 'Published mandate')}>
      {/* One brand label everywhere (S23): the same "Gloki Mandate" the hero
          card leads with — not a second name ("A global community mandate"). The
          participants / countries / conviction stats + the provenance line lived
          here AND in the hero card above; dropped as dups so the document reads as
          the formal text (title → who ratified → the commitments), not a second
          stats card. */}
      <header className={styles.masthead}>
        {/* One status badge on the page: the summary card above carries it. */}
        <p className={styles.eyebrow}>{t('mandate.card.brand', 'Mandate')}</p>
        <h2 className={styles.title}>{mandate.title}</h2>
        {/* The date only exists once ratification has happened — showing it next to a
            "Pending ratification" badge contradicted the badge (S17). Now on its own line
            under the title; the status badge sits top-right in the eyebrow row (S32 F3). */}
        {mandate.status === 'ratified' && mandate.ratifiedOn && (
          <span className={styles.ratified}>
            <CalendarCheck size={14} aria-hidden />
            {t('mandate.ratifiedOn', 'Targets set on {date}', { date: ratified })}
          </span>
        )}
      </header>

      {view === 'plain' && (
        <div className={styles.plain}>
          {mandate.preamble?.trim() && <p className={styles.preamble}>{mandate.preamble}</p>}

          {mandate.articles.length > 0 && (
          <section className={styles.section} aria-labelledby="mandate-commitments">
            <h2 id="mandate-commitments" className={styles.sectionTitle}>
              {t('mandate.commitmentsTitle', 'What we commit to')}
            </h2>
            <ol className={styles.articles}>
              {mandate.articles.map((a) => (
                <li key={a.id} className={styles.article}>
                  {a.title && <h3 className={styles.articleTitle}>{a.title}</h3>}
                  <p className={styles.articleBody}>{a.body}</p>
                </li>
              ))}
            </ol>
          </section>
          )}

          {mandate.indicators.length > 0 && (
          <section className={styles.section} aria-labelledby="mandate-indicators">
            <h2 id="mandate-indicators" className={styles.sectionTitle}>
              <button
                type="button"
                className={styles.discloseToggle}
                aria-expanded={showIndicators}
                aria-controls="mandate-indicators-panel"
                onClick={() => setShowIndicators((v) => !v)}
              >
                {t('mandate.indicatorsTitle', 'How we’ll know it’s working')}
                <ChevronDown
                  size={18}
                  aria-hidden
                  className={`${styles.chevron}${showIndicators ? ` ${styles.chevronOpen}` : ''}`}
                />
              </button>
            </h2>
            {mandate.indicators.length > 0 && !mandate.indicators.some((ind) => ind.target) && (
              <p className={styles.sectionNote}>
                {t('mandate.indicatorsNoTargets', 'Measures named: {n}. No targets set yet.', { n: mandate.indicators.length })}
              </p>
            )}
            <div id="mandate-indicators-panel" className={styles.indicatorsPanel} hidden={!showIndicators}>
              <dl className={styles.indicators}>
              {mandate.indicators.map((ind) => (
                <div key={ind.label} className={styles.indicator}>
                  <dt className={styles.indicatorLabel}>{ind.label}</dt>
                  {/* Always emit the <dd> (a pending placeholder when there's no
                      target) so every <dt> has its required pair and the <dl>
                      stays well-formed. */}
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
            </div>
          </section>
          )}
        </div>
      )}

      {view === 'spec' && (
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
          <pre
            className={styles.specCode}
            tabIndex={0}
            aria-label={t('mandate.specCodeLabel', 'Machine-readable mandate specification')}
          >
            {specJson}
          </pre>
          <p className={styles.specNote}>
            {t(
              'mandate.specNote',
              'A structured version institutions can ingest, validate, and track against.',
            )}
          </p>
          <span className={styles.srStatus} role="status" aria-live="polite">
            {copied ? t('mandate.copied', 'Copied') : ''}
          </span>
        </div>
      )}

      {/* How this was decided (22 Dec 2026): the count of people, whom the mandate speaks
          for, and what it is not. It closes the text in both views. */}
      <section className={styles.decided} aria-labelledby="mandate-how-decided">
        <h2 id="mandate-how-decided" className={styles.sectionTitle}>{t('mandate.howDecided', 'How this result was reached')}</h2>
        <div className={styles.turnout}>
          {mandate.provenance.eligible > 0 && (
          <p className={styles.turnoutLine}>
            {t('mandate.turnoutLine', '{voters} of {eligible} members voted ({pct}%)', {
              voters: mandate.provenance.voters.toLocaleString(locale),
              eligible: mandate.provenance.eligible.toLocaleString(locale),
              pct: turnoutPct(mandate.provenance.voters, mandate.provenance.eligible),
            })}
          </p>
          )}
          <InfoDisclosure
            label={t('mandate.verification.title', 'How people are verified')}
            className={styles.verifyInfo}
          >
            <p>{t('mandate.verification.body', VERIFICATION_STATEMENT)}</p>
          </InfoDisclosure>
        </div>
        <p className={styles.decidedNote}>
          {t('mandate.speaksFor', 'This mandate speaks for the people who voted. It does not speak for a country or a wider public.')}
        </p>
        <p className={styles.decidedNote}>
          {t('mandate.notLaw', 'A mandate is the result of a vote among members. This is a pilot, so the result is not binding. It is not a law, and nobody is forced to follow it.')}
        </p>
        <p className={styles.decidedNote}>
          {t('mandate.pilotNote', 'Gloki is built by the Global Democracy Initiative, a project of Young World Federalists. It is a pilot. The software has not been audited.')}{' '}
          <a href="https://globaldemocracyinitiative.org" target="_blank" rel="noopener noreferrer">globaldemocracyinitiative.org</a>
        </p>
      </section>

      <button type="button" className={styles.dataLink} onClick={() => setView(view === 'plain' ? 'spec' : 'plain')}>
        {view === 'plain' ? t('mandate.showData', 'Show as data (JSON)') : t('mandate.showText', 'Show as text')}
      </button>

      {/* Only on paper: where and when this copy was made. */}
      <p className={styles.printOnly}>
        {t('mandate.printedLine', 'Printed on {date} from {url}. Numbers can change after this date.', {
          date: formatDateTime(printedAt, locale),
          url: window.location.href,
        })}
      </p>
    </article>
  );
};

export default MandateDocument;
