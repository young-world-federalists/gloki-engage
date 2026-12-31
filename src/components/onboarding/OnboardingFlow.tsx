import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Stepper, Button, Card } from '../shared';
import AppHeader from '../AppHeader';
import { useT } from '../../i18n';
import { isBeta, isPilot } from '../../appMode';
import * as pilotInvites from '../../services/pilot/invite';
import { useDigitalAgent } from '../identity/agent/useDigitalAgent';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { saveDigitalAgentProfile, type DigitalAgentProfileFields } from '../identity/agent/digitalAgentContract';
import { setDigitalAgentProfile } from '../../store/slices/userSlice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { getBetaDoor } from './betaDoor';
import { pendingAsk } from '../identity/verification/pendingAsk';
import { invitePath, pendingInvite } from '../../utils/inviteMessage';
import AgentStep from './steps/AgentStep';
import RulesStep from './steps/RulesStep';
import ReadyStep from './steps/ReadyStep';
import KindStep from './steps/KindStep';
import styles from './OnboardingFlow.module.scss';

// `/welcome` is a real page (RealOnlyPage): it walks the direct steps, or the
// beta's. The invitation sequence (?invite=CODE: invite, trust, how it works)
// put a sample inviter and sample vouches in front of a real newcomer, so it is
// no longer reachable here; InviteStep, VouchStep and HowItWorksStep stay in
// the repo, unused, for a demo variant of this page.
// S42 beta: account kind → profile → ready.
type OnboardingStepKey = 'agent' | 'rules' | 'ready' | 'kind';
const DIRECT_STEPS: OnboardingStepKey[] = ['agent', 'rules', 'ready'];
const BETA_STEPS: OnboardingStepKey[] = ['kind', 'agent', 'ready'];
// Pilot (docs/PILOT.md): one step, a name and a country, then straight to the
// invite that brought the person here, or to their round.
const PILOT_STEPS: OnboardingStepKey[] = ['agent'];

const STEP_LABELS: Record<OnboardingStepKey, [string, string]> = {
  agent: ['onboarding.step.agent', 'You'],
  rules: ['onboarding.step.rules', 'Rules'],
  ready: ['onboarding.step.ready', 'Ready'],
  kind: ['beta.step.kind', 'Account'],
};

/**
 * Lane A — guided first-run journey, routed at `/welcome/*`.
 * The full app walks the direct steps (profile, rules, ready); the beta build
 * (appMode.ts) walks BETA_STEPS. A `?invite=` in the address is ignored.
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
  const { agent, saveAgent } = useDigitalAgent();
  const { serverUrl, publicKey, digitalAgentProfile, digitalAgentContractId } = useAppSelector((s) => s.user);

  const stepKeys = isPilot ? PILOT_STEPS : isBeta ? BETA_STEPS : DIRECT_STEPS;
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

  // Move focus to the step heading on each step change (announced via the live region).
  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  // The tab names the step: its heading, then the app. Runs after AppHeader's
  // own title effect (a child), and again when the heading's words change.
  useEffect(() => {
    // The "already set up" page has no step heading: its own h1 names the tab.
    const heading = (headingRef.current ?? document.querySelector('main h1'))?.textContent?.trim();
    if (heading) document.title = `${heading} | Gloki`;
  });

  const go = (nextIndex: number) => setIndex(nextIndex);

  // Where the profile save stands, for the Ready step: it says "saved" only
  // once the node has taken it, and offers a retry when it has not.
  const [saveState, setSaveState] = useState<'saving' | 'saved' | 'failed'>('saved');
  // What was sent last: shown in the recap while the save runs, and sent again on a retry.
  const [sentFields, setSentFields] = useState<DigitalAgentProfileFields | null>(null);
  // Until the node has the profile, the steps show what was sent, also when the person goes back.
  const shownAgent = saveState !== 'saved' && sentFields
    ? { createdAt: 0, vouchedBy: [], ...agent, ...sentFields }
    : agent;
  // One save at a time: a second deploy while the first is on its way would
  // make a second profile contract. The latest fields wait their turn.
  const saving = useRef(false);
  const waiting = useRef<DigitalAgentProfileFields | null>(null);
  const contractIdRef = useRef(digitalAgentContractId);
  // Pilot: what to do once the node has the profile (go on to the invite).
  const afterSave = useRef<(() => void) | null>(null);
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
        if (nextFields) {
          runSave(nextFields);
          return;
        }
        setSaveState(ok ? 'saved' : 'failed');
        if (ok) afterSave.current?.();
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
  // Pilot: where the one step leads. The invite page finishes the joining.
  const pilotNext = () => {
    const pending = pilotInvites.pendingInvite();
    return pending ? `/invite?${pilotInvites.INVITE_PARAM}=${pending}` : '/';
  };
  const next = () => go(Math.min(index + 1, stepKeys.length - 1));
  const back = () => go(Math.max(index - 1, 0));
  // Home, which says how to join or start a community. It opens only with a saved profile (without one it
  // leads back here), so after a save that failed: the problems.
  const exploreTo = isPilot ? pilotNext() : isBeta ? '/forum' : saveState === 'failed' ? '/stage/problem' : '/';
  // An invitation the person opened before they had a profile: the last step takes them back to it.
  const [invite] = useState(() => pendingInvite());
  // The person whose vouch link was opened before there was a profile: the last step takes them back to that request too.
  const ask = pendingAsk();
  // As on the last step, an invitation goes first.
  const backToAsk = !!ask && !invite && !isPilot;
  // The shared verification snapshot (the menu reads the same one). Unknown counts as "do not offer".
  const registry = useVerificationRegistry();
  const notVerifiedYet = !!registry.status && !!publicKey && !registry.isVerified(publicKey);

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
            <h1 className={styles.doneTitle}>{t('onboarding.alreadyDone.title', "You are already set up")}</h1>
            <p className={styles.doneLead}>
              {isBeta
                ? t('beta.alreadyDone.lead', 'Your account is ready. Open the forum, or look at the welcome guide again.')
                : t('onboarding.alreadyDone.lead', 'Your profile is ready. Go to your communities, or do the welcome guide again.')}
            </p>
            <div className={styles.doneActions}>
              {/* The page was loaded again after the profile was saved: the way back to the invitation, as on the last step. */}
              {invite && !isPilot && (
                <Button fullWidth onClick={() => navigate(invitePath(invite))}>
                  {invite.name
                    ? t('onboarding.ready.joinNamed', 'Continue to {name}', { name: invite.name })
                    : t('onboarding.ready.join', 'Continue to the community')}
                </Button>
              )}
              {/* The same for the person whose vouch link brought them here. */}
              {backToAsk && (
                <Button fullWidth onClick={() => navigate(`/identity/verification/request?ask=${ask}`)}>
                  {t('beta.ready.ask', 'Ask someone who knows you')}
                </Button>
              )}
              <Button variant={(invite || backToAsk) && !isPilot ? 'secondary' : 'primary'} fullWidth onClick={() => navigate(exploreTo)}>
                {isBeta ? t('beta.forum.open', 'Open the forum') : t('onboarding.cta.explore', 'Explore Gloki')}
              </Button>
              {/* The beta only: elsewhere being verified is never the next step (council plan, 25 Dec 2026). */}
              {isBeta && notVerifiedYet && !backToAsk && (
                <Button variant="secondary" fullWidth onClick={() => navigate('/identity/verification')}>
                  {t('gate.getVerified', 'Get verified')}
                </Button>
              )}
              {/* Walks the guide again. It deletes nothing (the label is D's to reword). */}
              <button type="button" className={styles.doneAgain} onClick={() => { setAlreadyOnboarded(false); setIndex(0); }}>
                {t('onboarding.cta.startOver', 'See the welcome guide again')}
              </button>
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
              agent={shownAgent}
              onBack={index > 0 ? () => go(index - 1) : undefined}
              // Pilot: the profile must be on the node before the person joins (a
              // join made earlier enrolls an empty name), so this one step waits
              // for the save, and a failed save keeps them here to press again.
              saving={isPilot && saveState === 'saving'}
              failed={isPilot && saveState === 'failed'}
              onContinue={(fields) => {
                if (isPilot) {
                  afterSave.current = () => navigate(pilotNext());
                  submitProfile(fields);
                  return;
                }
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
              agent={shownAgent}
              saveState={saveState}
              onRetry={() => sentFields && submitProfile(sentFields)}
              consented={readyConsented}
              onConsentNudge={() => go(Math.max(stepKeys.indexOf('rules'), 0))}
              onExplore={() => navigate(exploreTo)}
              onViewAgent={() => navigate('/identity/profile')}
              onJoin={invite ? () => navigate(invitePath(invite)) : undefined}
              joinName={invite?.name || undefined}
              // Outside the beta only for someone a vouch link brought here: nobody else is sent to be verified.
              onVerify={isBeta || ask
                ? () => navigate(ask ? `/identity/verification/request?ask=${ask}` : '/identity/verification')
                : undefined}
            />
          )}
        </div>
      </main>
    </div>
  );
};

export default OnboardingFlow;
