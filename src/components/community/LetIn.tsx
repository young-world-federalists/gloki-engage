import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banner, Button } from '../shared';
import { useT } from '../../i18n';
import { communityAccess, letIn } from '../../services/contracts/glokiEngageCommunity';
import { agentInRequest, requestInParams } from '../../utils/joinRequest';
import styles from './LetIn.module.scss';
import { errorText, reportError } from '../../services/errorText';

interface LetInProps {
  communityId: string;
  /** The community's members, by agent id. */
  members: string[];
}

/**
 * On a members-only community's member page: says so, and lets a member name
 * a person who may join, from the link or code that person sent them. Renders
 * nothing for an open community.
 */
const LetIn: React.FC<LetInProps> = ({ communityId, members }) => {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [membersOnly, setMembersOnly] = useState<{ id: string; yes: boolean } | null>(null);
  const [request, setRequest] = useState(() => requestInParams(params));
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    communityAccess(communityId).then(
      (access) => {
        if (!cancelled) setMembersOnly({ id: communityId, yes: access.membersOnly });
      },
      // A community that does not answer shows no box; the page's own reads report the trouble.
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [communityId]);

  if (membersOnly?.id !== communityId || !membersOnly.yes) return null;

  const agent = agentInRequest(request, communityId);
  const already = !!agent && members.some((m) => m.toLowerCase() === agent.toLowerCase());

  const handleLetIn = async () => {
    if (!agent || already) return;
    setBusy(true);
    setOutcome(null);
    try {
      await letIn(communityId, agent);
      setRequest('');
      if (requestInParams(params)) setParams({}, { replace: true });
      setOutcome({ tone: 'success', text: t('members.letIn.done', 'They can join now. Tell them to press Join again.') });
    } catch (err) {
      reportError('LetIn', err);
      setOutcome({ tone: 'error', text: t('members.letIn.failed', "They were not let in. {error}", { error: errorText(err, t) }) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.letIn} aria-labelledby="letInTitle">
      <p className={styles.note}>
        {t('members.membersOnlyNote', 'Only members can read this community: its problems, solutions and comments, and this list.')}
      </p>
      <h2 id="letInTitle" className={styles.title}>{t('members.letIn.title', 'Let someone in')}</h2>
      <p id="letInHelp" className={styles.help}>
        {t('members.letIn.help', 'A person who wants to join sends you a link or a code. Paste it here. Let in only someone you know, who sent it to you themselves. Once you let them in they can read everything in this community, and this cannot be undone.')}
      </p>
      <label htmlFor="letInRequest" className={styles.label}>{t('members.letIn.label', 'Their link or code')}</label>
      <input
        id="letInRequest"
        type="text"
        value={request}
        onChange={(e) => {
          setRequest(e.target.value);
          setOutcome(null);
        }}
        className={`input-field ${styles.input}`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        disabled={busy}
        aria-invalid={(!!request.trim() && !agent) || already}
        aria-describedby={request.trim() && (!agent || already) ? 'letInHelp letInProblem' : 'letInHelp'}
      />
      {request.trim() && !agent && (
        <p id="letInProblem" className={styles.problem} role="alert">{t('members.letIn.invalid', 'This is not a request to join this community.')}</p>
      )}
      {already && (
        <p id="letInProblem" className={styles.problem} role="alert">{t('members.letIn.already', 'This person is already a member.')}</p>
      )}
      <Button variant="primary" loading={busy} disabled={!agent || already} onClick={handleLetIn} className={styles.cta}>
        {t('members.letIn.cta', 'Let them in')}
      </Button>
      {outcome && (
        <Banner tone={outcome.tone} className={styles.outcome}>{outcome.text}</Banner>
      )}
    </section>
  );
};

export default LetIn;
