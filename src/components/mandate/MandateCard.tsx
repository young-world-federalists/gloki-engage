import React, { useState } from 'react';
import { Heart, Share2, ArrowRight, Printer } from 'lucide-react';
import { Button, Badge, PeopleCount } from '../shared';
import { useI18n } from '../../i18n';
import { useOrganization } from '../../hooks/useOrganization';
import { getCountryName } from '../../utils/countries';
import type { PublishedMandate } from '../../services/demo/fixtures/mandate';
import CauseLine from '../initiative/CauseLine';
import ImpactAssessmentCard from '../initiative/ImpactAssessmentCard';
import styles from './MandateCard.module.scss';

/** The scroll target id MandatePage puts on the full document. */
export const MANDATE_DOC_ANCHOR_ID = 'mandate-document';

/** ISO alpha-2 → flag emoji (regional indicator pair). */
function flagOf(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return '';
  const base = 0x1f1e6;
  return String.fromCodePoint(
    base + (code.toUpperCase().charCodeAt(0) - 65),
    base + (code.toUpperCase().charCodeAt(1) - 65),
  );
}

const COUNTRY_PREVIEW = 4;

interface MandateCardProps {
  mandate: PublishedMandate;
  /** Route ids — used to build a clean, pubkey-free share link (S11 P2). */
  communityId: string;
  mandateId: string;
  /** The community's name, when the store has it: the card then reads "Mandate of {community}". */
  communityName?: string;
  /** Live backer count, resolved by MandatePage — NOT the fixture's provenance
   *  figure, which disagreed with the panel directly below this card (S33).
   *  Leave it out when there is no count: the row is then not shown. */
  backers?: number;
  /** Primary CTA → expands the backing panel below the card. */
  onShowSupport: () => void;
  /** "View full" → scroll/route to the full published document. */
  onViewFull: () => void;
}

/**
 * The scannable, shareable hero atop the published mandate. One label-left list:
 * the problem, the winning solution (the mandate), and its provenance (reach,
 * jurisdiction, conviction). The primary action drives engagement (conviction),
 * not reading; the full document is one understated "View full" away.
 */
const MandateCard: React.FC<MandateCardProps> = ({ mandate, communityId, mandateId, communityName, backers, onShowSupport, onViewFull }) => {
  const { t, locale } = useI18n();
  // An organization reads everything but cannot back a mandate (services/organizationActor.ts).
  const { isOrganization } = useOrganization();
  const [copied, setCopied] = useState(false);
  const [showAllCountries, setShowAllCountries] = useState(false);
  const { provenance } = mandate;

  const share = async () => {
    // Route by community + initiative ids only — never leak the pubkey that rides
    // in the /initiative/:host/:agent/… path (S11 P2). BrowserRouter basename =
    // import.meta.env.BASE_URL; the /mandate/:communityId/:mandateId route resolves
    // without any key.
    const base = import.meta.env.BASE_URL.endsWith('/')
      ? import.meta.env.BASE_URL.slice(0, -1)
      : import.meta.env.BASE_URL;
    const url = `${window.location.origin}${base}/mandate/${communityId}/${mandateId}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: mandate.title, text: mandate.problem, url });
      } catch {
        /* user dismissed the share sheet */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked (insecure context) */
    }
  };

  const countries = mandate.countries;
  const shown = showAllCountries ? countries : countries.slice(0, COUNTRY_PREVIEW);

  return (
    <section className={styles.card} aria-labelledby="mandate-summary-eyebrow">
      <div className={styles.eyebrow}>
        {/* Visible eyebrow doubles as the section's accessible name (S32 F2) — the id sits
            on the text span, not the row, so the "Pending" badge isn't swept into the name. */}
        <span id="mandate-summary-eyebrow" className={styles.brand}>
          {communityName
            ? t('mandate.card.of', 'Mandate of {community}', { community: communityName })
            : t('mandate.card.eyebrow', 'Mandate summary')}
        </span>
        {mandate.status !== 'ratified' && (
          <Badge tone="warning" size="sm" className={styles.pending}>
            {t('mandate.statusPending', 'Targets not set yet')}
          </Badge>
        )}
      </div>

      <h1 className={styles.title}>{mandate.title}</h1>

      <dl className={styles.rows}>
        <div className={styles.row}>
          <dt className={styles.rowLabel}>{t('mandate.card.problemLabel', 'Problem')}</dt>
          <dd className={`${styles.rowValue} ${styles.problem}`}>{mandate.problem}</dd>
        </div>

        <div className={`${styles.row} ${styles.mandateRow}`}>
          <dt className={styles.rowLabel}>
            <span>{t('mandate.card.mandateLabel', 'Mandate')}</span>
            <button type="button" className={styles.linkBtn} onClick={onViewFull}>
              {t('mandate.card.viewFull', 'View full')}
              <ArrowRight size={16} aria-hidden />
            </button>
          </dt>
          <dd className={styles.rowValue}>
            <span className={styles.solBox}>{provenance.voteWinner}</span>
            <CauseLine
              className={styles.causeChip}
              causeId={mandate.causeId}
              causeText={mandate.causeText}
              causeRank={mandate.causeRank}
              causesLoaded={mandate.causeResolvable}
            />
          </dd>
        </div>

        {provenance.eligible > 0 && (
          <div className={styles.row}>
            <dt className={styles.rowLabel}>{t('mandate.card.voteRow', 'Vote')}</dt>
            <dd className={styles.rowValue}>
              <span className={styles.count}>
                {t('mandate.card.voteValue', '{voters} of {eligible} members voted', {
                  voters: provenance.voters.toLocaleString(locale),
                  eligible: provenance.eligible.toLocaleString(locale),
                })}
              </span>
              <PeopleCount className={styles.crowd} total={provenance.eligible} solid={Math.min(provenance.voters, provenance.eligible)} size={10} />
            </dd>
          </div>
        )}

        {/* Rows show only what there is to show: no reach or jurisdiction line for a mandate that has none. */}
        {provenance.participants > 0 && provenance.countries > 0 && (
        <div className={styles.row}>
          <dt className={styles.rowLabel}>{t('mandate.card.reachLabel', 'Reach')}</dt>
          <dd className={styles.rowValue}>
            {t('mandate.card.reachValue', '{people} people across {countries} countries', {
              people: provenance.participants.toLocaleString(locale),
              countries: provenance.countries,
            })}
          </dd>
        </div>
        )}

        {countries.length > 0 && (
        <div className={styles.row}>
          <dt className={styles.rowLabel}>{t('mandate.card.jurisdictionLabel', 'Countries concerned')}</dt>
          <dd className={styles.rowValue}>
            <ul className={styles.countries}>
              {shown.map((c) => (
                <li key={c} className={styles.country}>
                  <span className={styles.flag} aria-hidden>{flagOf(c)}</span>
                  {getCountryName(c, locale)}
                </li>
              ))}
            </ul>
            {countries.length > COUNTRY_PREVIEW && (
              <button type="button" className={styles.linkBtn} onClick={() => setShowAllCountries((v) => !v)}>
                {showAllCountries
                  ? t('mandate.card.viewLess', 'View less')
                  : t('mandate.card.viewAll', 'View all')}
                <ArrowRight size={16} aria-hidden />
              </button>
            )}
          </dd>
        </div>
        )}

        {typeof backers === 'number' && (
          <div className={styles.row}>
            <dt className={styles.rowLabel}>{t('mandate.card.convictionLabel', 'Backing')}</dt>
            <dd className={styles.rowValue}>
              {t('mandate.card.convictionValue', 'People backing this mandate: {n}', { n: backers.toLocaleString(locale) })}
              <span className={styles.note}>{t('mandate.card.convictionNote', 'people standing behind it now')}</span>
            </dd>
          </div>
        )}
      </dl>

      {mandate.assessments != null && mandate.assessments.length > 0 && (
        <section className={styles.impactSection} aria-labelledby="mandate-impact-heading">
          <h2 id="mandate-impact-heading" className={styles.impactHeading}>
            {t('impact.mandateHeading', 'Why we expected this to work')}
          </h2>
          {mandate.assessments.map((a, i) => (
            <ImpactAssessmentCard key={a.author} assessment={a} index={i + 1} />
          ))}
        </section>
      )}

      <div className={styles.actions}>
        {!isOrganization && (
          <Button variant="primary" size="md" className={styles.supportBtn} leftIcon={<Heart size={16} aria-hidden />} onClick={onShowSupport}>
            {t('mandate.card.showSupport', 'Back this mandate')}
          </Button>
        )}
        <Button variant="secondary" size="md" className={styles.shareBtn} leftIcon={<Share2 size={16} aria-hidden />} onClick={share}>
          {copied ? t('mandate.copied', 'Copied') : t('mandate.card.share', 'Share')}
        </Button>
      </div>
      <button type="button" className={`${styles.linkBtn} ${styles.printBtn}`} onClick={() => window.print()}>
        <Printer size={16} aria-hidden="true" /> {t('mandate.print', 'Print or save as PDF')}
      </button>
      <span className={styles.srStatus} role="status" aria-live="polite">
        {copied ? t('mandate.card.copiedStatus', 'Link copied to clipboard') : ''}
      </span>
    </section>
  );
};

export default MandateCard;
