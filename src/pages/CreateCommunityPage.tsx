import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitBranch, Shield, Globe, AlertCircle } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { createCommunityOnChain } from '../services/contracts/glokiEngageCommunity';
import { fetchContracts } from '../store/slices/userSlice';
import { useI18n } from '../i18n';
import { VOTERS, msgText } from '../services/pathway/progressMessages';
import { sinceMembersVote } from '../services/pathway/voters';
import { Button, InfoDisclosure, StageStrip } from '../components/shared';
import AppHeader from '../components/AppHeader';
import styles from './CreateCommunityPage.module.scss';
import { errorText } from '../services/errorText';
import { isPilot } from '../appMode';
import { isDemoDataMode } from '../services/dataMode';

// English here is the source copy; the render wires each field through t()
// (each entry's nameKey and descKey). Only what a real community has today: the
// currency and the collaboration tools are demo pages, so they are not listed.
const FEATURES = [
  {
    id: 'governance',
    name: 'Three clear steps',
    nameKey: 'council.p.general.featureName',
    icon: GitBranch,
    description: 'Problem, solutions, vote. Then the result.',
    descKey: 'council.p.general.featureDesc',
  },
  {
    id: 'trust',
    name: 'People you know are real',
    nameKey: 'createCommunity.feature.trust.name',
    icon: Shield,
    description: 'Verified people who know a person vouch that they are real. The aim is four vouches each.',
    descKey: 'createCommunity.feature.trust.desc',
  },
  {
    id: 'translation',
    name: 'Three languages',
    nameKey: 'createCommunity.feature.translation.name',
    icon: Globe,
    description: 'In English, French and Swahili.',
    descKey: 'createCommunity.feature.translation.desc',
  },
];

const CreateCommunityPage: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { t, tn } = useI18n();
  // Who will vote on this community's issues, by the choice made below. The pilot's rounds have their own rule.
  const [saysWhoVotes] = useState(() => !isPilot && !isDemoDataMode() && sinceMembersVote(new Date().toISOString()));
  const { publicKey, serverUrl, digitalAgentContractId } = useAppSelector((s) => s.user);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // Who can read the community: chosen here, for good (the contract keeps it).
  // Members only comes first and is the choice made if the founder makes none:
  // content that was open by mistake has been read; the other mistake costs a
  // new community.
  const [access, setAccess] = useState<'members' | 'open'>('members');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);

    if (!name.trim()) {
      setError(t('createCommunity.error.nameRequired', 'Please enter a community name'));
      return;
    }
    if (!serverUrl || !publicKey) {
      setError(t('common.notLoggedIn', 'Not logged in'));
      return;
    }

    setIsSubmitting(true);
    try {
      const newId = await createCommunityOnChain({
        serverUrl,
        name: name.trim(),
        description: description.trim(),
        profile: digitalAgentContractId ?? undefined,
        membersOnly: access === 'members',
      });

      // Refresh the contracts list so the new community shows up.
      await dispatch(fetchContracts());

      // Open the new community itself, with a one-shot "ready" note there.
      // Without an id back, the list of communities as before.
      if (newId) navigate(`/community/${newId}`, { state: { created: true } });
      else navigate('/identity/communities');
    } catch (err) {
      console.error('[CreateCommunity] Deploy failed:', err);
      setError(t('createCommunity.error.failed', 'We could not confirm that the community was created. {detail}', { detail: errorText(err, t) }));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {/* The page's one banner landmark + skip link; the title renders in the
          AppHeader block (D3) and back lives in the bar. */}
      <AppHeader showBack onBack={() => navigate('/identity/communities')} title={t('createCommunity.title', 'Create a community')} />
      <main id="main" tabIndex={-1} className={styles.page}>
      {/* The pilot build has rounds, not the stage pathway: neither the explainer nor the strip is true there. */}
      {!isPilot && <div className={styles.header}>
        {/* Task-first: the "what is a community / why / features" explainer
            prose lives behind the (i); the form below is the primary content. */}
        <span className={styles.infoLabel}>{t('createCommunity.howItWorks', 'How communities work')}</span>
        <InfoDisclosure
          className={styles.infoTrigger}
          size="md"
          label={t('createCommunity.howItWorks', 'How communities work')}
        >
          <div className={styles.explainer}>
            <section className={styles.explainerSection}>
              <h3>{t('createCommunity.whatTitle', 'What is a community?')}</h3>
              <p>
                {t(
                  'createCommunity.whatBody',
                  'A community is a group of people with a shared interest, place or goal. Members name problems, suggest solutions and vote.',
                )}
              </p>
              <p>
                {t(
                  'council.p.general.community',
                  'A new issue has three steps: problem, solutions and vote. Then comes a result that people can agree with, pledge to act on and post updates under.',
                )}
              </p>
            </section>

            {/* Why Create? — bold lead + body split around <strong> (no <Trans>). */}
            <section className={styles.explainerSection}>
              <h3>{t('createCommunity.whyTitle', 'What it is good for')}</h3>
              <p>
                <strong>{t('createCommunity.why.democracy.lead', 'Any group can use it.')}</strong>{' '}
                {t('createCommunity.why.democracy.body', "A neighbourhood, a student union, a team at work or a campaign. Members can see how a result was reached.")}
              </p>
              <p>
                <strong>{t('createCommunity.why.voice.lead', 'Everyone has the same say.')}</strong>{' '}
                {t('council.p.general.movesOn', 'Nobody can buy more votes. Solutions open only once enough members say the problem matters to them.')}
              </p>
              <p>
                <strong>{t('createCommunity.why.mandates.lead', 'From problem to action.')}</strong>{' '}
                {t('createCommunity.why.mandates.body', 'Members name a problem and its causes, compare solutions and vote. Then anyone can pledge to act on the result.')}
              </p>
            </section>

            <section className={styles.explainerSection}>
              <h3>{t('createCommunity.featuresTitle', 'What your community can do')}</h3>
              <div className={styles.featureList}>
                {FEATURES.map((feature) => {
                  const FeatureIcon = feature.icon;
                  return (
                    <div key={feature.id} className={styles.featureItem}>
                      <div className={styles.featureIcon}>
                        <FeatureIcon size={16} />
                      </div>
                      <div className={styles.featureContent}>
                        <h4>{t(feature.nameKey, feature.name)}</h4>
                        <p>{t(feature.descKey, feature.description)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </InfoDisclosure>
      </div>}

      {/* Compact, read-only pipeline strip — the governance context stays
          visible even though the explainer prose is now behind the (i). */}
      {!isPilot && <StageStrip short />}

      {/* Form */}
      <div className={styles.card}>
        <h2>{t('createCommunity.formTitle', 'About your community')}</h2>
        <p>{t('createCommunity.formIntro', 'A name, a short description, and who can read it.')}</p>

        <div className={styles.formGroup}>
          <label htmlFor="communityName" className={styles.label}>{t('createCommunity.form.nameLabel', 'Community name')}</label>
          <input
            id="communityName"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('createCommunity.form.namePlaceholder', 'e.g. Berlin Climate Action Network')}
            className={styles.inputField}
            disabled={isSubmitting}
          />
          <p className={styles.hint}>{t('createCommunity.form.nameHint', 'This is how your community appears to other Gloki users.')}</p>
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="communityDesc" className={styles.label}>{t('createCommunity.form.descLabel', 'Description (optional)')}</label>
          <textarea
            id="communityDesc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('createCommunity.form.descPlaceholder', 'What is this community about? What are you trying to achieve?')}
            className={`${styles.inputField} ${styles.textarea}`}
            rows={4}
            disabled={isSubmitting}
          />
          <p className={styles.hint}>{t('createCommunity.form.descHint', 'A good description helps attract the right members.')}</p>
        </div>

        {/* The one choice that is for good: both answers are explained at once,
            and the permanent line sits directly under the question. */}
        <fieldset className={`${styles.formGroup} ${styles.accessGroup}`} disabled={isSubmitting}>
          <legend className={styles.label}>{t('createCommunity.form.accessLabel', 'Who can read it and join')}</legend>
          <p className={styles.permanent}>{t('createCommunity.form.accessHint.forGood', 'You cannot change this later.')}</p>
          {(['members', 'open'] as const).map((v) => (
            <label key={v} className={styles.accessRow}>
              <input type="radio" name="communityAccess" value={v} checked={access === v} onChange={() => setAccess(v)} />
              <span>
                <span className={styles.accessName}>
                  {v === 'members'
                    ? t('createCommunity.form.access.members', 'Members only')
                    : t('createCommunity.form.access.open', 'Anyone')}
                </span>
                <span className={styles.accessWhat}>
                  {isPilot
                    ? v === 'members'
                      ? t('pilot.shared.community.members', 'Only members can read its drafts and comments and see who its members are. A person can join once a member has let them in. The people who run the members’ servers can read it too.')
                      : t('pilot.shared.community.open', 'Anyone who has a link can read what is in it and see who its members are. A round cannot be started in it.')
                    : v === 'members'
                    ? t('createCommunity.form.accessHint.members', 'Only members can read its problems, solutions and comments, and see who its members are. A person can join once a member has let them in. The people who run the members’ nodes can read it too.')
                    : t('createCommunity.form.accessHint.open', 'Anyone who has a link can read its problems, solutions and comments, and see who its members are. Anyone who is given an invite can join.')}
                </span>
                {saysWhoVotes && (
                  <span className={styles.accessWhat}>{msgText(t, tn, v === 'members' ? VOTERS.ruleMembers() : VOTERS.ruleOpen())}</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>

        {error && (
          <div className={styles.errorMessage} role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <Button
          size="lg"
          fullWidth
          className={styles.submit}
          loading={isSubmitting}
          disabled={!name.trim()}
          onClick={handleSubmit}
        >
          {isSubmitting ? t('createCommunity.submitting', 'Creating...') : t('createCommunity.submit', 'Create community')}
        </Button>
        {!isSubmitting && !name.trim() && (
          <p className={styles.submitHint}>{t('createCommunity.submitHint', 'Enter a community name to continue.')}</p>
        )}
      </div>
      </main>
    </>
  );
};

export default CreateCommunityPage;
