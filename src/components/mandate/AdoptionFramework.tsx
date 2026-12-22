import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { HeartHandshake, Globe, Plus, ShieldCheck, ChevronDown } from 'lucide-react';
import { Badge, Banner, Button, CountryFlag, Modal, ProgressBar } from '../shared';
import { useI18n } from '../../i18n';
import { useOrganization } from '../../hooks/useOrganization';
import { useDemoMode } from '../../hooks/useDemoMode';
import type { TFunction } from '../../i18n';
import {
  getAdopters,
  addEndorsement,
  type EndorsementInput,
} from './MandatePage.demo';
import type { AdopterType, AdoptionLevel, MandateAdopter } from '../../services/demo/fixtures/mandate';
import styles from './AdoptionFramework.module.scss';

const ADOPTER_TYPES: AdopterType[] = ['youth-network', 'government', 'ngo', 'academic', 'intergov'];

function typeLabel(type: AdopterType, t: TFunction): string {
  switch (type) {
    case 'youth-network':
      return t('mandate.typeYouth', 'Youth network');
    case 'government':
      return t('mandate.typeGov', 'Government');
    case 'ngo':
      return t('mandate.typeNgo', 'NGO');
    case 'academic':
      return t('mandate.typeAcademic', 'Academic');
    case 'intergov':
      return t('mandate.typeIntergov', 'International body');
  }
}

/** Format a fixture `since` value (ISO `YYYY-MM`) as a localized month + year. */
function formatSince(value: string, locale: string): string {
  const d = new Date(`${value}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(locale, { year: 'numeric', month: 'short' });
}

interface AdoptionFrameworkProps {
  /** Resolved mandate id (fixture key), e.g. "water". */
  mandateId: string;
}

/**
 * E2 — the adoption framework. Shows who has endorsed or subscribed to the
 * mandate and the progress they're reporting, and lets the viewer add their own
 * organization (optimistic, session-local) so the mandate→action loop is felt.
 */
const AdoptionFramework: React.FC<AdoptionFrameworkProps> = ({ mandateId }) => {
  const { t, locale } = useI18n();
  const { organization } = useOrganization();
  // Adopting is designed, not built: only the demo page has the list and the form.
  const isDemo = useDemoMode();
  const [adopters, setAdopters] = useState<MandateAdopter[]>(() => getAdopters(mandateId, isDemo));
  const [modalOpen, setModalOpen] = useState(false);
  const [justAddedName, setJustAddedName] = useState<string | null>(null);
  const [showAdopters, setShowAdopters] = useState(false);

  // Re-sync if the mandate changes (e.g. navigating between mandates).
  const [adoptersFor, setAdoptersFor] = useState(mandateId);
  if (mandateId !== adoptersFor) {
    setAdoptersFor(mandateId);
    setAdopters(getAdopters(mandateId, isDemo));
  }

  const summary = useMemo(() => {
    const endorsed = adopters.filter((a) => a.level === 'endorsed').length;
    const subscribed = adopters.filter((a) => a.level === 'subscribed').length;
    const countries = new Set(adopters.filter((a) => a.country).map((a) => a.country)).size;
    return { total: adopters.length, endorsed, subscribed, countries };
  }, [adopters]);

  const handleSubmit = (input: EndorsementInput) => {
    if (!isDemo) return; // the form is not on a real page; nothing real records an endorsement
    const added = addEndorsement(mandateId, input);
    setAdopters((prev) => [added, ...prev]);
    setJustAddedName(added.name);
    setModalOpen(false);
  };

  return (
    <section className={styles.adoption} aria-labelledby="adoption-heading">
      <header className={styles.header}>
        <div className={styles.headingRow}>
          <HeartHandshake size={20} aria-hidden className={styles.headingIcon} />
          <h2 id="adoption-heading" className={styles.heading}>
            {t('mandate.adoptionTitle', 'From mandate to action')}
          </h2>
        </div>
        {isDemo && (
          <p className={styles.intro}>
            {t(
              'mandate.adoptionIntro',
              'Organisations endorse the mandate, subscribe to act on it, and report their progress back to the community.',
            )}
          </p>
        )}
      </header>

      {!isDemo ? (
        <p className={styles.notYet}>
          {t('mandate.adoptionNotYet', 'Organisations cannot adopt a mandate in the app yet. To respond, write to the community or contact us.')}{' '}
          <Link to="/identity/contact">{t('contact.title', 'Contact Gloki')}</Link>
        </p>
      ) : (
      <>
      <div className={styles.summary}>
        <p className={styles.summaryHeadline}>
          {summary.total === 0
            ? t('mandate.adoptionNone', 'No organisation has responded yet.')
            : t('mandate.adoptionCount', 'Organisations that have responded: {n}', {
                n: summary.total,
              })}
        </p>
        <p className={styles.summaryBreakdown} hidden={summary.total === 0}>
          {t(
            'mandate.adoptionBreakdown',
            '{endorsed} endorsing · {subscribed} subscribed and reporting · across {countries} {countryWord}',
            {
              endorsed: summary.endorsed,
              subscribed: summary.subscribed,
              countries: summary.countries,
              countryWord: t(
                summary.countries === 1 ? 'mandate.country.one' : 'mandate.country.other',
                summary.countries === 1 ? 'country' : 'countries',
              ),
            },
          )}
        </p>
        {/* S33 — an organization session already knows who it is, so the CTA
            names them instead of asking again. */}
        <Button
          variant="primary"
          size="sm"
          leftIcon={<Plus size={16} aria-hidden />}
          onClick={() => setModalOpen(true)}
        >
          {organization
            ? t('mandate.adoptCtaOrg', 'Respond as {name}', { name: organization.name })
            : t('mandate.adoptCta', 'Add your organisation')}
        </Button>
      </div>

      {justAddedName && (
        <Banner
          tone="success"
          onDismiss={() => setJustAddedName(null)}
          dismissLabel={t('common.dismiss', 'Dismiss')}
          className={styles.thanks}
        >
          {t('mandate.adoptThanks', '{name} is on the list in this demo. Nothing was sent.', {
            name: justAddedName,
          })}
        </Banner>
      )}

      {/* The summary above already states the count + breakdown, so the full
          list is one tap away rather than a standing wall (W4 4.7). */}
      {adopters.length > 0 && (
      <button
        type="button"
        className={styles.discloseToggle}
        aria-expanded={showAdopters}
        aria-controls="adopters-panel"
        onClick={() => setShowAdopters((v) => !v)}
      >
        {showAdopters
          ? t('mandate.adoption.hideList', 'Hide the list')
          : t('mandate.adoption.showAll', 'Show all {n} organisations', { n: adopters.length })}
        <ChevronDown
          size={18}
          aria-hidden
          className={`${styles.chevron}${showAdopters ? ` ${styles.chevronOpen}` : ''}`}
        />
      </button>
      )}

      <ul id="adopters-panel" className={styles.list} hidden={!showAdopters}>
        {adopters.map((a) => (
          <AdopterCard key={a.id} adopter={a} t={t} locale={locale} />
        ))}
      </ul>

      <EndorseModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSubmit}
        t={t}
        presetName={organization?.name}
        presetType={organization?.type}
        presetCountry={organization?.country}
      />
      </>
      )}
    </section>
  );
};

// ---------------------------------------------------------------------------

interface AdopterCardProps {
  adopter: MandateAdopter;
  t: TFunction;
  locale: string;
}

const AdopterCard: React.FC<AdopterCardProps> = ({ adopter, t, locale }) => {
  const isSubscribed = adopter.level === 'subscribed';
  const isViewer = adopter.id.startsWith('endorse-');
  const pct = Math.round((adopter.progress ?? 0) * 100);

  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        <div className={styles.orgMeta}>
          <span className={styles.orgName}>{adopter.name}</span>
          <span className={styles.orgSub}>
            <span className={styles.orgType}>{typeLabel(adopter.type, t)}</span>
            <span aria-hidden className={styles.dot}>
              ·
            </span>
            {adopter.country ? (
              <span className={styles.orgLoc}>
                <CountryFlag code={adopter.country} showName size="sm" />
              </span>
            ) : (
              <span className={styles.orgLoc}>
                <Globe size={12} aria-hidden /> {t('mandate.international', 'International')}
              </span>
            )}
          </span>
        </div>
        <div className={styles.badges}>
          {isViewer && (
            <Badge tone="primary" size="sm">
              {t('mandate.you', 'You')}
            </Badge>
          )}
          {adopter.verified ? (
            <Badge tone="success" size="sm">
              <ShieldCheck size={12} aria-hidden /> {t('mandate.verifiedAdopter', 'Verified')}
            </Badge>
          ) : (
            <Badge tone="neutral" size="sm">
              {t('mandate.claimedAdopter', 'Claimed')}
            </Badge>
          )}
          <Badge tone={isSubscribed ? 'success' : 'info'} size="sm">
            {isSubscribed ? t('mandate.subscribed', 'Subscribed') : t('mandate.endorsed', 'Endorsed')}
          </Badge>
        </div>
      </div>

      {isSubscribed && (
        <div className={styles.progress}>
          <ProgressBar
            className={styles.progressTrack}
            variant="success"
            value={pct}
            label={t('mandate.progressLabel', 'Reported progress')}
          />
          <span className={styles.progressPct}>
            {t('mandate.progressPct', '{pct}% reported', { pct })}
          </span>
        </div>
      )}

      {isSubscribed && adopter.progressNote && (
        <p className={styles.note}>“{adopter.progressNote}”</p>
      )}

      <p className={styles.since}>
        {isSubscribed
          ? t('mandate.subscribedSince', 'Subscribed {since}', { since: formatSince(adopter.since, locale) })
          : t('mandate.endorsedSince', 'Endorsed {since}', { since: formatSince(adopter.since, locale) })}
      </p>
    </li>
  );
};

// ---------------------------------------------------------------------------

interface EndorseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: EndorsementInput) => void;
  t: TFunction;
  /** S33 — an organization session pre-fills its own identity. */
  presetName?: string;
  presetType?: AdopterType;
  presetCountry?: string;
}

const EndorseModal: React.FC<EndorseModalProps> = ({
  isOpen, onClose, onSubmit, t, presetName, presetType, presetCountry,
}) => {
  const [name, setName] = useState(presetName ?? '');
  const [type, setType] = useState<AdopterType>(presetType ?? 'youth-network');
  const [level, setLevel] = useState<AdoptionLevel>('endorsed');
  const [note, setNote] = useState('');

  // Re-sync when the signed-in organization resolves after first render.
  const [presetsFor, setPresetsFor] = useState({ presetName, presetType });
  if (presetName !== presetsFor.presetName || presetType !== presetsFor.presetType) {
    setPresetsFor({ presetName, presetType });
    if (presetName) setName(presetName);
    if (presetType) setType(presetType);
  }

  const reset = () => {
    setName(presetName ?? '');
    setType(presetType ?? 'youth-network');
    setLevel('endorsed');
    setNote('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const canSubmit = name.trim().length > 0;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      name,
      type,
      level,
      country: presetCountry,
      progressNote: level === 'subscribed' ? note : undefined,
    });
    reset();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('mandate.adoptModalTitle', 'Stand behind this mandate')}
      closeLabel={t('common.close', 'Close')}
      footer={
        <>
          <Button variant="ghost" onClick={handleClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={!canSubmit}>
            {t('mandate.adoptSubmit', 'Add your organisation')}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <p className={styles.formIntro}>
          {t(
            'mandate.adoptModalIntro',
            'Add your organisation to the list in this demo.',
          )}
        </p>

        <label className={styles.formField}>
          <span className={styles.formLabel}>{t('mandate.fieldOrgName', 'Organisation name')}</span>
          <input
            className={styles.formInput}
            type="text"
            value={name}
            maxLength={80}
            placeholder={t('mandate.fieldOrgNamePlaceholder', 'e.g. Lake Region Youth Assembly')}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className={styles.formField}>
          <span className={styles.formLabel}>{t('mandate.fieldOrgType', 'Type of organisation')}</span>
          <div className={styles.chipRow} role="group" aria-label={t('mandate.fieldOrgType', 'Type of organisation')}>
            {ADOPTER_TYPES.map((option) => {
              const selected = type === option;
              return (
                <button
                  key={option}
                  type="button"
                  className={selected ? `${styles.chip} ${styles.chipSelected}` : styles.chip}
                  aria-pressed={selected}
                  onClick={() => setType(option)}
                >
                  {typeLabel(option, t)}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.formField}>
          <span className={styles.formLabel}>{t('mandate.fieldLevel', 'How are you engaging?')}</span>
          <div className={styles.levelRow} role="group" aria-label={t('mandate.fieldLevel', 'How are you engaging?')}>
            <button
              type="button"
              className={level === 'endorsed' ? `${styles.level} ${styles.levelSelected}` : styles.level}
              aria-pressed={level === 'endorsed'}
              onClick={() => setLevel('endorsed')}
            >
              <span className={styles.levelTitle}>{t('mandate.endorsed', 'Endorsed')}</span>
              <span className={styles.levelDesc}>{t('mandate.levelEndorseDesc', 'Publicly support it')}</span>
            </button>
            <button
              type="button"
              className={level === 'subscribed' ? `${styles.level} ${styles.levelSelected}` : styles.level}
              aria-pressed={level === 'subscribed'}
              onClick={() => setLevel('subscribed')}
            >
              <span className={styles.levelTitle}>{t('mandate.subscribed', 'Subscribed')}</span>
              <span className={styles.levelDesc}>{t('mandate.levelSubscribeDesc', 'Act on it & report progress')}</span>
            </button>
          </div>
        </div>

        {level === 'subscribed' && (
          <label className={styles.formField}>
            <span className={styles.formLabel}>
              {t('mandate.fieldNote', 'A first progress note')}{' '}
              <span className={styles.optional}>{t('mandate.optional', 'optional')}</span>
            </span>
            <textarea
              className={styles.formTextarea}
              value={note}
              rows={2}
              maxLength={160}
              placeholder={t('mandate.fieldNotePlaceholder', 'e.g. Funding filtration units for 10 schools this term.')}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        )}
      </div>
    </Modal>
  );
};

export default AdoptionFramework;
