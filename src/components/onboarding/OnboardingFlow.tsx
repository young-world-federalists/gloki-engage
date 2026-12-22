import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Stepper, Button, Card } from '../shared';
import AppHeader from '../AppHeader';
import { useT } from '../../i18n';
import { isBeta } from '../../appMode';
import { useDigitalAgent } from '../identity/agent/useDigitalAgent';
import { saveDigitalAgentProfile, type DigitalAgentProfileFields } from '../identity/agent/digitalAgentContract';
import { setDigitalAgentProfile } from '../../store/slices/userSlice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { getVoucher, defaultVouchers } from '../../services/demo/fixtures/identity';
import { ONBOARDING_SEED } from '../../services/trustModel';
import { getBetaDoor } from './betaDoor';
import { pendingAsk } from '../identity/verification/pendingAsk';
import InviteStep from './steps/InviteStep';
import VouchStep from './steps/VouchStep';
import HowItWorksStep from './steps/HowItWorksStep';
import AgentStep from './steps/AgentStep';
import RulesStep from './steps/RulesStep';
import ReadyStep from './steps/ReadyStep';
import KindStep from './steps/KindStep';
import styles from './OnboardingFlow.module.scss';

// Demo: invitation entry (?invite=CODE) walks all 6 steps; direct entry (no
// invite param — e.g. the root URL's first-run redirect) skips straight to
// building the profile, since there's no inviter or vouch relationship to explain.
// S42 beta: save your key → account kind → profile → ready. Invite, trust and
// the pipeline explainer are demo framing; hidden, not deleted.
type OnboardingStepKey = 'invite' | 'vouch' | 'how' | 'agent' | 'rules' | 'ready' | 'kind';
const INVITATION_STEPS: OnboardingStepKey[] = ['invite', 'vouch', 'how', 'agent', 'rules', 'ready'];
const DIRECT_STEPS: OnboardingStepKey[] = ['agent', 'rules', 'ready'];
const BETA_STEPS: OnboardingStepKey[] = ['kind', 'agent', 'ready'];

const STEP_LABELS: Record<OnboardingStepKey, [string, string]> = {
  invite: ['onboarding.step.invite', 'Invite'],
  vouch: ['onboarding.step.vouch', 'Trust'],
  how: ['onboarding.step.how', 'How'],
  agent: ['onboarding.step.agent', 'You'],
  rules: ['onboarding.step.rules', 'Rules'],
  ready: ['onboarding.step.ready', 'Ready'],
  kind: ['beta.step.kind', 'Account'],
};

/**
 * Lane A — guided first-run journey, routed at `/welcome/*`.
 * `?invite=CODE` selects the full invitation sequence; its absence (the
 * common case — a self-serve agent, or the root URL's first-run redirect)
 * selects the shorter direct-entry sequence starting at the profile form.
 * The beta build (appMode.ts) always walks BETA_STEPS.
 *
 * Nothing about step position or profile fields persists locally — step
 * position is plain in-memory state (lost on refresh, which is fine for a
 * short one-time flow), and the profile itself is only ever real once it's
 * written to the contract; state.user.digitalAgentProfile (Redux, sourced
 * from the real server) is what "already onboarded" means.
 */
const OnboardingFlow: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [params] = useSearchParams();
  const { agent, saveAgent } = useDigitalAgent();
  const { serverUrl, publicKey, digitalAgentProfile, digitalAgentContractId } = useAppSelector((s) => s.user);

  const inviteCode = params.get('invite');
  const stepKeys = isBeta ? BETA_STEPS : inviteCode ? INVITATION_STEPS : DIRECT_STEPS;
  const voucher = getVoucher(inviteCode);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const [index, setIndex] = useState(0);
  const [consented, setConsented] = useState(false);
  // Captured once, on mount — NOT read reactively below. submitProfile's own
  // write sets digitalAgentProfile mid-flow (as soon as the agent step's save
  // confirms), which would otherwise make the "already onboarded" branch
  // below fire immediately and yank the user out of the rules/ready steps
  // before they ever see them (they'd never get to click "Agree"). Only a
  // profile that already existed when this page first loaded should skip
  // the flow. "Start over" clears it to walk the steps again.
  const [alreadyOnboarded, setAlreadyOnboarded] = useState(() => !!digitalAgentProfile);

  // Seed the vouch as soon as an invited newcomer arrives, so it survives a later skip.
  // S42: not in the beta — nobody has vouched for a real newcomer yet, and the
  // verification hub says so honestly.
  const seedInvitedVouch = useEffectEvent(() => {
    if (!isBeta && inviteCode && !agent?.invitedBy) {
      saveAgent({ invitedBy: voucher.publicKey, vouchedBy: defaultVouchers(voucher.publicKey) });
    }
  });
  useEffect(() => seedInvitedVouch(), []);

  // Move focus to the step heading on each step change (announced via the live region).
  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  const go = (nextIndex: number) => setIndex(nextIndex);

  // Where the profile save stands, for the Ready step: it says "saved" only
  // once the node has taken it, and offers a retry when it has not.
  const [saveState, setSaveState] = useState<'saving' | 'saved' | 'failed'>('saved');
  // What was sent last: shown in the recap while the save runs, and sent again on a retry.
  const [sentFields, setSentFields] = useState<DigitalAgentProfileFields | null>(null);
  // One save at a time: a second deploy while the first is on its way would
  // make a second profile contract. The latest fields wait their turn.
  const saving = useRef(false);
  const waiting = useRef<DigitalAgentProfileFields | null>(null);
  const contractIdRef = useRef(digitalAgentContractId);
  useEffect(() => {
    contractIdRef.current = digitalAgentContractId;
  }, [digitalAgentContractId]);

  const runSave = (fields: DigitalAgentProfileFields) => {
    saving.current = true;
    setSaveState('saving');
    saveDigitalAgentProfile({ existingContractId: contractIdRef.current, fields })
      .then((contractId) => {
        contractIdRef.current = contractId;
        dispatch(setDigitalAgentProfile({ profile: fields, contractId }));
        return true;
      })
      .catch((err) => {
        console.error('[OnboardingFlow] Failed to save digital agent profile contract:', err);
        return false;
      })
      .then((ok) => {
        saving.current = false;
        const nextFields = waiting.current;
        waiting.current = null;
        if (nextFields) runSave(nextFields);
        else setSaveState(ok ? 'saved' : 'failed');
      });
  };

  // Called inside the click on Continue (and on "Try again"): the first save can
  // open one approval window of the node, which a browser allows only from a click.
  const submitProfile = (stepFields: DigitalAgentProfileFields) => {
    if (!serverUrl || !publicKey) return;
    // The Kind step comes first and saves to the local cache; carry it onto the contract.
    const fields = agent?.accountKind ? { ...stepFields, accountKind: agent.accountKind } : stepFields;
    setSentFields(fields);
    if (saving.current) {
      waiting.current = fields;
      return;
    }
    runSave(fields);
  };
  const next = () => go(Math.min(index + 1, stepKeys.length - 1));
  const back = () => go(Math.max(index - 1, 0));
  const exploreTo = isBeta ? '/forum' : '/stage/problem';

  // Return state: already onboarded when this page loaded (a real profile
  // contract already existed) → compact "all set" with Start over.
  if (alreadyOnboarded) {
    return (
      // Banner + main#main keep the entry route inside the page model — skip
      // link, landmark, and the step hero as the page's h1 (S18 W1, campaign M1).
      <div className={styles.flow}>
        <AppHeader />
        <main id="main" tabIndex={-1} className={`${styles.flowMain} ${isBeta ? styles.flowMainBeta : ''}`}>
          <Card className={styles.doneCard}>
            <h1 className={styles.doneTitle}>{t('onboarding.alreadyDone.title', "You're all set up")}</h1>
            <p className={styles.doneLead}>
              {isBeta
                ? t('beta.alreadyDone.lead', 'Your account is ready. Open the forum, or start the welcome guide over.')
                : t('onboarding.alreadyDone.lead', 'Your profile is ready. Jump back into the deliberation, or start the welcome guide over.')}
            </p>
            <div className={styles.doneActions}>
              <Button fullWidth onClick={() => navigate(exploreTo)}>
                {isBeta ? t('beta.forum.open', 'Open the forum') : t('onboarding.cta.explore', 'Explore Gloki')}
              </Button>
              <Button variant="ghost" fullWidth onClick={() => { setAlreadyOnboarded(false); setIndex(0); }}>
                {t('onboarding.cta.startOver', 'Start over')}
              </Button>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  const steps = stepKeys.map((key) => {
    const [i18nKey, fallback] = STEP_LABELS[key];
    return { label: t(i18nKey, fallback) };
  });
  const vouchCount = agent?.vouchedBy?.length ?? 1;
  const currentKey = stepKeys[index];
  // The beta never asks for the deliberation consent (no deliberation yet), so
  // the Ready step must not nudge for it.
  const readyConsented = isBeta || consented;

  return (
    // Same page-model wrapper as the done branch (S18 W1, campaign M1); the
    // active step's hero heading is the page's h1.
    <div className={styles.flow}>
      <AppHeader />
      <main id="main" tabIndex={-1} className={`${styles.flowMain} ${isBeta ? styles.flowMainBeta : ''}`}>
        <div className={styles.stepperWrap}>
          <Stepper steps={steps} current={index} onStepClick={(i) => go(i)} />
        </div>
        <p className={styles.srOnly} role="status" aria-live="polite">
          {t('onboarding.announce', 'Step {n} of {total}: {label}', { n: index + 1, total: steps.length, label: steps[index].label })}
        </p>

        <div className={styles.stepBody}>
          {currentKey === 'invite' && <InviteStep headingRef={headingRef} voucher={voucher} onContinue={() => go(index + 1)} />}
          {currentKey === 'vouch' && (
            <VouchStep headingRef={headingRef} voucher={voucher} vouchCount={vouchCount} onBack={() => go(index - 1)} onContinue={() => go(index + 1)} />
          )}
          {currentKey === 'how' && (
            <HowItWorksStep
              headingRef={headingRef}
              vouchCount={agent?.vouchedBy?.length ?? ONBOARDING_SEED}
              onBack={() => go(index - 1)}
              onContinue={() => go(index + 1)}
            />
          )}
          {currentKey === 'kind' && (
            <KindStep
              headingRef={headingRef}
              value={agent?.accountKind ?? getBetaDoor()}
              fromDoor={!agent?.accountKind && getBetaDoor() !== null}
              onBack={index > 0 ? back : undefined}
              onContinue={(accountKind) => { saveAgent({ accountKind }); next(); }}
            />
          )}
          {currentKey === 'agent' && (
            <AgentStep
              headingRef={headingRef}
              agent={agent}
              voucher={voucher}
              onBack={index > 0 ? () => go(index - 1) : undefined}
              onContinue={(fields) => {
                submitProfile(fields);
                go(index + 1);
              }}
            />
          )}
          {currentKey === 'rules' && (
            <RulesStep headingRef={headingRef} onBack={() => go(index - 1)} onAgree={() => { setConsented(true); go(index + 1); }} />
          )}
          {currentKey === 'ready' && (
            <ReadyStep
              headingRef={headingRef}
              // Until the node has the profile, the recap shows what was sent.
              agent={saveState !== 'saved' && sentFields && agent ? { ...agent, ...sentFields } : agent}
              saveState={saveState}
              onRetry={() => sentFields && submitProfile(sentFields)}
              consented={readyConsented}
              onConsentNudge={() => go(Math.max(stepKeys.indexOf('rules'), 0))}
              onExplore={() => navigate(exploreTo)}
              onViewAgent={() => navigate('/identity/profile')}
              onVerify={isBeta
                ? () => {
                    // Back to the request the person came for, if a vouch link brought them here.
                    const ask = pendingAsk();
                    navigate(ask ? `/identity/verification/request?ask=${ask}` : '/identity/verification');
                  }
                : undefined}
            />
          )}
        </div>
      </main>
    </div>
  );
};

export default OnboardingFlow;
