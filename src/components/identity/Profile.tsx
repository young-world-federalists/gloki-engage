import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { Key, Server, ChevronDown, ChevronUp, UserPlus, Copy } from 'lucide-react';
import { Button, Card, Modal, EmptyState, Banner, SearchableSelect, useToast } from '../shared';
import { DataSaverToggle } from '../shared/connectivity';
import { useT, useI18n } from '../../i18n';
import DigitalAgentCard from './DigitalAgentCard';
import PhotoPicker from './PhotoPicker';
import { useDigitalAgent } from './agent/useDigitalAgent';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { saveDigitalAgentProfile } from './agent/digitalAgentContract';
import { setDigitalAgentProfile } from '../../store/slices/userSlice';
import { ACCOUNT_KINDS, accountKindLabel } from '../onboarding/accountKinds';
import type { AccountKind } from '../../services/interfaces';
import { isBeta } from '../../appMode';
import { COUNTRIES, OTHER_COUNTRY, getCountryName } from '../../utils/countries';
import { LANGUAGE_OPTIONS } from '../../utils/languages';
import { hasPeople } from '../../features';
import { isDemoDataMode } from '../../services/dataMode';
import styles from './Profile.module.scss';

const Profile: React.FC = () => {
  const t = useT();
  const { locale } = useI18n();
  const navigate = useNavigate();
  const user = useAppSelector((s) => s.user);
  const dispatch = useAppDispatch();
  const { agent, hasAgent, isOnboarded, saveAgent } = useDigitalAgent();

  const toast = useToast();
  // The shared verification snapshot (the menu reads the same one): no extra request.
  const registry = useVerificationRegistry();
  const verified = !!user.publicKey && registry.isVerified(user.publicKey);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [showIdentity, setShowIdentity] = useState(false);

  // Edit-form local state (seeded from the stored agent on open).
  const [displayName, setDisplayName] = useState('');
  const [photo, setPhoto] = useState('');
  const [country, setCountry] = useState('');
  // Single primary language (legacy multi-language agents collapse to their first).
  const [language, setLanguage] = useState('');
  // S43 — account kind, set once by the beta's Kind step; '' = not stated.
  const [kind, setKind] = useState<AccountKind | ''>('');

  const openEdit = () => {
    setDisplayName(agent?.displayName ?? '');
    setPhoto(agent?.photo ?? '');
    setCountry(agent?.country ?? '');
    setLanguage(agent?.languages?.[0] ?? '');
    setKind(agent?.accountKind ?? '');
    setSaveFailed(false);
    setEditing(true);
  };

  const copy = (value: string) => {
    // Where the browser will not copy, nothing is claimed: the value stays on the page.
    void navigator.clipboard?.writeText(value).then(
      () => toast.show({ tone: 'success', message: t('join.askIn.copied', 'Copied') }),
      () => undefined,
    );
  };

  const saveEdit = () => {
    const fields = {
      displayName: displayName.trim(),
      photo,
      country,
      languages: language ? [language] : [],
      ...(kind ? { accountKind: kind } : {}),
    };
    // accountKind goes on the contract via set_account_kind and also stays in the
    // local cache, which is all a profile deployed before that method has
    // (docs/FOR_OURI_seam.md, S46).
    if (kind) saveAgent({ accountKind: kind });
    if (!user.serverUrl || !user.publicKey) {
      setEditing(false);
      return;
    }
    // The form stays open until the node has taken the change: a failed save
    // says so in the form and keeps what was typed.
    setSaving(true);
    setSaveFailed(false);
    saveDigitalAgentProfile({ existingContractId: user.digitalAgentContractId, fields })
      .then((contractId) => {
        dispatch(setDigitalAgentProfile({ profile: fields, contractId }));
        setEditing(false);
      })
      .catch((err) => {
        console.error('[Profile] Failed to save digital agent profile contract:', err);
        setSaveFailed(true);
      })
      .finally(() => setSaving(false));
  };

  return (
    <div className={styles.container}>
      {/* The "Profile" title renders in the AppHeader block (D3) — IdentityView owns the h1. */}
      {!isOnboarded && hasAgent && (
        <Banner
          tone="info"
          action={
            <Button size="sm" variant="secondary" onClick={() => navigate('/welcome')}>
              {t('common.continue', 'Continue')}
            </Button>
          }
        >
          {t('agent.finishNudge', 'Finish setting up your profile')}
        </Banner>
      )}

      {hasAgent && agent ? (
        <DigitalAgentCard agent={agent} onEdit={openEdit} />
      ) : (
        <EmptyState
          icon={<UserPlus size={48} />}
          title={t('agent.empty.title', 'Set up your profile')}
          message={t('agent.empty.message', 'Add your name and country so people know who they are talking to. It takes a minute.')}
          action={<Button onClick={() => navigate('/welcome')}>{t('agent.empty.cta', 'Get started')}</Button>}
        />
      )}

      {hasPeople('profiles') && !isDemoDataMode() && hasAgent && (
        <Card className={styles.publicPage}>
          <h2 className={styles.publicHeading}>{t('people.profile.title', 'Your public page')}</h2>
          <p className={styles.meaning}>{t('people.profile.section', 'A few lines about you and your links, if you want them.')}</p>
          <Button variant="secondary" onClick={() => navigate('/identity/profile/public')}>
            {t('people.profile.open', 'Open my public page')}
          </Button>
        </Card>
      )}

      {/* Network identity (read-only, informative) */}
      <button
        className={styles.identityToggle}
        onClick={() => setShowIdentity((v) => !v)}
        aria-expanded={showIdentity}
      >
        <span>{t('agent.networkIdentity', 'Technical details')}</span>
        {showIdentity ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {showIdentity && (
        <Card className={styles.identityCard}>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>
              <Key size={14} /> {t('agent.publicKey', 'Agent id')}
            </span>
            <div className={styles.infoRow}>
              <code className={styles.infoValue}>{user.publicKey || t('profile.noValue', 'Not known')}</code>
              {user.publicKey && (
                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={() => copy(user.publicKey!)}
                  aria-label={t('profile.copyValue', 'Copy {label}', { label: t('agent.publicKey', 'Agent id') })}
                >
                  <Copy size={18} aria-hidden />
                </button>
              )}
            </div>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>
              <Server size={14} /> {t('agent.serverUrl', 'Node')}
            </span>
            <div className={styles.infoRow}>
              <code className={styles.infoValue}>{user.serverUrl || t('profile.noValue', 'Not known')}</code>
              {user.serverUrl && (
                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={() => copy(user.serverUrl!)}
                  aria-label={t('profile.copyValue', 'Copy {label}', { label: t('agent.serverUrl', 'Node') })}
                >
                  <Copy size={18} aria-hidden />
                </button>
              )}
            </div>
          </div>
          {verified && (
            <p className={styles.meaning}>
              {t('verification.meaning', 'Verified means people on Gloki have vouched that this is a real person. Nobody checked ID papers.')}
            </p>
          )}
        </Card>
      )}

      {/* Preferences — device-local, apply immediately */}
      <section className={styles.prefs} aria-label={t('profile.prefs', 'Preferences')}>
        <DataSaverToggle />
      </section>

      {/* Edit modal */}
      <Modal
        isOpen={editing}
        onClose={() => { if (!saving) setEditing(false); }}
        closeOnBackdrop={false}
        title={t('agent.edit.title', 'Edit profile')}
        closeLabel={t('common.close', 'Close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button onClick={saveEdit} loading={saving}>{t('common.save', 'Save')}</Button>
          </>
        }
      >
        <div className={styles.editForm}>
          {saveFailed && (
            <Banner tone="error">
              {t('profile.saveFailed', 'Your changes were not saved. Check your connection and try again.')}
            </Banner>
          )}
          <div className={styles.photoRow}>
            <PhotoPicker value={photo} onChange={setPhoto} label={t('onboarding.agent.photo', 'Add a photo (optional)')} />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="edit-name">
              {t('profile.displayName.label', 'Display name')}
            </label>
            <input id="edit-name" className={styles.input} type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} aria-describedby="edit-name-hint" />
            <p id="edit-name-hint" className={styles.fieldHint}>
              {t('profile.displayName.hint', 'Everyone can see this name on your posts and on your votes when a vote is not secret. It does not have to be your real name.')}
            </p>
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} id="edit-country-label" htmlFor="edit-country">
              {t('onboarding.agent.country', 'Your country')}
            </label>
            <SearchableSelect
              id="edit-country"
              // Named by the label and the chosen value, so "Kenya" is spoken.
              ariaLabelledBy="edit-country-label"
              options={[
                ...COUNTRIES.map((c) => ({ value: c.code, label: getCountryName(c.code, locale), icon: c.flag })),
                { value: OTHER_COUNTRY.code, label: OTHER_COUNTRY.name, icon: OTHER_COUNTRY.flag },
              ]}
              value={country}
              onChange={setCountry}
              placeholder={t('onboarding.agent.countryPlaceholder', 'Select your country')}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} id="edit-language-label" htmlFor="edit-language">
              {isBeta ? t('beta.agent.language', 'Language you speak') : t('onboarding.agent.language', 'Your language')}
            </label>
            <SearchableSelect
              id="edit-language"
              ariaLabelledBy="edit-language-label"
              options={LANGUAGE_OPTIONS}
              value={language}
              onChange={setLanguage}
              placeholder={t('onboarding.agent.languagePlaceholder', 'Select your language')}
            />
          </div>
          {(isBeta || !!agent?.accountKind) && (
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="edit-kind">
                {t('profile.kind.label', 'Account kind')}
              </label>
              <select
                id="edit-kind"
                className={styles.input}
                value={kind}
                onChange={(e) => setKind(e.target.value as AccountKind | '')}
              >
                {!kind && <option value="">{t('profile.kind.unset', 'Not stated')}</option>}
                {ACCOUNT_KINDS.map((k) => (
                  <option key={k} value={k}>{accountKindLabel(t, k)}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default Profile;
