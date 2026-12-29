import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banner, Button, Card } from '../../shared';
import { useT } from '../../../i18n';
import { letIn, rules, type Member } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { errorText, Field, isUnsure, Section } from '../shared';
import Fold from './Fold';
import styles from './organize.module.scss';

const AGENT = /^0x[0-9a-fA-F]{40}$/;

/** The agent id in a request link or a bare id, for a check on this page; the service reads the text itself. */
function agentIn(text: string): string {
  const pasted = text.trim();
  if (AGENT.test(pasted)) return pasted;
  try {
    return new URL(pasted).searchParams.get('letIn') ?? '';
  } catch {
    return '';
  }
}

type Outcome = { state: 'idle' | 'busy' | 'done' } | { state: 'failed'; message: string; unsure: boolean };

/** One request to come in, with what became of it. */
function useLetIn() {
  const t = useT();
  const { ref } = useRound();
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });
  const run = async (request: string) => {
    if (outcome.state === 'busy') return;
    setOutcome({ state: 'busy' });
    try {
      await letIn(ref, request);
      setOutcome({ state: 'done' });
    } catch (error) {
      console.error('[Pilot] could not let a person in', error);
      setOutcome({ state: 'failed', message: isUnsure(error)
        // Letting in is the same done twice, and no page shows who was let in and has not come yet.
        ? t('pilot.organize.letIn.noAnswer', 'We did not get an answer, so we do not know if they can come in. Press “Let them in” once more. Doing it twice changes nothing.')
        : errorText(t, error), unsure: isUnsure(error) });
    }
  };
  return { outcome, run, reset: () => setOutcome({ state: 'idle' }) };
}

const OutcomeLine: React.FC<{ outcome: Outcome }> = ({ outcome }) => {
  const t = useT();
  if (outcome.state === 'busy') {
    return <p className={styles.note} role="status">{t('pilot.organize.letIn.busy', 'Letting them in. Your server asks for your passkey.')}</p>;
  }
  if (outcome.state === 'done') {
    return (
      <Banner tone="success" title={t('pilot.organize.letIn.doneTitle', 'They can come in now')}>
        {t('pilot.organize.letIn.done', 'Tell them to go back to the page they had open. They can join from there.')}
      </Banner>
    );
  }
  return outcome.state === 'failed' ? <Banner tone="error">{outcome.message}</Banner> : null;
};

/** The question a member sees when they tap a request link. */
const Request: React.FC<{ agent: string; members: Member[] | undefined }> = ({ agent, members }) => {
  const t = useT();
  const { round } = useRound();
  const { outcome, run } = useLetIn();
  const already = members?.find((m) => rules.sameAgent(m.agent, agent));
  // The button goes once the person is let in; focus goes to what is said instead.
  const outcomeBlock = useRef<HTMLDivElement>(null);
  const done = outcome.state === 'done';
  useEffect(() => { if (done) outcomeBlock.current?.focus(); }, [done]);

  if (already && outcome.state === 'idle') {
    return (
      <Banner tone="info">
        {already.name
          ? t('pilot.organize.letIn.already', '{name} is already a member. There is nothing to do.', { name: already.name })
          : t('pilot.organize.letIn.alreadyUnnamed', 'This person is already a member. There is nothing to do.')}
      </Banner>
    );
  }
  return (
    <Card className={styles.stack}>
      <p className={styles.text}>
        {round.ballot
          ? t('pilot.organize.letIn.meansLate', 'They join {community} and can read this round. They cannot vote in it, because voting has opened already.', { community: round.communityName })
          : t('pilot.organize.letIn.means', 'They join {community}, can read and write in this round, and can vote.', { community: round.communityName })}
      </p>
      <p className={styles.note}>
        {t('pilot.organize.letIn.check', 'Say yes only if you know who sent you this link. The page cannot tell you their name yet.')}
      </p>
      <Fold title={t('pilot.organize.letIn.details', 'Technical details')}>
        <p className={styles.text}>{t('pilot.organize.letIn.id', 'Their id: {id}', { id: agent })}</p>
      </Fold>
      {outcome.state !== 'done' && (
        <Button fullWidth loading={outcome.state === 'busy'} onClick={() => void run(agent)}>
          {outcome.state === 'failed' && !outcome.unsure ? t('pilot.organize.letIn.again', 'Try again') : t('pilot.organize.letIn.yes', 'Let them in')}
        </Button>
      )}
      <div ref={outcomeBlock} tabIndex={-1} className={styles.target}><OutcomeLine outcome={outcome} /></div>
    </Card>
  );
};

/** Lets a person in: the one a request link names, or one whose link or id is pasted. For every member. */
const LetIn: React.FC<{ members: Member[] | undefined }> = ({ members }) => {
  const t = useT();
  const [params] = useSearchParams();
  const asked = params.get('letIn')?.trim() ?? '';
  const [text, setText] = useState('');
  const { outcome, run, reset } = useLetIn();
  const already = members?.find((m) => rules.sameAgent(m.agent, agentIn(text)));

  const paste = (
    <form className={styles.stack} onSubmit={(e) => { e.preventDefault(); if (text.trim() && !already) void run(text); }}>
      <Field
        label={t('pilot.organize.letIn.paste', 'Their request link or id')}
        hint={t('pilot.organize.letIn.pasteHint', 'A person who wants to join sends you a link. Tap it, or paste it here.')}
        value={text}
        onChange={(value) => { setText(value); if (outcome.state !== 'busy') reset(); }}
        disabled={outcome.state === 'busy'}
        autoComplete="off"
      />
      {already && <p className={styles.note} role="status">{t('pilot.organize.letIn.alreadyUnnamed', 'This person is already a member. There is nothing to do.')}</p>}
      <div className={styles.actions}>
        <Button type="submit" variant="secondary" loading={outcome.state === 'busy'} disabled={!text.trim() || !!already}>
          {t('pilot.organize.letIn.yes', 'Let them in')}
        </Button>
      </div>
      <OutcomeLine outcome={outcome} />
    </form>
  );

  if (!asked) return <Section title={t('pilot.organize.letIn.title', 'Let someone in')}>{paste}</Section>;
  return (
    <Section title={t('pilot.organize.letIn.question', 'Let this person in?')}>
      {AGENT.test(asked)
        ? <Request key={asked} agent={asked} members={members} />
        : (
          <>
            <Banner tone="error">{t('pilot.organize.letIn.broken', 'This request link is not complete. Ask the person to send it again, then paste it here.')}</Banner>
            {paste}
          </>
        )}
    </Section>
  );
};

export default LetIn;
